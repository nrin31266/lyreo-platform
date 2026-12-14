package com.lyreo.ai.infrastructure;

import com.lyreo.ai.application.admin.AiAdminService;
import com.lyreo.ai.application.execution.AiInvocationService;
import com.lyreo.ai.application.port.AiAdminRepository;
import com.lyreo.ai.application.routing.AiRouter;
import com.lyreo.ai.application.routing.AiRoutingSnapshotService;
import com.lyreo.ai.infrastructure.integration.FastApiAiExecutionGateway;
import com.lyreo.ai.infrastructure.persistence.JdbcAiAdminRepository;
import com.lyreo.ai.infrastructure.persistence.JdbcAiInvocationAuditRepository;
import com.lyreo.ai.infrastructure.persistence.JdbcAiRouteRepository;
import com.lyreo.platform.security.SecretCipher;
import java.time.Duration;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.web.reactive.function.client.WebClient;

@Configuration
public class AiConfiguration {

    @Bean
    SecretCipher secretCipher(@Value("${lyreo.security.master-encryption-key}") String key) {
        return SecretCipher.fromBase64(key);
    }

    @Bean
    JdbcAiRouteRepository aiRouteRepository(NamedParameterJdbcTemplate jdbc, SecretCipher cipher) {
        return new JdbcAiRouteRepository(jdbc, cipher);
    }

    @Bean
    FastApiAiExecutionGateway aiExecutionGateway(
        WebClient.Builder builder,
        @Value("${lyreo.ai-service.base-url}") String baseUrl,
        @Value("${lyreo.ai-service.local-speech-url:}") String localSpeechUrl,
        @Value("${lyreo.ai-service.internal-token}") String internalToken,
        @Value("${lyreo.ai-service.timeout-seconds:300}") long timeoutSeconds
    ) {
        return new FastApiAiExecutionGateway(
            builder.baseUrl(baseUrl).codecs(codecs -> codecs.defaultCodecs().maxInMemorySize(64 * 1024 * 1024)).build(),
            localSpeechUrl.isBlank() ? null : builder.baseUrl(localSpeechUrl).build(),
            Duration.ofSeconds(timeoutSeconds),
            internalToken
        );
    }

    @Bean
    AiRouter aiRouter(JdbcAiRouteRepository repository) {
        return new AiRouter(repository);
    }

    @Bean
    AiRoutingSnapshotService aiRoutingSnapshotService(JdbcAiRouteRepository repository) {
        return new AiRoutingSnapshotService(repository);
    }

    @Bean
    JdbcAiInvocationAuditRepository aiInvocationAuditRepository(
        NamedParameterJdbcTemplate jdbc,
        ObjectProvider<PlatformTransactionManager> txManagerProvider
    ) {
        PlatformTransactionManager txManager = txManagerProvider.getIfAvailable();
        return txManager != null
            ? new JdbcAiInvocationAuditRepository(jdbc, txManager)
            : new JdbcAiInvocationAuditRepository(jdbc);
    }

    @Bean
    AiAdminRepository aiAdminRepository(NamedParameterJdbcTemplate jdbc) {
        return new JdbcAiAdminRepository(jdbc);
    }

    @Bean
    AiAdminService aiAdminService(AiAdminRepository repository, SecretCipher cipher) {
        return new AiAdminService(repository, cipher);
    }

    @Bean
    @org.springframework.context.annotation.Profile("dev")
    @org.springframework.boot.autoconfigure.condition.ConditionalOnProperty(
        name = "lyreo.ai-service.dev-mock-routes-enabled", havingValue = "true")
    DevAiBootstrap devAiBootstrap(AiAdminService admin) { return new DevAiBootstrap(admin); }

    @Bean
    AiInvocationService aiInvocationService(
        AiRouter router,
        JdbcAiRouteRepository repository,
        FastApiAiExecutionGateway gateway,
        JdbcAiInvocationAuditRepository audit,
        @Value("${lyreo.ai-service.confirmed-free-providers:}") String confirmedFreeProviders
    ) {
        var confirmed = java.util.Arrays.stream(confirmedFreeProviders.split(","))
            .map(String::strip).map(value -> value.toUpperCase(java.util.Locale.ROOT))
            .filter(value -> !value.isBlank()).collect(java.util.stream.Collectors.toSet());
        return new AiInvocationService(router, repository, gateway, audit, confirmed);
    }
}
