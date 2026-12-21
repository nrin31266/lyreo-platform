package com.lyreo.chat;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.lyreo.ai.application.execution.AiExecutionResult;
import com.lyreo.ai.application.execution.AiInvocationService;
import com.lyreo.ai.domain.AiCapability;
import com.lyreo.analytics.application.LearningAnalyticsListener;
import com.lyreo.contracts.errors.IdempotencyConflictException;
import com.lyreo.contracts.errors.RequestValidationException;
import com.lyreo.contracts.errors.ResourceNotFoundException;
import com.lyreo.contracts.grammar.GrammarQuestionAnsweredEvent;
import com.lyreo.contracts.lesson.LessonActivityCompletedEvent;
import com.lyreo.contracts.toeic.ToeicAttemptCompletedEvent;
import com.lyreo.contracts.lesson.ShadowingAssessedEvent;
import com.lyreo.contracts.vocabulary.VocabularyReviewCompletedEvent;
import com.lyreo.entitlement.api.QuotaExceededException;
import java.nio.file.Path;
import java.time.Instant;
import java.util.Map;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.persistence.autoconfigure.EntityScan;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.WebApplicationContext;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(classes = AnalyticsAndChatIT.TestConfig.class)
class AnalyticsAndChatIT {

    @ServiceConnection
    static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:18.6-alpine");

    static {
        postgres.start();
    }

    @DynamicPropertySource
    static void flywayLocation(DynamicPropertyRegistry registry) {
        Path migrations = Path.of("../../apps/core-service/src/main/resources/db/migration")
            .toAbsolutePath()
            .normalize();
        registry.add("spring.flyway.locations", () -> "filesystem:" + migrations);
    }

    @Configuration(proxyBeanMethods = false)
    @EnableAutoConfiguration
    @EnableMethodSecurity
    @EnableJpaRepositories(basePackages = "com.lyreo.identity")
    @EntityScan(basePackages = "com.lyreo.identity")
    @ComponentScan(basePackages = {
        "com.lyreo.analytics",
        "com.lyreo.chat",
        "com.lyreo.entitlement",
        "com.lyreo.identity",
        "com.lyreo.platform.config"
    })
    static class TestConfig {
        @Bean
        AiInvocationService aiInvocationService() {
            return mock(AiInvocationService.class);
        }

        @Bean
        SecurityFilterChain testSecurity(HttpSecurity http) throws Exception {
            return http
                .csrf(csrf -> csrf.disable())
                .authorizeHttpRequests(auth -> auth.anyRequest().authenticated())
                .build();
        }

        @RestControllerAdvice
        static class TestErrors {
            @ExceptionHandler(ResourceNotFoundException.class)
            ResponseEntity<Map<String, String>> notFound(ResourceNotFoundException ex) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("detail", ex.getMessage()));
            }

            @ExceptionHandler(QuotaExceededException.class)
            ResponseEntity<Map<String, String>> quotaExceeded(QuotaExceededException ex) {
                return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of(
                    "code", "QUOTA_EXCEEDED",
                    "featureKey", ex.featureKey().value()
                ));
            }

            @ExceptionHandler(RequestValidationException.class)
            ResponseEntity<Map<String, String>> badRequest(RequestValidationException ex) {
                return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("detail", ex.getMessage()));
            }

            @ExceptionHandler(IdempotencyConflictException.class)
            ResponseEntity<Map<String, String>> idempotencyConflict(IdempotencyConflictException ex) {
                return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                    "code", "IDEMPOTENCY_CONFLICT",
                    "detail", ex.getMessage()
                ));
            }
        }
    }

    @Autowired
    private WebApplicationContext context;

    @Autowired
    private LearningAnalyticsListener analyticsListener;

    @Autowired
    private AiInvocationService aiInvocationService;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private ObjectMapper mapper;

    private MockMvc mvc;

    @BeforeEach
    void setupMvc() {
        mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
    }

    @Test
    void analyticsReturnsHonestEmptyStateDeduplicatesFactsAndProjectsWeaknesses() throws Exception {
        String subject = "anl-learner-" + UUID.randomUUID();
        var learner = auth(subject);

        // Strictly honest empty state when learner has no history
        mvc.perform(get("/api/v1/analytics/overview").with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.hasHistory").value(false))
            .andExpect(jsonPath("$.today.lessonCount").value(0))
            .andExpect(jsonPath("$.week.grammarAnswerCount").value(0))
            .andExpect(jsonPath("$.skills").isEmpty())
            .andExpect(jsonPath("$.weaknesses").isEmpty());

        UUID learnerId = jdbc.queryForObject(
            "SELECT id FROM app_user WHERE keycloak_subject = ?",
            UUID.class,
            subject
        );

        UUID topicId = UUID.randomUUID();
        UUID headwordId = UUID.randomUUID();
        Instant now = Instant.now();

        // Grammar wrong answer -> projects weakness GRAMMAR_TOPIC, and replay does NOT double count
        var grammarWrong = new GrammarQuestionAnsweredEvent(
            learnerId, UUID.randomUUID(), UUID.randomUUID(), topicId, UUID.randomUUID(), 2, false, now
        );
        analyticsListener.onGrammarAnswered(grammarWrong);
        analyticsListener.onGrammarAnswered(grammarWrong);

        // Vocabulary AGAIN reviews across different headwords aggregate into one VOCABULARY weakness
        var vocabAgain = new VocabularyReviewCompletedEvent(
            UUID.randomUUID(), learnerId, UUID.randomUUID(), headwordId, "AGAIN", false, now
        );
        analyticsListener.onVocabularyReviewed(vocabAgain);
        analyticsListener.onVocabularyReviewed(vocabAgain);
        analyticsListener.onVocabularyReviewed(new VocabularyReviewCompletedEvent(
            UUID.randomUUID(), learnerId, UUID.randomUUID(), UUID.randomUUID(), "AGAIN", false, now
        ));

        // Only the missed part creates a weakness when part breakdown is available.
        var toeic = new ToeicAttemptCompletedEvent(
            learnerId, UUID.randomUUID(), UUID.randomUUID(), "DRILL",
            2, 5, 5, 5, null, null, now,
            List.of(new ToeicAttemptCompletedEvent.PartResult(2, 2, 5),
                new ToeicAttemptCompletedEvent.PartResult(5, 5, 5))
        );
        analyticsListener.onToeicCompleted(toeic);
        analyticsListener.onToeicCompleted(toeic);

        var shadowing = new ShadowingAssessedEvent(UUID.randomUUID(), learnerId, 2, 5, 55);
        analyticsListener.onShadowingAssessed(shadowing);
        analyticsListener.onShadowingAssessed(shadowing);

        // Also project LESSON_ACTIVITY (DICTATION < 60), TOEIC_SECTION (no part breakdown), and GRAMMAR_TOPIC subtopic fallback
        analyticsListener.onActivityCompleted(new LessonActivityCompletedEvent(
            UUID.randomUUID(), learnerId, UUID.randomUUID(), UUID.randomUUID(), "DICTATION", 40, now
        ));
        analyticsListener.onToeicCompleted(new ToeicAttemptCompletedEvent(
            learnerId, UUID.randomUUID(), UUID.randomUUID(), "FULL_TEST",
            30, 100, 90, 100, null, null, now
        ));
        UUID subtopicId = UUID.randomUUID();
        UUID releaseId = UUID.fromString("00000000-0000-0000-0000-000000000099");
        UUID staleReleaseId = UUID.fromString("ffffffff-ffff-ffff-ffff-ffffffffffff");
        UUID subTopicParentId = UUID.randomUUID();
        UUID subTopicParentVerId = UUID.randomUUID();
        UUID staleTopicVerId = UUID.randomUUID();
        jdbc.update("""
            INSERT INTO dataset_release(id, domain, package_version, schema_version, checksum_sha256, manifest_json)
            VALUES (?, 'grammar-toeic', ?, '1.0.0', ?, '{}'::jsonb),
                   (?, 'grammar-toeic', ?, '1.0.0', ?, '{}'::jsonb)
            """,
            staleReleaseId, "anl-old-" + staleReleaseId.toString().substring(0, 8), "a".repeat(64),
            releaseId, "anl-" + releaseId.toString().substring(0, 8), "b".repeat(64));
        jdbc.update("""
            INSERT INTO grammar_topic_catalog(id, publication_status, access_mode, reconciliation_status)
            VALUES (?, 'PUBLISHED', 'PUBLIC', 'CONFIRMED')
            """, subTopicParentId);
        jdbc.update("""
            INSERT INTO grammar_topic_version(
                id, release_id, catalog_id, package_topic_id, title_en, title_vi, order_index, source_access_level, source_is_hidden
            ) VALUES (?, ?, ?, ?, 'Old Tenses', 'Các thì cũ', 1, 'FREE', false),
                     (?, ?, ?, ?, 'Tenses', 'Các thì', 1, 'FREE', false)
            """,
            staleTopicVerId, staleReleaseId, subTopicParentId, UUID.randomUUID(),
            subTopicParentVerId, releaseId, subTopicParentId, UUID.randomUUID());
        jdbc.update("""
            INSERT INTO grammar_subtopic_catalog(id, topic_catalog_id, publication_status, access_mode, reconciliation_status)
            VALUES (?, ?, 'PUBLISHED', 'PUBLIC', 'CONFIRMED')
            """, subtopicId, subTopicParentId);
        jdbc.update("""
            INSERT INTO grammar_subtopic_version(
                id, release_id, catalog_id, topic_catalog_id, package_subtopic_id, package_topic_id, topic_version_id,
                title_en, title_vi, order_index, source_access_level, source_is_hidden
            ) VALUES (?, ?, ?, ?, ?, (SELECT package_topic_id FROM grammar_topic_version WHERE id = ?), ?, 'Old Present Perfect', 'Hiện tại hoàn thành cũ', 1, 'FREE', false),
                     (?, ?, ?, ?, ?, (SELECT package_topic_id FROM grammar_topic_version WHERE id = ?), ?, 'Present Perfect', 'Hiện tại hoàn thành', 1, 'FREE', false)
            """,
            UUID.randomUUID(), staleReleaseId, subtopicId, subTopicParentId, UUID.randomUUID(), staleTopicVerId, staleTopicVerId,
            UUID.randomUUID(), releaseId, subtopicId, subTopicParentId, UUID.randomUUID(), subTopicParentVerId, subTopicParentVerId);
        jdbc.update("""
            INSERT INTO dataset_import_run(id, release_id, run_type, status, completed_at)
            VALUES (?, ?, 'APPLY', 'SUCCEEDED', now())
            """, UUID.randomUUID(), releaseId);
        jdbc.update("""
            INSERT INTO dataset_active_release(domain, release_id, activated_by)
            VALUES ('grammar-toeic', ?, 'test-suite')
            ON CONFLICT (domain) DO UPDATE SET release_id = EXCLUDED.release_id, activated_by = EXCLUDED.activated_by
            """, releaseId);
        analyticsListener.onGrammarAnswered(new GrammarQuestionAnsweredEvent(
            learnerId, UUID.randomUUID(), UUID.randomUUID(), null, subtopicId, 1, false, now
        ));

        mvc.perform(get("/api/v1/analytics/overview").with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.hasHistory").value(true))
            .andExpect(jsonPath("$.today.grammarAnswerCount").value(2))
            .andExpect(jsonPath("$.today.vocabularyReviewCount").value(2))
            .andExpect(jsonPath("$.today.toeicQuestionCount").value(210))
            .andExpect(jsonPath("$.skills.length()").value(5))
            .andExpect(jsonPath("$.weaknesses.length()").value(9))
            .andExpect(jsonPath("$.weaknesses[?(@.weaknessType=='VOCABULARY' && @.weaknessKey=='VOCABULARY' && @.sampleCount==2)].label").value("Ôn tập từ vựng (SRS)"))
            .andExpect(jsonPath("$.weaknesses[?(@.weaknessType=='VOCABULARY' && @.weaknessKey=='VOCABULARY')].labelEn").value("Vocabulary review (SRS)"))
            .andExpect(jsonPath("$.weaknesses[?(@.weaknessType=='TOEIC_PART' && @.weaknessKey=='2' && @.sampleCount==1)].label").value("TOEIC Part 2"))
            .andExpect(jsonPath("$.weaknesses[?(@.weaknessType=='TOEIC_PART' && @.weaknessKey=='2')].labelEn").value("TOEIC Part 2"))
            .andExpect(jsonPath("$.weaknesses[?(@.weaknessKey=='WORD_MISMATCH' && @.severity==40 && @.sampleCount==1)].label").value("Shadowing · Lỗi từ"))
            .andExpect(jsonPath("$.weaknesses[?(@.weaknessKey=='WORD_MISMATCH')].labelEn").value("Shadowing · Word mismatches"))
            .andExpect(jsonPath("$.weaknesses[?(@.weaknessKey=='FLUENCY' && @.severity==45)].label").value("Shadowing · Nhịp và độ trôi chảy"))
            .andExpect(jsonPath("$.weaknesses[?(@.weaknessKey=='FLUENCY')].labelEn").value("Shadowing · Rhythm and fluency"))
            .andExpect(jsonPath("$.weaknesses[?(@.weaknessType=='LESSON_ACTIVITY' && @.weaknessKey=='DICTATION')].label").value("Chép chính tả"))
            .andExpect(jsonPath("$.weaknesses[?(@.weaknessType=='LESSON_ACTIVITY' && @.weaknessKey=='DICTATION')].labelEn").value("Dictation"))
            .andExpect(jsonPath("$.weaknesses[?(@.weaknessType=='TOEIC_SECTION' && @.weaknessKey=='LISTENING')].label").value("TOEIC Nghe"))
            .andExpect(jsonPath("$.weaknesses[?(@.weaknessType=='TOEIC_SECTION' && @.weaknessKey=='LISTENING')].labelEn").value("TOEIC Listening"))
            .andExpect(jsonPath("$.weaknesses[?(@.weaknessType=='TOEIC_SECTION' && @.weaknessKey=='READING')].label").value("TOEIC Đọc"))
            .andExpect(jsonPath("$.weaknesses[?(@.weaknessType=='TOEIC_SECTION' && @.weaknessKey=='READING')].labelEn").value("TOEIC Reading"))
            .andExpect(jsonPath("$.weaknesses[?(@.weaknessType=='GRAMMAR_TOPIC' && @.weaknessKey=='" + subtopicId + "')].label").value("Hiện tại hoàn thành"))
            .andExpect(jsonPath("$.weaknesses[?(@.weaknessType=='GRAMMAR_TOPIC' && @.weaknessKey=='" + subtopicId + "')].labelEn").value("Present Perfect"));

        var admin = jwt()
            .jwt(token -> token.subject("admin-analytics").claim("email", "admin@lyreo.app"))
            .authorities(new SimpleGrantedAuthority("ROLE_ADMIN"));
        mvc.perform(get("/api/v1/admin/analytics/learners/{learnerId}/study-profile", learnerId).with(admin))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.hasHistory").value(true))
            .andExpect(jsonPath("$.dailySeries.length()").value(14))
            .andExpect(jsonPath("$.skills.length()").value(5))
            .andExpect(jsonPath("$.weaknesses.length()").value(9))
            .andExpect(jsonPath("$.breakdown.lessonsCompleted").value(0));

        mvc.perform(get("/api/v1/admin/analytics/dashboard").with(admin))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.period.days").value(14))
            .andExpect(jsonPath("$.dailySeries.length()").value(14))
            .andExpect(jsonPath("$.kpis.activeLearners").isNumber())
            .andExpect(jsonPath("$.operations.jobsRunning").isNumber())
            .andExpect(jsonPath("$.contentInventory.lessonsPublished").isNumber())
            .andExpect(jsonPath("$.topWeaknesses[?(@.weaknessType=='TOEIC_PART' && @.weaknessKey=='2')].label").value("TOEIC Part 2"));

        mvc.perform(get("/api/v1/admin/analytics/summary").with(admin))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.topWeaknesses[?(@.weaknessType=='TOEIC_PART' && @.weaknessKey=='2')].label").value("TOEIC Part 2"));

        mvc.perform(get("/api/v1/admin/analytics/dashboard").param("days", "7").with(admin))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.period.days").value(7))
            .andExpect(jsonPath("$.dailySeries.length()").value(7));

        mvc.perform(get("/api/v1/admin/analytics/dashboard").param("days", "99").with(admin))
            .andExpect(status().isBadRequest());

        // Study-time sync: increments today's studySeconds idempotently and rejects out-of-range deltas
        mvc.perform(post("/api/v1/analytics/study-time")
                .with(learner)
                .header("Idempotency-Key", "study-time-1")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"deltaSeconds\":90}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.todayStudySeconds").value(90));
        mvc.perform(post("/api/v1/analytics/study-time")
                .with(learner)
                .header("Idempotency-Key", "study-time-1")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"deltaSeconds\":90}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.todayStudySeconds").value(90));
        mvc.perform(get("/api/v1/analytics/overview").with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.today.studySeconds").value(90))
            .andExpect(jsonPath("$.daily.length()").value(7));
        mvc.perform(post("/api/v1/analytics/study-time")
                .with(learner)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"deltaSeconds\":0}"))
            .andExpect(status().isBadRequest());
        mvc.perform(post("/api/v1/analytics/study-time")
                .with(learner)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"deltaSeconds\":301}"))
            .andExpect(status().isBadRequest());
    }

    @Test
    void chatEnforcesQuotaCallsGeneralLlmPersistsHistoryAndRestrictsOwnership() throws Exception {
        String subjectA = "chat-a-" + UUID.randomUUID();
        String subjectB = "chat-b-" + UUID.randomUUID();
        var learnerA = auth(subjectA);
        var learnerB = auth(subjectB);

        // Provision learnerB too
        mvc.perform(get("/api/v1/chat/conversations").with(learnerB))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items").isEmpty())
            .andExpect(jsonPath("$.total").value(0))
            .andExpect(jsonPath("$.hasMore").value(false));

        when(aiInvocationService.execute(eq(AiCapability.TUTOR_LLM), anyString(), anyMap(), anyMap()))
            .thenAnswer(invocation -> {
                UUID invId = UUID.randomUUID();
                jdbc.update(
                    """
                    INSERT INTO ai_invocation(id, capability, provider_code, model, status, request_hash, started_at)
                    VALUES (?, 'TUTOR_LLM', 'DEV_MOCK', 'mock', 'SUCCEEDED', 'chat-test', now())
                    """,
                    invId
                );
                return new AiExecutionResult(
                    invId,
                    "DEV_MOCK",
                    "mock",
                    Map.of("content", "Use 'since' with a starting point in time."),
                    12,
                    18,
                    42L
                );
            });

        Map<String, String> studyContext = Map.of(
            "sourceType", "lesson_sentence",
            "title", "Time expressions",
            "excerpt", "I have lived here since 2018."
        );
        String questionWithContext = mapper.writeValueAsString(Map.of(
            "learnerLevel", "B1", "question", "When do I use since vs for?", "context", studyContext
        ));

        // Ask first question with Idempotency-Key -> creates conversation and persists USER + ASSISTANT messages
        String askBody = mvc.perform(post("/api/v1/chat/ask")
                .with(learnerA)
                .header("Idempotency-Key", "chat-ask-1")
                .contentType(MediaType.APPLICATION_JSON)
                .content(questionWithContext))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.conversationId").isNotEmpty())
            .andExpect(jsonPath("$.messageId").isNotEmpty())
            .andExpect(jsonPath("$.answer").value("Use 'since' with a starting point in time."))
            .andExpect(jsonPath("$.remainingQuota").value(9))
            .andReturn()
            .getResponse()
            .getContentAsString();

        // Idempotent replay returns identical response without invoking AI or deducting quota again
        mvc.perform(post("/api/v1/chat/ask")
                .with(learnerA)
                .header("Idempotency-Key", "chat-ask-1")
                .contentType(MediaType.APPLICATION_JSON)
                .content(questionWithContext))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.remainingQuota").value(9));

        // Same Idempotency-Key with different payload rejects cleanly
        mvc.perform(post("/api/v1/chat/ask")
                .with(learnerA)
                .header("Idempotency-Key", "chat-ask-1")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"learnerLevel\":\"B1\",\"question\":\"Changed question\"}"))
            .andExpect(status().isConflict());

        mvc.perform(post("/api/v1/chat/ask")
                .with(learnerA)
                .header("Idempotency-Key", "chat-ask-1")
                .contentType(MediaType.APPLICATION_JSON)
                .content(questionWithContext.replace("since 2018", "since 2020")))
            .andExpect(status().isConflict());

        UUID conversationId = UUID.fromString(mapper.readTree(askBody).get("conversationId").asString());
        verify(aiInvocationService, times(1)).execute(
            eq(AiCapability.TUTOR_LLM),
            anyString(),
            argThat(input -> studyContext.equals(input.get("studyContext"))
                && "When do I use since vs for?".equals(input.get("question"))),
            argThat(opts -> "text".equals(opts.get("response_format"))
                && "disabled".equals(opts.get("thinking"))
                && Integer.valueOf(1100).equals(opts.get("max_output_tokens")))
        );

        // Owner A can list paginated conversations and rename conversation
        mvc.perform(get("/api/v1/chat/conversations").with(learnerA))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.total").value(1))
            .andExpect(jsonPath("$.hasMore").value(false))
            .andExpect(jsonPath("$.items.length()").value(1))
            .andExpect(jsonPath("$.items[0].id").value(conversationId.toString()))
            .andExpect(jsonPath("$.items[0].messageCount").value(2))
            .andExpect(jsonPath("$.items[0].lastMessagePreview").isNotEmpty());

        mvc.perform(patch("/api/v1/chat/conversations/{id}", conversationId)
                .with(learnerA)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"Since vs For grammar\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.title").value("Since vs For grammar"));

        mvc.perform(get("/api/v1/chat/conversations/{id}", conversationId).with(learnerA))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.conversation.id").value(conversationId.toString()))
            .andExpect(jsonPath("$.messages.length()").value(2))
            .andExpect(jsonPath("$.messages[0].role").value("USER"))
            .andExpect(jsonPath("$.messages[1].role").value("ASSISTANT"));

        // Non-owner B gets 404 on GET and POST into A's conversation
        mvc.perform(get("/api/v1/chat/conversations/{id}", conversationId).with(learnerB))
            .andExpect(status().isNotFound());

        mvc.perform(post("/api/v1/chat/ask")
                .with(learnerB)
                .contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of(
                    "conversationId", conversationId,
                    "learnerLevel", "B1",
                    "question", "Can I hijack this?"
                ))))
            .andExpect(status().isNotFound());

        // Expiring the cached idempotency response must charge a fresh quota unit on reuse (no free AI turns)
        jdbc.update(
            "UPDATE operation_idempotency_record SET expires_at = now() - interval '1 minute' WHERE idempotency_key = ?",
            "chat-ask-1"
        );
        mvc.perform(post("/api/v1/chat/ask")
                .with(learnerA)
                .header("Idempotency-Key", "chat-ask-1")
                .contentType(MediaType.APPLICATION_JSON)
                .content(questionWithContext))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.remainingQuota").value(8));
        verify(aiInvocationService, times(2)).execute(eq(AiCapability.TUTOR_LLM), anyString(), anyMap(), anyMap());

        // Exhaust remaining 8 FREE daily chat.tutor turns for learner A
        for (int i = 0; i < 8; i++) {
            mvc.perform(post("/api/v1/chat/ask")
                    .with(learnerA)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(mapper.writeValueAsString(Map.of(
                        "conversationId", conversationId,
                        "learnerLevel", "B1",
                        "question", "Follow-up " + i
                    ))))
                .andExpect(status().isOk());
        }

        // 11th request must be rejected with 403 QUOTA_EXCEEDED BEFORE calling AI!
        mvc.perform(post("/api/v1/chat/ask")
                .with(learnerA)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"learnerLevel\":\"B1\",\"question\":\"One too many\"}"))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("QUOTA_EXCEEDED"));

        verify(aiInvocationService, times(10)).execute(eq(AiCapability.TUTOR_LLM), any(), anyMap(), anyMap());
        assertThat(jdbc.queryForObject(
            "SELECT count(*) FROM chat_message WHERE conversation_id = ?",
            Integer.class,
            conversationId
        )).isEqualTo(18);

        // Non-owner cannot delete A's conversation; owner A deletes it (204) and GET returns 404
        mvc.perform(delete("/api/v1/chat/conversations/{id}", conversationId).with(learnerB))
            .andExpect(status().isNotFound());
        mvc.perform(delete("/api/v1/chat/conversations/{id}", conversationId).with(learnerA))
            .andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/chat/conversations/{id}", conversationId).with(learnerA))
            .andExpect(status().isNotFound());

        // LLM execution failure releases the reserved quota unit cleanly
        String quotaFailSubject = "chat-fail-" + UUID.randomUUID();
        var failLearner = auth(quotaFailSubject);
        when(aiInvocationService.execute(eq(AiCapability.TUTOR_LLM), anyString(), argThat(m -> "Trigger AI failure".equals(m.get("question"))), anyMap()))
            .thenThrow(new IllegalStateException("Upstream timeout"));
        org.junit.jupiter.api.Assertions.assertThrows(Exception.class, () ->
            mvc.perform(post("/api/v1/chat/ask")
                    .with(failLearner)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"learnerLevel\":\"B1\",\"question\":\"Trigger AI failure\"}"))
        );
        mvc.perform(post("/api/v1/chat/ask")
                .with(failLearner)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"learnerLevel\":\"B1\",\"question\":\"Follow-up after failure\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.remainingQuota").value(9));
    }

    private static RequestPostProcessor auth(String subject) {
        return jwt()
            .jwt(token -> token.subject(subject).claim("email", subject + "@example.test"))
            .authorities(new SimpleGrantedAuthority("ROLE_LEARNER"));
    }
}
