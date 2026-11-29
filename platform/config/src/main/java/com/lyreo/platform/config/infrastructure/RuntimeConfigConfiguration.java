package com.lyreo.platform.config.infrastructure;

import com.lyreo.platform.config.application.ConsumerReceiptStore;
import com.lyreo.platform.config.application.OperationIdempotencyService;
import com.lyreo.platform.config.application.RuntimeConfigRepository;
import com.lyreo.platform.config.application.RuntimeConfigService;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import tools.jackson.databind.ObjectMapper;

@Configuration
public class RuntimeConfigConfiguration {

    @Bean
    RuntimeConfigRepository runtimeConfigRepository(NamedParameterJdbcTemplate jdbc, ObjectMapper mapper) {
        return new JdbcRuntimeConfigRepository(jdbc, mapper);
    }

    @Bean
    RuntimeConfigService runtimeConfigService(RuntimeConfigRepository repository, ObjectMapper mapper) {
        return new RuntimeConfigService(repository, mapper);
    }

    @Bean
    OperationIdempotencyService operationIdempotencyService(
        NamedParameterJdbcTemplate jdbc,
        ObjectMapper mapper,
        ObjectProvider<PlatformTransactionManager> txManagerProvider
    ) {
        PlatformTransactionManager txManager = txManagerProvider.getIfAvailable();
        return txManager != null
            ? new JdbcOperationIdempotencyService(jdbc, mapper, txManager)
            : new JdbcOperationIdempotencyService(jdbc, mapper);
    }

    @Bean
    ConsumerReceiptStore consumerReceiptStore(NamedParameterJdbcTemplate jdbc) {
        return new JdbcConsumerReceiptStore(jdbc);
    }
}
