package com.lyreo.ai.infrastructure.integration;

import com.lyreo.ai.application.execution.AiExecutionCommand;
import com.lyreo.ai.application.execution.AiExecutionException;
import com.lyreo.ai.application.execution.AiExecutionResult;
import com.lyreo.ai.application.port.AiExecutionGateway;
import com.lyreo.ai.domain.AiCapability;
import java.time.Duration;
import java.util.Map;
import java.util.LinkedHashMap;
import tools.jackson.databind.ObjectMapper;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientRequestException;
import org.springframework.web.reactive.function.client.WebClientResponseException;
import org.springframework.http.MediaType;
import org.springframework.http.client.MultipartBodyBuilder;

/** HTTP adapter from Java AI routing to the private FastAPI capability service. */
public final class FastApiAiExecutionGateway implements AiExecutionGateway {
    private static final ObjectMapper JSON = new ObjectMapper();
    private final WebClient client;
    private final WebClient localSpeech;
    private final Duration timeout;
    private final String internalToken;

    public FastApiAiExecutionGateway(WebClient client, Duration timeout, String internalToken) {
        this(client, null, timeout, internalToken);
    }

    public FastApiAiExecutionGateway(WebClient client, WebClient localSpeech, Duration timeout, String internalToken) {
        this.localSpeech = localSpeech;
        this.client = client;
        this.timeout = timeout;
        this.internalToken = internalToken;
    }

    @Override
    @SuppressWarnings("unchecked")
    public AiExecutionResult execute(AiExecutionCommand command) {
        String path = switch (command.capability()) {
            case STT -> "/v1/stt";
            case ALIGNMENT -> "/v1/align";
            case TTS -> "/v1/tts";
            case NLP -> "/v1/nlp/analyze";
            case PRONUNCIATION_ASSESSMENT -> "/v1/speech/pronunciation-assessment";
            case PRONUNCIATION_JUDGE -> "/v1/multimodal/judge";
            case GENERAL_LLM, REASONING_LLM, TUTOR_LLM -> "/v1/llm/generate";
        };

        Object body = command.capability() == AiCapability.PRONUNCIATION_ASSESSMENT
            ? assessmentBody(command) : Map.of(
            "invocation_id", command.invocationId().toString(),
            "provider", command.provider(),
            "model", command.model(),
            "prompt", command.prompt() == null ? "" : command.prompt(),
            "input", command.input() == null ? Map.of() : command.input(),
            "options", command.options() == null ? Map.of() : command.options()
        );

        long start = System.nanoTime();
        try {
            var endpoint = localSpeech != null && "LOCAL_WHISPERX".equals(command.provider()) ? localSpeech : client;
            Map<String, Object> response = endpoint.post()
                .uri(path)
                .header("X-Lyreo-Internal-Token", internalToken)
                // Provider credentials are forwarded only over the private Core -> FastAPI
                // channel. Never log request headers for this client.
                .headers(headers -> {
                    if (command.credential() != null && !command.credential().isBlank()) {
                        headers.set("X-Lyreo-Provider-Credential", command.credential());
                    }
                })
                .bodyValue(body)
                .retrieve()
                .bodyToMono(Map.class)
                .block(timeout);

            long latency = elapsedMs(start);
            if (response == null) {
                throw new AiExecutionException(
                    "AI service returned empty response", true, "AI_EMPTY_RESPONSE"
                );
            }

            Map<String, Object> output = response.get("output") instanceof Map<?, ?> map
                ? (Map<String, Object>) map
                : response;
            Map<String, Object> usage = response.get("usage") instanceof Map<?, ?> rawUsage
                ? (Map<String, Object>) rawUsage
                : Map.of();

            Map<?, ?> metadata = response.get("metadata") instanceof Map<?, ?> values ? values : Map.of();
            Object finish = metadata.get("finish_reason");
            Object status = metadata.get("status");
            boolean llm = command.capability() == AiCapability.GENERAL_LLM
                || command.capability() == AiCapability.REASONING_LLM
                || command.capability() == AiCapability.TUTOR_LLM;
            boolean geminiProvider = "GEMINI".equalsIgnoreCase(command.provider())
                || "TUTOR_GEMINI".equalsIgnoreCase(command.provider());
            boolean completed = geminiProvider
                ? "completed".equals(status) : "stop".equals(finish);
            if ((llm && !completed) || (finish != null && !"stop".equals(finish))
                || (status != null && !"completed".equals(status))) {
                var diagnostics = new java.util.LinkedHashMap<String, Object>();
                if (finish instanceof String reason && reason.matches("[A-Za-z0-9_-]{1,40}"))
                    diagnostics.put("finish_reason", reason);
                if (status instanceof String value && value.matches("[A-Za-z0-9_-]{1,40}"))
                    diagnostics.put("completion_status", value);
                throw new AiExecutionException("AI output did not complete", false, "AI_OUTPUT_INCOMPLETE")
                    .diagnostics(diagnostics)
                    .evidence(new AiExecutionResult(command.invocationId(),command.provider(),command.model(),output,
                        asInteger(usage.get("input_tokens")),asInteger(usage.get("output_tokens")),latency));
            }

            return new AiExecutionResult(
                command.invocationId(),
                command.provider(),
                command.model(),
                output,
                asInteger(usage.get("input_tokens")),
                asInteger(usage.get("output_tokens")),
                latency
            );
        } catch (WebClientResponseException responseFailure) {
            int status = responseFailure.getStatusCode().value();
            boolean fallbackAllowed = status == 408
                || status == 409
                || status == 425
                || status == 429
                || status >= 500;
            throw new AiExecutionException(
                "AI service/provider rejected request with HTTP " + status,
                fallbackAllowed,
                "AI_HTTP_" + status,
                responseFailure
            ).retryAfter(status == 429 ? retryAfterSeconds(responseFailure) : 0)
                .diagnostics(providerDiagnostics(responseFailure, command));
        } catch (WebClientRequestException networkFailure) {
            throw new AiExecutionException(
                "AI service network request failed", true, "AI_NETWORK", networkFailure
            );
        } catch (AiExecutionException known) {
            throw known;
        } catch (RuntimeException failure) {
            // Reactor timeout and unexpected client/runtime failures are treated as route-level
            // failures; the router may try a fallback and the durable job may retry later.
            throw new AiExecutionException(
                "AI capability execution failed",
                true,
                "AI_EXECUTION_FAILED",
                failure
            );
        }
    }

    private Object assessmentBody(AiExecutionCommand command) {
        var multipart = new MultipartBodyBuilder();
        multipart.part("referenceText", command.input().get("referenceText"));
        multipart.part("audio", command.input().get("audio"), MediaType.parseMediaType("audio/wav"))
            .filename("assessment.wav");
        return multipart.build();
    }

    private static long elapsedMs(long startNanos) {
        return Duration.ofNanos(System.nanoTime() - startNanos).toMillis();
    }

    private Map<String,Object> providerDiagnostics(WebClientResponseException failure, AiExecutionCommand command) {
        var result = new LinkedHashMap<String,Object>();
        byte[] body = failure.getResponseBodyAsByteArray();
        if (body.length > 64 * 1024) return result;
        try {
            var data = JSON.readTree(body);
            var status = data.path("provider_status");
            if (status.isIntegralNumber() && status.intValue() >= 400 && status.intValue() <= 599) {
                result.put("provider_status", status.intValue());
                var message = data.path("provider_message");
                if (message.isString()) {
                    String text = message.stringValue();
                    for (String secret : new String[]{command.credential(), internalToken}) {
                        if (secret != null && !secret.isBlank()) text = text.replace(secret, "[redacted]");
                    }
                    text = text.replaceAll("https?://[^\\s\\\"<>]+|data:[^\\s\\\"<>]+", "[URL removed]")
                        .replaceAll("(?i)\\b(?:bearer|basic)\\s+[^\\s\\\"',;}]+", "[redacted]")
                        .replaceAll("(?i)\\b(?:api[_ -]?key|authorization|credential|password|secret|token)\\b(?:[\\\"']?\\s*[:=]\\s*|\\s+)(?:\\\"[^\\\"]*\\\"|'[^']*'|[^\\s,;}]+)", "[redacted]")
                        .replaceAll("(?is)\\b(?:prompt|input|messages|audio_base64|headers)\\b[\\\"'\\s]*[:=].*", "[request detail removed]")
                        .replaceAll("\\p{Cntrl}", " ").strip();
                    if (!text.isBlank()) result.put("provider_message", text.substring(0, Math.min(text.length(), 2048)));
                }
            }
        } catch (RuntimeException ignored) { /* Legacy or non-JSON failures keep their safe HTTP error. */ }
        return result;
    }

    private static long retryAfterSeconds(WebClientResponseException failure) {
        String raw = failure.getHeaders().getFirst("Retry-After");
        if (raw != null) {
            try { return Math.max(1, Long.parseLong(raw)); }
            catch (NumberFormatException ignored) {
                try {
                    return Math.max(1, java.time.Duration.between(java.time.Instant.now(),
                        java.time.ZonedDateTime.parse(raw, java.time.format.DateTimeFormatter.RFC_1123_DATE_TIME).toInstant()).toSeconds());
                } catch (java.time.format.DateTimeParseException invalid) { /* Safe bounded fallback below. */ }
            }
        }
        return 60;
    }

    private static Integer asInteger(Object value) {
        return value instanceof Number number ? number.intValue() : null;
    }
}
