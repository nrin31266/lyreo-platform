package com.lyreo.lesson.infrastructure.persistence;

import com.lyreo.entitlement.api.FeatureAccess;
import com.lyreo.entitlement.api.FeatureAccessProvider;
import com.lyreo.entitlement.api.FeatureKey;
import com.lyreo.lesson.application.port.CommunityLessons;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

/** Exposes daily personal YouTube creation usage in the learner plan entitlement matrix. */
@Component
public class JdbcPersonalLessonQuotaProvider implements FeatureAccessProvider {
    private static final FeatureKey FEATURE_KEY = FeatureKey.of("lesson.youtube.create");
    private static final ZoneId QUOTA_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    private final NamedParameterJdbcTemplate db;
    private final ObjectMapper mapper;

    public JdbcPersonalLessonQuotaProvider(NamedParameterJdbcTemplate db, ObjectMapper mapper) {
        this.db = db;
        this.mapper = mapper;
    }

    @Override
    public FeatureKey featureKey() {
        return FEATURE_KEY;
    }

    @Override
    public FeatureAccess evaluate(UUID userId, boolean plus, Instant now) {
        var settingsJson = db.queryForObject("SELECT settings FROM lesson_processing_limits", Map.of(), String.class);
        var limits = mapper.readValue(settingsJson, CommunityLessons.Limits.class);
        int limit = Math.max(0, plus ? limits.plus() : limits.free());

        LocalDate today = LocalDate.ofInstant(now, QUOTA_ZONE);
        Instant dayStart = today.atStartOfDay(QUOTA_ZONE).toInstant();
        Instant resetAt = today.plusDays(1).atStartOfDay(QUOTA_ZONE).toInstant();

        Integer count = db.queryForObject("""
            SELECT count(*)
            FROM lesson_shelf s
            JOIN lesson_community_state c USING(lesson_id)
            WHERE s.learner_id = :user
              AND s.charged
              AND c.state <> 'FAILED'
              AND s.created_at >= :dayStart
            """, Map.of(
                "user", userId,
                "dayStart", OffsetDateTime.ofInstant(dayStart, ZoneOffset.UTC)
            ), Integer.class);
        int used = Math.max(0, count == null ? 0 : count);
        int remaining = Math.max(0, limit - used);
        boolean granted = remaining > 0;

        return new FeatureAccess(
            FEATURE_KEY.value(),
            granted,
            plus ? "PLUS" : "FREE",
            "PERIOD_USAGE",
            limit,
            used,
            remaining,
            resetAt,
            granted ? null : "QUOTA_EXCEEDED",
            "community-v1"
        );
    }
}
