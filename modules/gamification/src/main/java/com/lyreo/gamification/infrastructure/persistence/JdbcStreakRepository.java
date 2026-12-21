package com.lyreo.gamification.infrastructure.persistence;

import com.lyreo.gamification.application.port.StreakRepository;
import com.lyreo.gamification.domain.LearnerStreak;
import com.lyreo.gamification.domain.StreakFreezeUse;
import java.sql.Date;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

public final class JdbcStreakRepository implements StreakRepository {
    private final NamedParameterJdbcTemplate jdbc;

    public JdbcStreakRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void lockLearner(UUID learnerId) {
        jdbc.queryForObject(
            "SELECT pg_advisory_xact_lock(hashtextextended(:lockKey, 0))",
            Map.of("lockKey", "gamification-streak:" + learnerId),
            Object.class
        );
    }

    @Override
    public boolean recordStudyDate(UUID learnerId, LocalDate studyDate, UUID firstFactId) {
        int inserted = jdbc.update(
            """
            INSERT INTO learner_streak_day(learner_id, study_date, first_fact_id)
            VALUES (:learnerId, :studyDate, :firstFactId)
            ON CONFLICT (learner_id, study_date) DO NOTHING
            """,
            Map.of(
                "learnerId", learnerId,
                "studyDate", Date.valueOf(studyDate),
                "firstFactId", firstFactId
            )
        );
        return inserted == 1;
    }

    @Override
    public List<LocalDate> listStudyDates(UUID learnerId) {
        return jdbc.query(
            """
            SELECT study_date
            FROM learner_streak_day
            WHERE learner_id = :learnerId
            ORDER BY study_date ASC
            """,
            Map.of("learnerId", learnerId),
            (rs, rowNum) -> rs.getDate("study_date").toLocalDate()
        );
    }

    @Override
    public LearnerStreak upsertStreak(
        UUID learnerId,
        int currentStreak,
        int longestStreak,
        LocalDate lastStudyDate
    ) {
        return jdbc.queryForObject(
            """
            INSERT INTO learner_streak(
                learner_id, current_streak, longest_streak, last_study_date, updated_at
            ) VALUES (
                :learnerId, :currentStreak, :longestStreak, :lastStudyDate, now()
            )
            ON CONFLICT (learner_id) DO UPDATE SET
                current_streak = excluded.current_streak,
                longest_streak = GREATEST(learner_streak.longest_streak, excluded.longest_streak),
                last_study_date = excluded.last_study_date,
                updated_at = now()
            RETURNING learner_id, current_streak, longest_streak, last_study_date, updated_at
            """,
            Map.of(
                "learnerId", learnerId,
                "currentStreak", currentStreak,
                "longestStreak", longestStreak,
                "lastStudyDate", Date.valueOf(lastStudyDate)
            ),
            (rs, rowNum) -> new LearnerStreak(
                rs.getObject("learner_id", UUID.class),
                rs.getInt("current_streak"),
                rs.getInt("longest_streak"),
                rs.getDate("last_study_date").toLocalDate(),
                rs.getTimestamp("updated_at").toInstant()
            )
        );
    }

    @Override
    public LearnerStreak findStreak(UUID learnerId) {
        return jdbc.query(
            """
            SELECT learner_id, current_streak, longest_streak, last_study_date, updated_at
            FROM learner_streak
            WHERE learner_id = :learnerId
            """,
            Map.of("learnerId", learnerId),
            (rs, rowNum) -> {
                Date lastDate = rs.getDate("last_study_date");
                return new LearnerStreak(
                    rs.getObject("learner_id", UUID.class),
                    rs.getInt("current_streak"),
                    rs.getInt("longest_streak"),
                    lastDate == null ? null : lastDate.toLocalDate(),
                    rs.getTimestamp("updated_at").toInstant()
                );
            }
        ).stream().findFirst().orElseGet(() -> LearnerStreak.empty(learnerId));
    }

    @Override
    public List<LocalDate> listProtectedDates(UUID learnerId) {
        return jdbc.query(
            """
            SELECT protected_date FROM streak_freeze_use
            WHERE learner_id = :learnerId ORDER BY protected_date ASC
            """,
            Map.of("learnerId", learnerId),
            (rs, rowNum) -> rs.getDate("protected_date").toLocalDate()
        );
    }

    @Override
    public Optional<StreakFreezeUse> findFreezeUse(UUID learnerId, UUID idempotencyKey) {
        return jdbc.query(
            """
            SELECT id, learner_id, protected_date, idempotency_key, remaining_quantity, used_at
            FROM streak_freeze_use
            WHERE learner_id = :learnerId AND idempotency_key = :idempotencyKey
            """,
            Map.of("learnerId", learnerId, "idempotencyKey", idempotencyKey),
            JdbcStreakRepository::freezeUse
        ).stream().findFirst();
    }

    @Override
    public StreakFreezeUse consumeFreeze(UUID learnerId, LocalDate protectedDate, UUID idempotencyKey) {
        var existing = findFreezeUse(learnerId, idempotencyKey);
        if (existing.isPresent()) {
            return existing.get();
        }
        var inventory = jdbc.query(
            """
            SELECT i.quantity FROM learner_inventory i
            JOIN shop_item s ON s.id = i.item_id
            WHERE i.learner_id = :learnerId AND s.sku = 'streak-freeze'
              AND i.quantity > 0 AND (i.expires_at IS NULL OR i.expires_at > clock_timestamp())
            FOR UPDATE OF i
            """,
            Map.of("learnerId", learnerId),
            (rs, rowNum) -> rs.getInt("quantity")
        ).stream().findFirst().orElseThrow(() ->
            new com.lyreo.contracts.errors.StateConflictException("No streak freeze item available"));
        int remaining = inventory - 1;
        if (remaining == 0) {
            jdbc.update(
                "DELETE FROM learner_inventory WHERE learner_id = :learnerId AND item_id = " +
                    "(SELECT id FROM shop_item WHERE sku = 'streak-freeze')",
                Map.of("learnerId", learnerId)
            );
        } else {
            jdbc.update(
                """
                UPDATE learner_inventory SET quantity = :remaining
                WHERE learner_id = :learnerId AND item_id =
                    (SELECT id FROM shop_item WHERE sku = 'streak-freeze')
                """,
                Map.of("learnerId", learnerId, "remaining", remaining)
            );
        }
        UUID id = UUID.randomUUID();
        return jdbc.queryForObject(
            """
            INSERT INTO streak_freeze_use(id, learner_id, protected_date, idempotency_key, remaining_quantity)
            VALUES (:id, :learnerId, :protectedDate, :idempotencyKey, :remaining)
            RETURNING id, learner_id, protected_date, idempotency_key, remaining_quantity, used_at
            """,
            Map.of(
                "id", id,
                "learnerId", learnerId,
                "protectedDate", Date.valueOf(protectedDate),
                "idempotencyKey", idempotencyKey,
                "remaining", remaining
            ),
            JdbcStreakRepository::freezeUse
        );
    }

    @Override
    public List<StreakFreezeUse> listFreezeUses(UUID learnerId) {
        return jdbc.query(
            """
            SELECT id, learner_id, protected_date, idempotency_key, remaining_quantity, used_at
            FROM streak_freeze_use WHERE learner_id = :learnerId ORDER BY used_at DESC, id DESC
            """,
            Map.of("learnerId", learnerId),
            JdbcStreakRepository::freezeUse
        );
    }

    private static StreakFreezeUse freezeUse(java.sql.ResultSet rs, int rowNum) throws java.sql.SQLException {
        return new StreakFreezeUse(
            rs.getObject("id", UUID.class),
            rs.getObject("learner_id", UUID.class),
            rs.getDate("protected_date").toLocalDate(),
            rs.getObject("idempotency_key", UUID.class),
            rs.getInt("remaining_quantity"),
            rs.getTimestamp("used_at").toInstant()
        );
    }
}
