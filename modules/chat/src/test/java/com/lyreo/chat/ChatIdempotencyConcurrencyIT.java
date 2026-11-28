package com.lyreo.chat;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.lyreo.contracts.errors.IdempotencyConflictException;
import com.lyreo.platform.config.infrastructure.JdbcOperationIdempotencyService;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.ObjectMapper;

class ChatIdempotencyConcurrencyIT {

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

    private static HikariDataSource singleConnectionPool() {
        HikariConfig config = new HikariConfig();
        config.setJdbcUrl(POSTGRES.getJdbcUrl());
        config.setUsername(POSTGRES.getUsername());
        config.setPassword(POSTGRES.getPassword());
        config.setMaximumPoolSize(1);
        config.setConnectionTimeout(2000);
        return new HikariDataSource(config);
    }

    @Test
    void threePhaseIdempotencyReleasesConnectionDuringSlowWorkHandlesInFlightConflictsAndCleansUpOnFailure() throws Exception {
        try (HikariDataSource pool = singleConnectionPool()) {
            JdbcTemplate jdbc = new JdbcTemplate(pool);
            NamedParameterJdbcTemplate namedJdbc = new NamedParameterJdbcTemplate(pool);
            PlatformTransactionManager txManager = new JdbcTransactionManager(pool);
            JdbcOperationIdempotencyService idempotency =
                new JdbcOperationIdempotencyService(namedJdbc, new ObjectMapper(), txManager);

            UUID learnerId = UUID.randomUUID();
            jdbc.update("INSERT INTO app_user(id, keycloak_subject) VALUES (?, ?)", learnerId, "idem-" + learnerId);

            CountDownLatch insideSlowAction = new CountDownLatch(1);
            CountDownLatch releaseSlowAction = new CountDownLatch(1);
            AtomicBoolean txWasActiveInsideAction = new AtomicBoolean(true);

            try (var exec = Executors.newFixedThreadPool(2)) {
                Future<String> first = exec.submit(() -> idempotency.execute(
                    learnerId,
                    "CHAT_ASK",
                    "key-in-flight",
                    "fp-1",
                    String.class,
                    () -> {
                        txWasActiveInsideAction.set(TransactionSynchronizationManager.isActualTransactionActive());
                        insideSlowAction.countDown();
                        try {
                            assertThat(releaseSlowAction.await(5, TimeUnit.SECONDS)).isTrue();
                        } catch (InterruptedException e) {
                            Thread.currentThread().interrupt();
                            throw new RuntimeException(e);
                        }
                        return "ok-answer";
                    }
                ));

                assertThat(insideSlowAction.await(5, TimeUnit.SECONDS)).isTrue();
                assertThat(txWasActiveInsideAction.get()).isFalse();

                // Even with maximumPoolSize=1, another thread can acquire the sole connection while action is running!
                Integer one = jdbc.queryForObject("SELECT 1", Integer.class);
                assertThat(one).isEqualTo(1);

                // In-flight row exists with status_code = 102
                Integer statusCode = jdbc.queryForObject(
                    "SELECT status_code FROM operation_idempotency_record WHERE learner_id = ? AND idempotency_key = 'key-in-flight'",
                    Integer.class,
                    learnerId
                );
                assertThat(statusCode).isEqualTo(102);

                // Concurrent duplicate key during Phase 2 gets IdempotencyConflictException (409)
                assertThatThrownBy(() -> idempotency.execute(
                    learnerId,
                    "CHAT_ASK",
                    "key-in-flight",
                    "fp-1",
                    String.class,
                    () -> "should-not-run"
                )).isInstanceOf(IdempotencyConflictException.class);

                releaseSlowAction.countDown();
                assertThat(first.get(5, TimeUnit.SECONDS)).isEqualTo("ok-answer");
            }

            // Phase 3 updated row to 200 and replay returns cached value without invoking action
            Integer completedStatus = jdbc.queryForObject(
                "SELECT status_code FROM operation_idempotency_record WHERE learner_id = ? AND idempotency_key = 'key-in-flight'",
                Integer.class,
                learnerId
            );
            assertThat(completedStatus).isEqualTo(200);
            String replayed = idempotency.execute(
                learnerId, "CHAT_ASK", "key-in-flight", "fp-1", String.class,
                () -> { throw new AssertionError("Should not execute on replay"); }
            );
            assertThat(replayed).isEqualTo("ok-answer");

            // Failure during Phase 2 deletes 102 claim so retry succeeds
            assertThatThrownBy(() -> idempotency.execute(
                learnerId, "CHAT_ASK", "key-fail-retry", "fp-fail", String.class,
                () -> { throw new IllegalStateException("LLM timeout"); }
            )).isInstanceOf(IllegalStateException.class);

            Integer remainingFailRows = jdbc.queryForObject(
                "SELECT count(*) FROM operation_idempotency_record WHERE learner_id = ? AND idempotency_key = 'key-fail-retry'",
                Integer.class,
                learnerId
            );
            assertThat(remainingFailRows).isZero();

            String retried = idempotency.execute(
                learnerId, "CHAT_ASK", "key-fail-retry", "fp-fail", String.class,
                () -> "recovered"
            );
            assertThat(retried).isEqualTo("recovered");
        }
    }
}
