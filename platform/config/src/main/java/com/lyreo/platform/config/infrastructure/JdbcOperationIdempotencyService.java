package com.lyreo.platform.config.infrastructure;

import com.lyreo.contracts.errors.IdempotencyConflictException;
import com.lyreo.contracts.errors.RequestValidationException;
import com.lyreo.platform.config.application.OperationIdempotencyService;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Supplier;
import javax.sql.DataSource;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

/**
 * PostgreSQL-backed idempotency execution guard.
 *
 * <p>When invoked without an active transaction, uses a 3-phase claim/execute/complete flow so
 * slow external calls (such as LLM HTTP requests) do not hold database locks or JDBC connections.
 */
public class JdbcOperationIdempotencyService implements OperationIdempotencyService {
    private static final int STATUS_IN_PROGRESS = 102;
    private static final int STATUS_SUCCEEDED = 200;

    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final TransactionTemplate txTemplate;

    public JdbcOperationIdempotencyService(NamedParameterJdbcTemplate jdbc, ObjectMapper mapper) {
        this(jdbc, mapper, defaultTransactionManager(jdbc));
    }

    public JdbcOperationIdempotencyService(
        NamedParameterJdbcTemplate jdbc,
        ObjectMapper mapper,
        PlatformTransactionManager txManager
    ) {
        this.jdbc = Objects.requireNonNull(jdbc, "jdbc");
        this.mapper = Objects.requireNonNull(mapper, "mapper");
        this.txTemplate = new TransactionTemplate(Objects.requireNonNull(txManager, "txManager"));
    }

    private static PlatformTransactionManager defaultTransactionManager(NamedParameterJdbcTemplate jdbc) {
        Objects.requireNonNull(jdbc, "jdbc");
        DataSource dataSource = Objects.requireNonNull(jdbc.getJdbcTemplate().getDataSource(), "dataSource");
        return new JdbcTransactionManager(dataSource);
    }

    @Override
    public <T> T execute(
        UUID learnerId,
        String operation,
        String idempotencyKey,
        String requestFingerprint,
        Class<T> responseType,
        Supplier<T> action
    ) {
        if (idempotencyKey == null || idempotencyKey.isBlank()) {
            return action.get();
        }
        Objects.requireNonNull(learnerId, "learnerId");
        Objects.requireNonNull(operation, "operation");
        Objects.requireNonNull(responseType, "responseType");
        String normalizedKey = idempotencyKey.trim();
        if (normalizedKey.length() > 128) {
            throw new RequestValidationException("Idempotency-Key must be at most 128 characters");
        }
        String fingerprintHash = sha256(requestFingerprint == null ? "" : requestFingerprint);

        if (TransactionSynchronizationManager.isActualTransactionActive()) {
            return executeInActiveTransaction(
                learnerId, operation, normalizedKey, fingerprintHash, responseType, action
            );
        }

        ClaimOutcome<T> claim = txTemplate.execute(status ->
            claimOrReplay(learnerId, operation, normalizedKey, fingerprintHash, responseType)
        );
        if (claim != null && claim.cached()) {
            return claim.value();
        }

        final T result;
        final String responseJson;
        try {
            result = action.get();
            responseJson = serialize(result);
        } catch (Throwable failure) {
            try {
                txTemplate.executeWithoutResult(status -> deleteInFlightClaim(learnerId, operation, normalizedKey));
            } catch (Throwable cleanupFailure) {
                failure.addSuppressed(cleanupFailure);
            }
            if (failure instanceof RuntimeException re) {
                throw re;
            }
            if (failure instanceof Error err) {
                throw err;
            }
            throw new IllegalStateException(failure);
        }

        txTemplate.executeWithoutResult(status ->
            completeClaim(learnerId, operation, normalizedKey, responseJson)
        );
        return result;
    }

    private <T> T executeInActiveTransaction(
        UUID learnerId,
        String operation,
        String normalizedKey,
        String fingerprintHash,
        Class<T> responseType,
        Supplier<T> action
    ) {
        acquireLockAndCleanup(learnerId, operation, normalizedKey);
        var existing = findExisting(learnerId, operation, normalizedKey);
        if (existing != null) {
            return handleExisting(existing, fingerprintHash, normalizedKey, responseType);
        }

        T result = action.get();
        jdbc.update("""
            INSERT INTO operation_idempotency_record(
                learner_id, operation, idempotency_key, request_fingerprint, status_code, response_json
            ) VALUES (
                :learnerId, :operation, :key, :fingerprint, 200, CAST(:responseJson AS jsonb)
            )
            """, new MapSqlParameterSource()
            .addValue("learnerId", learnerId)
            .addValue("operation", operation)
            .addValue("key", normalizedKey)
            .addValue("fingerprint", fingerprintHash)
            .addValue("responseJson", serialize(result)));
        return result;
    }

    private <T> ClaimOutcome<T> claimOrReplay(
        UUID learnerId,
        String operation,
        String normalizedKey,
        String fingerprintHash,
        Class<T> responseType
    ) {
        acquireLockAndCleanup(learnerId, operation, normalizedKey);
        StoredRecord existing = findExisting(learnerId, operation, normalizedKey);
        if (existing != null) {
            return ClaimOutcome.ofCached(handleExisting(existing, fingerprintHash, normalizedKey, responseType));
        }

        jdbc.update("""
            INSERT INTO operation_idempotency_record(
                learner_id, operation, idempotency_key, request_fingerprint, status_code, response_json
            ) VALUES (
                :learnerId, :operation, :key, :fingerprint, 102, '{}'::jsonb
            )
            """, new MapSqlParameterSource()
            .addValue("learnerId", learnerId)
            .addValue("operation", operation)
            .addValue("key", normalizedKey)
            .addValue("fingerprint", fingerprintHash));
        return ClaimOutcome.claimed();
    }

    private void acquireLockAndCleanup(UUID learnerId, String operation, String normalizedKey) {
        jdbc.queryForObject(
            "SELECT pg_advisory_xact_lock(hashtextextended(:lockKey, 0))",
            new MapSqlParameterSource("lockKey", learnerId + ":" + operation + ":" + normalizedKey),
            Object.class
        );

        jdbc.update("""
            DELETE FROM operation_idempotency_record
             WHERE learner_id = :learnerId
               AND operation = :operation
               AND idempotency_key = :key
               AND (expires_at <= now()
                    OR (status_code = 102 AND created_at <= now() - interval '2 minutes'))
            """, new MapSqlParameterSource()
            .addValue("learnerId", learnerId)
            .addValue("operation", operation)
            .addValue("key", normalizedKey));
    }

    private StoredRecord findExisting(UUID learnerId, String operation, String normalizedKey) {
        return jdbc.query("""
            SELECT request_fingerprint, status_code, response_json::text AS response_json
              FROM operation_idempotency_record
             WHERE learner_id = :learnerId
               AND operation = :operation
               AND idempotency_key = :key
            """, new MapSqlParameterSource()
            .addValue("learnerId", learnerId)
            .addValue("operation", operation)
            .addValue("key", normalizedKey), (rs, rowNum) -> new StoredRecord(
            rs.getString("request_fingerprint"),
            rs.getInt("status_code"),
            rs.getString("response_json")
        )).stream().findFirst().orElse(null);
    }

    private <T> T handleExisting(
        StoredRecord record,
        String fingerprintHash,
        String normalizedKey,
        Class<T> responseType
    ) {
        if (!Objects.equals(record.fingerprint(), fingerprintHash)) {
            throw new IdempotencyConflictException(
                "Idempotency-Key was already used with a different request payload.",
                normalizedKey
            );
        }
        if (record.statusCode() == STATUS_IN_PROGRESS) {
            throw new IdempotencyConflictException(
                "A request with this Idempotency-Key is currently in progress.",
                normalizedKey
            );
        }
        if (record.statusCode() != STATUS_SUCCEEDED) {
            throw new IdempotencyConflictException(
                "Idempotency-Key cannot be replayed.",
                normalizedKey
            );
        }
        return deserialize(record.responseJson(), responseType);
    }

    private void completeClaim(UUID learnerId, String operation, String normalizedKey, String responseJson) {
        jdbc.update("""
            UPDATE operation_idempotency_record
               SET status_code = 200,
                   response_json = CAST(:responseJson AS jsonb)
             WHERE learner_id = :learnerId
               AND operation = :operation
               AND idempotency_key = :key
               AND status_code = 102
            """, new MapSqlParameterSource()
            .addValue("learnerId", learnerId)
            .addValue("operation", operation)
            .addValue("key", normalizedKey)
            .addValue("responseJson", responseJson));
    }

    private void deleteInFlightClaim(UUID learnerId, String operation, String normalizedKey) {
        jdbc.update("""
            DELETE FROM operation_idempotency_record
             WHERE learner_id = :learnerId
               AND operation = :operation
               AND idempotency_key = :key
               AND status_code = 102
            """, new MapSqlParameterSource()
            .addValue("learnerId", learnerId)
            .addValue("operation", operation)
            .addValue("key", normalizedKey));
    }

    private String serialize(Object value) {
        try {
            return mapper.writeValueAsString(value);
        } catch (Exception ex) {
            throw new IllegalStateException("Unable to serialize idempotent response", ex);
        }
    }

    private <T> T deserialize(String json, Class<T> responseType) {
        try {
            return mapper.readValue(json, responseType);
        } catch (Exception ex) {
            throw new IllegalStateException("Unable to deserialize idempotent response", ex);
        }
    }

    private static String sha256(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                .digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }

    private record StoredRecord(String fingerprint, int statusCode, String responseJson) {}

    private record ClaimOutcome<T>(boolean cached, T value) {
        static <T> ClaimOutcome<T> claimed() {
            return new ClaimOutcome<>(false, null);
        }

        static <T> ClaimOutcome<T> ofCached(T value) {
            return new ClaimOutcome<>(true, value);
        }
    }
}
