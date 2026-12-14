package com.lyreo.chat.application;

import com.lyreo.ai.application.execution.AiExecutionException;
import com.lyreo.ai.application.execution.AiExecutionResult;
import com.lyreo.ai.application.execution.AiInvocationService;
import com.lyreo.ai.domain.AiCapability;
import com.lyreo.chat.application.port.ChatRepository;
import com.lyreo.chat.domain.AdminChatSummary;
import com.lyreo.chat.domain.ChatConversation;
import com.lyreo.chat.domain.ChatConversationDetail;
import com.lyreo.chat.domain.ChatMessage;
import com.lyreo.contracts.errors.RequestValidationException;
import com.lyreo.contracts.errors.ResourceNotFoundException;
import com.lyreo.contracts.errors.ServiceUnavailableException;
import com.lyreo.entitlement.api.EntitlementService;
import com.lyreo.entitlement.api.FeatureKey;
import com.lyreo.entitlement.api.QuotaReservation;
import com.lyreo.platform.config.application.OperationIdempotencyService;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

public class EnglishTutorService {
    public static final FeatureKey FEATURE_CHAT_TUTOR = FeatureKey.of("chat.tutor");
    public static final int DEFAULT_MAX_OUTPUT_TOKENS = 1100;

    private final AiInvocationService ai;
    private final EnglishTutorPrompt prompts;
    private final EntitlementService entitlements;
    private final ChatRepository chatRepository;
    private final OperationIdempotencyService idempotency;
    private final int maxOutputTokens;

    public EnglishTutorService(AiInvocationService ai, EnglishTutorPrompt prompts) {
        this(ai, prompts, null, null, null, DEFAULT_MAX_OUTPUT_TOKENS);
    }

    public EnglishTutorService(
        AiInvocationService ai,
        EnglishTutorPrompt prompts,
        EntitlementService entitlements,
        ChatRepository chatRepository
    ) {
        this(ai, prompts, entitlements, chatRepository, null, DEFAULT_MAX_OUTPUT_TOKENS);
    }

    public EnglishTutorService(
        AiInvocationService ai,
        EnglishTutorPrompt prompts,
        EntitlementService entitlements,
        ChatRepository chatRepository,
        OperationIdempotencyService idempotency
    ) {
        this(ai, prompts, entitlements, chatRepository, idempotency, DEFAULT_MAX_OUTPUT_TOKENS);
    }

    public EnglishTutorService(
        AiInvocationService ai,
        EnglishTutorPrompt prompts,
        EntitlementService entitlements,
        ChatRepository chatRepository,
        OperationIdempotencyService idempotency,
        int maxOutputTokens
    ) {
        this.ai = Objects.requireNonNull(ai, "ai");
        this.prompts = Objects.requireNonNull(prompts, "prompts");
        this.entitlements = entitlements;
        this.chatRepository = chatRepository;
        this.idempotency = idempotency;
        this.maxOutputTokens = maxOutputTokens > 0 ? maxOutputTokens : DEFAULT_MAX_OUTPUT_TOKENS;
    }

    public String ask(String learnerLevel, String question) {
        AiExecutionResult result = executeTutorLlm(
            prompts.systemPrompt(learnerLevel),
            Map.of("question", question)
        );
        return extractAnswer(result);
    }

    public AskResult ask(
        UUID learnerId,
        UUID conversationId,
        String learnerLevel,
        String question,
        String title,
        String idempotencyKey
    ) {
        return ask(learnerId, conversationId, learnerLevel, question, title, null, idempotencyKey);
    }

    public AskResult ask(
        UUID learnerId,
        UUID conversationId,
        String learnerLevel,
        String question,
        String title,
        StudyContext context,
        String idempotencyKey
    ) {
        Objects.requireNonNull(learnerId, "learnerId");
        if (question == null || question.isBlank()) {
            throw new RequestValidationException("question is required");
        }
        String normalizedQuestion = question.trim();
        if (idempotency != null && idempotencyKey != null && !idempotencyKey.isBlank()) {
            String key = idempotencyKey.trim();
            String fingerprint = (conversationId != null ? conversationId : "new")
                + ":"
                + (learnerLevel != null ? learnerLevel.trim() : "")
                + ":"
                + normalizedQuestion;
            if (context != null) {
                fingerprint = "study-context-v1:" + fingerprint.length() + ":" + fingerprint + ":" + context.fingerprint();
            }
            return idempotency.execute(
                learnerId,
                "CHAT_ASK",
                key,
                fingerprint,
                AskResult.class,
                () -> executeAsk(learnerId, conversationId, learnerLevel, normalizedQuestion, title, context)
            );
        }
        return executeAsk(learnerId, conversationId, learnerLevel, normalizedQuestion, title, context);
    }

    private AskResult executeAsk(
        UUID learnerId,
        UUID conversationId,
        String learnerLevel,
        String normalizedQuestion,
        String title,
        StudyContext context
    ) {
        List<ChatMessage> history = List.of();
        if (conversationId != null && chatRepository != null) {
            chatRepository.findOwnedConversation(conversationId, learnerId)
                .orElseThrow(() -> new ResourceNotFoundException("Conversation not found"));
            history = chatRepository.listMessages(conversationId);
        }

        String operationId = "chat-exec:" + UUID.randomUUID();
        QuotaReservation reservation = entitlements != null
            ? entitlements.reserveQuota(learnerId, FEATURE_CHAT_TUTOR, operationId)
            : null;
        int remaining = reservation != null ? reservation.remaining() : 0;
        Instant resetAt = reservation != null ? reservation.resetAt() : null;

        try {
            Map<String, Object> input = new LinkedHashMap<>();
            input.put("question", normalizedQuestion);
            if (context != null) {
                input.put("studyContext", context.asInput());
            }
            if (!history.isEmpty()) {
                List<Map<String, String>> recent = history.stream()
                    .skip(Math.max(0, history.size() - 6))
                    .map(msg -> Map.of("role", msg.role(), "content", msg.content()))
                    .toList();
                input.put("history", recent);
            }

            AiExecutionResult result = executeTutorLlm(
                prompts.systemPrompt(learnerLevel),
                input
            );
            String answer = extractAnswer(result);

            if (chatRepository == null) {
                if (reservation != null) {
                    entitlements.settleQuota(reservation.reservationId());
                }
                return new AskResult(
                    conversationId,
                    null,
                    answer,
                    result.invocationId(),
                    remaining,
                    resetAt
                );
            }

            String resolvedTitle = resolveTitle(title, normalizedQuestion);
            ChatRepository.ChatTurnPersistenceResult saved = chatRepository.persistTurn(
                conversationId,
                learnerId,
                resolvedTitle,
                normalizedQuestion,
                answer,
                result.invocationId()
            );
            if (reservation != null) {
                entitlements.settleQuota(reservation.reservationId());
            }
            return new AskResult(
                saved.conversationId(),
                saved.assistantMessageId(),
                answer,
                result.invocationId(),
                remaining,
                resetAt
            );
        } catch (RuntimeException failure) {
            if (reservation != null) {
                entitlements.releaseQuota(reservation.reservationId(), "LLM_EXECUTION_FAILED");
            }
            throw failure;
        }
    }

    public List<ChatConversation> listConversations(UUID learnerId, int page, int size) {
        if (page < 0 || page > 100000 || size < 1 || size > 100) {
            throw new RequestValidationException("Invalid conversation page or size");
        }
        if (chatRepository == null) {
            return List.of();
        }
        return chatRepository.listOwnedConversations(learnerId, page, size);
    }

    public ConversationPage listConversationsPage(UUID learnerId, int page, int size) {
        if (page < 0 || page > 100000 || size < 1 || size > 100) {
            throw new RequestValidationException("Invalid conversation page or size");
        }
        if (chatRepository == null) {
            return new ConversationPage(List.of(), 0L, page, size, false);
        }
        long total = chatRepository.countOwnedConversations(learnerId);
        List<ChatConversation> items = chatRepository.listOwnedConversations(learnerId, page, size);
        boolean hasMore = (long) (page + 1) * size < total;
        return new ConversationPage(items, total, page, size, hasMore);
    }

    public ChatConversation renameConversation(UUID learnerId, UUID conversationId, String title) {
        Objects.requireNonNull(learnerId, "learnerId");
        Objects.requireNonNull(conversationId, "conversationId");
        if (title == null || title.isBlank() || title.trim().length() > 120) {
            throw new RequestValidationException("title must be non-blank and <= 120 characters");
        }
        if (chatRepository == null) {
            throw new ResourceNotFoundException("Conversation not found");
        }
        return chatRepository.renameOwnedConversation(conversationId, learnerId, title.trim())
            .orElseThrow(() -> new ResourceNotFoundException("Conversation not found"));
    }

    public void deleteConversation(UUID learnerId, UUID conversationId) {
        Objects.requireNonNull(learnerId, "learnerId");
        Objects.requireNonNull(conversationId, "conversationId");
        if (chatRepository == null || !chatRepository.deleteOwnedConversation(conversationId, learnerId)) {
            throw new ResourceNotFoundException("Conversation not found");
        }
    }

    public record ConversationPage(
        List<ChatConversation> items,
        long total,
        int page,
        int size,
        boolean hasMore
    ) {}

    public ChatConversationDetail getConversation(UUID learnerId, UUID conversationId) {
        if (chatRepository == null) {
            throw new ResourceNotFoundException("Conversation not found");
        }
        ChatConversation conversation = chatRepository.findOwnedConversation(conversationId, learnerId)
            .orElseThrow(() -> new ResourceNotFoundException("Conversation not found"));
        List<ChatMessage> messages = chatRepository.listMessages(conversation.id());
        return new ChatConversationDetail(conversation, messages);
    }

    public AdminChatSummary adminSummary() {
        if (chatRepository == null) {
            return new AdminChatSummary(0L, 0L, 0L, 0L, List.of());
        }
        Instant todayStart = LocalDate.now(ZoneOffset.UTC).atStartOfDay().toInstant(ZoneOffset.UTC);
        Instant weekStart = todayStart.minusSeconds(6L * 86_400L);
        return chatRepository.summarizePlatform(todayStart, weekStart, 20);
    }

    private AiExecutionResult executeTutorLlm(String systemPrompt, Map<String, Object> input) {
        Map<String, Object> options = tutorOptions();
        try {
            return ai.execute(AiCapability.TUTOR_LLM, systemPrompt, input, options);
        } catch (AiExecutionException error) {
            if ("AI_ROUTE_NOT_CONFIGURED".equals(error.errorCode())) {
                return ai.execute(AiCapability.GENERAL_LLM, systemPrompt, input, options);
            }
            throw error;
        }
    }

    private Map<String, Object> tutorOptions() {
        return Map.of(
            "response_format", "text",
            "thinking", "disabled",
            "max_output_tokens", maxOutputTokens
        );
    }

    private static String extractAnswer(AiExecutionResult result) {
        Object text = result.output().get("content");
        if (text == null) {
            text = result.output().get("text");
        }
        if (!(text instanceof String answer) || answer.isBlank()) {
            throw new ServiceUnavailableException("TUTOR_EMPTY_REPLY", "The tutor did not return a reply", null);
        }
        return answer;
    }

    private static String resolveTitle(String title, String question) {
        if (title != null && !title.isBlank()) {
            return title.trim();
        }
        String trimmed = question.trim();
        return trimmed.length() <= 80 ? trimmed : trimmed.substring(0, 80);
    }

    public record StudyContext(String sourceType, String title, String excerpt) {
        public StudyContext {
            title = title == null ? "" : title.strip();
            excerpt = excerpt == null ? "" : excerpt.strip();
        }

        Map<String, String> asInput() {
            Map<String, String> input = new LinkedHashMap<>();
            input.put("sourceType", sourceType);
            if (!title.isBlank()) input.put("title", title);
            if (!excerpt.isBlank()) input.put("excerpt", excerpt);
            return input;
        }

        String fingerprint() {
            return sourceType + ":" + title.length() + ":" + title + ":" + excerpt;
        }
    }

    public record AskResult(
        UUID conversationId,
        UUID messageId,
        String answer,
        UUID aiInvocationId,
        int remainingQuota,
        Instant quotaResetAt
    ) {}
}
