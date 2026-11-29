package com.lyreo.ai.infrastructure.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.lyreo.ai.domain.AiCapability;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.postgresql.PostgreSQLContainer;

class JdbcAiInvocationAuditRollbackIT {

    private static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:18.6-alpine");

    @BeforeAll
    static void startDb() {
        POSTGRES.start();
        Path migrations = Path.of("../../apps/core-service/src/main/resources/db/migration")
            .toAbsolutePath()
            .normalize();
        if (!Files.exists(migrations)) {
            migrations = Path.of("apps/core-service/src/main/resources/db/migration").toAbsolutePath().normalize();
        }
        Flyway.configure()
            .dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
            .locations("filesystem:" + migrations)
            .load()
            .migrate();
    }

    @Test
    void failedAiInvocationAuditRowSurvivesOuterTransactionRollback() {
        HikariConfig config = new HikariConfig();
        config.setJdbcUrl(POSTGRES.getJdbcUrl());
        config.setUsername(POSTGRES.getUsername());
        config.setPassword(POSTGRES.getPassword());
        config.setMaximumPoolSize(2);
        try (HikariDataSource pool = new HikariDataSource(config)) {
            JdbcTemplate jdbc = new JdbcTemplate(pool);
            NamedParameterJdbcTemplate namedJdbc = new NamedParameterJdbcTemplate(pool);
            PlatformTransactionManager txManager = new JdbcTransactionManager(pool);
            JdbcAiInvocationAuditRepository audit = new JdbcAiInvocationAuditRepository(namedJdbc, txManager);
            TransactionTemplate outerTx = new TransactionTemplate(txManager);

            UUID invocationId = UUID.randomUUID();
            assertThatThrownBy(() -> outerTx.executeWithoutResult(status -> {
                audit.started(invocationId, AiCapability.GENERAL_LLM, "DEEPSEEK", "deepseek-chat", Instant.now(), "hash-rb");
                audit.failed(invocationId, Instant.now(), 123L, "AI_PROVIDER_ERROR");
                throw new RuntimeException("Outer transaction rollback");
            })).isInstanceOf(RuntimeException.class);

            var row = jdbc.queryForMap(
                "SELECT status, error_code, latency_ms FROM ai_invocation WHERE id = ?",
                invocationId
            );
            assertThat(row)
                .containsEntry("status", "FAILED")
                .containsEntry("error_code", "AI_PROVIDER_ERROR")
                .containsEntry("latency_ms", 123L);
        }
    }
}
