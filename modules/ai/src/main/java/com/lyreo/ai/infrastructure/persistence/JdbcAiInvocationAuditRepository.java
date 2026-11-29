package com.lyreo.ai.infrastructure.persistence;

import com.lyreo.ai.application.port.AiInvocationAuditRepository;
import com.lyreo.ai.domain.AiCapability;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

public final class JdbcAiInvocationAuditRepository implements AiInvocationAuditRepository {
    private final NamedParameterJdbcTemplate jdbc;
    private final TransactionTemplate requiresNewTx;

    public JdbcAiInvocationAuditRepository(NamedParameterJdbcTemplate jdbc) {
        this(jdbc, defaultTransactionManager(jdbc));
    }

    public JdbcAiInvocationAuditRepository(NamedParameterJdbcTemplate jdbc, PlatformTransactionManager txManager) {
        this.jdbc = Objects.requireNonNull(jdbc, "jdbc");
        if (txManager != null) {
            TransactionTemplate template = new TransactionTemplate(txManager);
            template.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
            this.requiresNewTx = template;
        } else {
            this.requiresNewTx = null;
        }
    }

    private static PlatformTransactionManager defaultTransactionManager(NamedParameterJdbcTemplate jdbc) {
        Objects.requireNonNull(jdbc, "jdbc");
        DataSource dataSource = jdbc.getJdbcTemplate().getDataSource();
        return dataSource != null ? new JdbcTransactionManager(dataSource) : null;
    }

    private void runRequiresNew(Runnable action) {
        if (requiresNewTx != null) {
            requiresNewTx.executeWithoutResult(status -> action.run());
        } else {
            action.run();
        }
    }

    @Override
    public void started(UUID id, AiCapability capability, String provider, String model, Instant at, String requestHash) {
        runRequiresNew(() -> jdbc.update("""
            INSERT INTO ai_invocation(id, capability, provider_code, model, status, started_at, request_hash)
            VALUES (:id, :capability, :provider, :model, 'RUNNING', :startedAt, :requestHash)
            """, new MapSqlParameterSource().addValue("id", id).addValue("capability", capability.name())
            .addValue("provider", provider).addValue("model", model).addValue("startedAt", Timestamp.from(at)).addValue("requestHash", requestHash)));
    }

    @Override
    public void succeeded(UUID id, Instant at, long latencyMs, Integer inputTokens, Integer outputTokens) {
        runRequiresNew(() -> jdbc.update("""
            UPDATE ai_invocation SET status='SUCCEEDED', finished_at=:at, latency_ms=:latency,
              input_tokens=:inputTokens, output_tokens=:outputTokens WHERE id=:id
            """, new MapSqlParameterSource().addValue("id", id).addValue("at", Timestamp.from(at)).addValue("latency", latencyMs)
            .addValue("inputTokens", inputTokens).addValue("outputTokens", outputTokens)));
    }

    @Override
    public void failed(UUID id, Instant at, long latencyMs, String errorCode) {
        runRequiresNew(() -> jdbc.update("""
            UPDATE ai_invocation SET status='FAILED', finished_at=:at, latency_ms=:latency, error_code=:error WHERE id=:id
            """, Map.of("id", id, "at", Timestamp.from(at), "latency", latencyMs, "error", errorCode)));
    }
}
