package com.lyreo.ai.application.execution;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.lyreo.ai.application.port.AiExecutionGateway;
import com.lyreo.ai.application.port.AiInvocationAuditRepository;
import com.lyreo.ai.application.port.AiRouteRepository;
import com.lyreo.ai.application.routing.AiRouter;
import com.lyreo.ai.domain.AiCapability;
import com.lyreo.ai.domain.AiRoute;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class AiInvocationServiceOptionsTest {

    @Test
    void stripsThinkingOptionForNonDeepSeekFallbackWhileKeepingItForDeepSeek() {
        AiRouteRepository routes = mock(AiRouteRepository.class);
        AiExecutionGateway gateway = mock(AiExecutionGateway.class);
        AiInvocationAuditRepository audit = mock(AiInvocationAuditRepository.class);

        AiRoute deepseek = new AiRoute(UUID.randomUUID(), "DEEPSEEK", "deepseek-chat", AiCapability.GENERAL_LLM, 1, true);
        AiRoute groq = new AiRoute(UUID.randomUUID(), "GROQ", "openai/gpt-oss-120b", AiCapability.GENERAL_LLM, 2, true);
        when(routes.findEnabledRoutes(AiCapability.GENERAL_LLM)).thenReturn(List.of(deepseek, groq));
        when(routes.decryptedCredentialFor(any())).thenReturn("secret");

        when(gateway.execute(any())).thenAnswer(inv -> {
            AiExecutionCommand cmd = inv.getArgument(0);
            if ("DEEPSEEK".equals(cmd.provider())) {
                throw new AiExecutionException("Rate limited", true, "PROVIDER_QUOTA_WAIT");
            }
            return new AiExecutionResult(cmd.invocationId(), "GROQ", cmd.model(), Map.of("content", "ok"), 10, 5, 25L);
        });

        AiInvocationService service = new AiInvocationService(
            new AiRouter(routes),
            routes,
            gateway,
            audit,
            Set.of("GROQ")
        );

        AiExecutionResult result = service.execute(
            AiCapability.GENERAL_LLM,
            "System prompt",
            Map.of("question", "Hi"),
            Map.of("response_format", "text", "thinking", "disabled", "max_output_tokens", 1100)
        );

        assertThat(result.provider()).isEqualTo("GROQ");
        ArgumentCaptor<AiExecutionCommand> commands = ArgumentCaptor.forClass(AiExecutionCommand.class);
        verify(gateway, times(2)).execute(commands.capture());

        AiExecutionCommand first = commands.getAllValues().get(0);
        assertThat(first.provider()).isEqualTo("DEEPSEEK");
        assertThat(first.options()).containsEntry("thinking", "disabled");
        assertThat(first.options()).containsEntry("max_output_tokens", 1100);

        AiExecutionCommand second = commands.getAllValues().get(1);
        assertThat(second.provider()).isEqualTo("GROQ");
        assertThat(second.options()).doesNotContainKey("thinking");
        assertThat(second.options()).containsEntry("max_output_tokens", 1100);
    }

    @Test
    void observerInheritsIntoChildVirtualThreads() throws Exception {
        AiRouteRepository routes = mock(AiRouteRepository.class);
        AiExecutionGateway gateway = mock(AiExecutionGateway.class);
        AiInvocationAuditRepository audit = mock(AiInvocationAuditRepository.class);

        AiRoute deepseek = new AiRoute(UUID.randomUUID(), "DEEPSEEK", "deepseek-flash", AiCapability.GENERAL_LLM, 1, true);
        when(routes.findEnabledRoutes(AiCapability.GENERAL_LLM)).thenReturn(List.of(deepseek));
        when(routes.decryptedCredentialFor(any())).thenReturn("secret");
        when(gateway.execute(any())).thenAnswer(inv -> {
            AiExecutionCommand cmd = inv.getArgument(0);
            return new AiExecutionResult(cmd.invocationId(), "DEEPSEEK", cmd.model(), Map.of("content", "{}"), 12, 8, 15L);
        });

        AiInvocationService service = new AiInvocationService(new AiRouter(routes), routes, gateway, audit);
        var attempts = new CopyOnWriteArrayList<AiInvocationService.Attempt>();

        try (var observation = service.observe(attempts::add);
             var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            executor.submit(() -> service.execute(AiCapability.GENERAL_LLM, "Prompt", Map.of(), Map.of())).get();
        }

        assertThat(attempts).hasSize(1);
        assertThat(attempts.getFirst().provider()).isEqualTo("DEEPSEEK");
        assertThat(attempts.getFirst().model()).isEqualTo("deepseek-flash");
    }
}
