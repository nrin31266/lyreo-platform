package com.lyreo.lesson.infrastructure.persistence;

import com.lyreo.contracts.errors.*;
import com.lyreo.entitlement.api.EntitlementService;
import com.lyreo.entitlement.api.FeatureKey;
import com.lyreo.entitlement.api.QuotaExceededException;
import com.lyreo.lesson.application.authoring.LessonAuthoringService;
import com.lyreo.lesson.application.port.AuthoringSourcePort;
import com.lyreo.lesson.application.port.CommunityLessons;
import com.lyreo.lesson.infrastructure.integration.AuthoringYoutubeSource;
import com.lyreo.platform.jobs.application.BackgroundJobService;
import com.lyreo.platform.jobs.domain.BackgroundJob;
import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

@Component
public class JdbcCommunityLessons implements CommunityLessons {
    private static final TypeReference<List<ActivityQuickItem>> ACTIVITY_QUICK_LIST = new TypeReference<>() {};
    private final NamedParameterJdbcTemplate db;
    private final LessonAuthoringService authoring;
    private final EntitlementService plans;
    private final ObjectMapper mapper;
    private final BackgroundJobService jobs;

    public JdbcCommunityLessons(NamedParameterJdbcTemplate db,LessonAuthoringService authoring,
                                EntitlementService plans,ObjectMapper mapper,BackgroundJobService jobs) {
        this.db=db;
        this.authoring=authoring;
        this.plans=plans;
        this.mapper=mapper;
        this.jobs=jobs;
    }

    @Override public Limits limits() {
        return mapper.readValue(db.queryForObject("SELECT settings FROM lesson_processing_limits",Map.of(),String.class),Limits.class);
    }

    @Override public void configure(Limits limits) {
        limits.validate();
        db.update("UPDATE lesson_processing_limits SET settings=CAST(:settings AS jsonb)",
            Map.of("settings",mapper.writeValueAsString(limits)));
    }

    private int daily(UUID user,Limits limits) {
        return plans.isPlus(user) ? limits.plus() : limits.free();
    }

    private record Usage(int spent, Instant resetAt) {}

    private Usage usage(UUID user) {
        return db.queryForObject("""
            SELECT count(*), (date_trunc('day',now() AT TIME ZONE 'Asia/Ho_Chi_Minh')
                + interval '1 day') AT TIME ZONE 'Asia/Ho_Chi_Minh' AS reset_at
            FROM lesson_shelf s JOIN lesson_community_state c USING(lesson_id)
            WHERE s.learner_id=:user AND s.charged AND c.state<>'FAILED'
              AND s.created_at >= date_trunc('day',now(),'Asia/Ho_Chi_Minh')
            """, Map.of("user",user), (r,n) -> new Usage(r.getInt(1), r.getTimestamp("reset_at").toInstant()));
    }

    private static final String ENTRY_SELECT = """
        SELECT l.id,
               a.video_id,
               m.title,
               COALESCE(a.source_start_ms, 0) AS source_start_ms,
               COALESCE(a.source_end_ms, 0) AS source_end_ms,
               COALESCE(c.state,'READY') AS state,
               c.current_step,
               c.error_code,
               s.learner_id IS NOT NULL AS saved,
               c.active_job_id,
               aj.operation,
               COALESCE(m.image_url,y.thumbnail_url) AS image_url,
               COALESCE(a.content_profile->>'cefr','UNKNOWN') AS cefr,
               COALESCE(ch.title,y.channel_title) AS channel_title,
               l.source_type,
               CASE WHEN c.lesson_id IS NOT NULL THEN 'CREATED' ELSE 'SAVED' END AS origin,
               (SELECT count(*)::int FROM lesson_sentence ls WHERE ls.lesson_id = l.id) AS sentence_count,
               COALESCE(lp.status, 'NOT_STARTED') AS progress_status,
               (SELECT count(*)::int
                  FROM lesson_activity la
                  JOIN lesson_activity_progress lap
                    ON lap.activity_id = la.id AND lap.learner_id = :user
                 WHERE la.lesson_id = l.id
                   AND la.enabled = TRUE
                   AND la.activity_type <> 'WATCH'
                   AND lap.status = 'COMPLETED') AS completed_activities,
               (SELECT count(*)::int
                  FROM lesson_activity la
                 WHERE la.lesson_id = l.id
                   AND la.enabled = TRUE
                   AND la.activity_type <> 'WATCH') AS total_practice_activities,
               COALESCE(
                   (SELECT jsonb_agg(
                       jsonb_build_object(
                           'id', la.id,
                           'activityType', la.activity_type,
                           'status', COALESCE(lap.status, 'NOT_STARTED'),
                           'completedItems', COALESCE(lap.completed_items, 0),
                           'totalItems', COALESCE(
                               lap.total_items,
                               NULLIF((SELECT count(*)::int FROM lesson_activity_sentence las WHERE las.activity_id = la.id), 0),
                               (SELECT count(*)::int FROM lesson_sentence ls WHERE ls.lesson_id = l.id)
                           )
                       )
                       ORDER BY la.position, la.id
                   )::text
                      FROM lesson_activity la
                      LEFT JOIN lesson_activity_progress lap
                        ON lap.activity_id = la.id AND lap.learner_id = :user
                     WHERE la.lesson_id = l.id AND la.enabled = TRUE),
                   '[]'
               ) AS activity_items_json
        FROM lesson l
        JOIN lesson_metadata m ON m.lesson_id = l.id
        JOIN lesson_availability v ON v.lesson_id = l.id
        LEFT JOIN lesson_authoring a ON a.lesson_id = l.id
        LEFT JOIN lesson_community_state c ON c.lesson_id = l.id
        LEFT JOIN lesson_authoring_job aj ON aj.job_id = c.active_job_id
        LEFT JOIN lesson_youtube_source y ON y.video_id = a.video_id
        LEFT JOIN lesson_youtube_channel ch ON ch.channel_id = y.channel_id
        LEFT JOIN lesson_shelf s ON s.lesson_id = l.id AND s.learner_id = :user AND s.removed_at IS NULL
        LEFT JOIN lesson_progress lp ON lp.lesson_id = l.id AND lp.learner_id = :user
        """;

    private List<ActivityQuickItem> readActivityQuickItems(String json) {
        if (json == null || json.isBlank()) return List.of();
        return mapper.readValue(json, ACTIVITY_QUICK_LIST);
    }

    private Entry mapEntry(java.sql.ResultSet r, int rowNum) throws java.sql.SQLException {
        UUID jobId = r.getObject(10, UUID.class);
        Optional<BackgroundJob> job = jobId == null ? Optional.empty() : jobs.findById(jobId);
        int progress = job.map(BackgroundJob::progressPercent).orElse(0);
        java.time.Instant startedAt = job
            .map(entry -> entry.startedAt() != null ? entry.startedAt() : entry.createdAt())
            .orElse(null);
        return new Entry(
            r.getObject(1, UUID.class),
            r.getString(2),
            r.getString(3),
            r.getLong(4),
            r.getLong(5),
            r.getString(6),
            r.getString(7),
            "NOT_ENGLISH".equals(r.getString(8)) ? "NOT_ENGLISH" : null,
            r.getBoolean(9),
            jobId,
            r.getString(11),
            progress,
            startedAt,
            r.getString(12),
            r.getString(13),
            r.getString(14),
            r.getString(15),
            r.getString(16),
            r.getInt(17),
            new ProgressSummary(r.getString(18), r.getInt(19), r.getInt(20)),
            readActivityQuickItems(r.getString(21))
        );
    }

    @Override public Library library(UUID user,String link) {
        String video=link.isBlank()?"":AuthoringYoutubeSource.videoId(link);
        int daily=daily(user,limits());
        var items=db.query(ENTRY_SELECT + """
            WHERE m.deleted_at IS NULL AND v.channel_visible
              AND ((:video='' AND s.learner_id IS NOT NULL) OR (:video<>'' AND a.video_id=:video))
              AND ((v.available AND c.lesson_id IS NULL)
                   OR (s.learner_id IS NOT NULL AND (v.available OR c.state<>'READY')))
            ORDER BY s.created_at DESC NULLS LAST, COALESCE(a.source_start_ms, 0)
            """,Map.of("user",user,"video",video),this::mapEntry);
        var usage = usage(user);
        return new Library(items, Math.max(0, daily - usage.spent()), daily, usage.resetAt());
    }

    @Override public Organization organization(UUID user) {
        return db.query("""
            SELECT o.revision, s.organization
            FROM lesson_shelf_organization o
            LEFT JOIN lesson_shelf s ON s.learner_id = o.learner_id
                AND s.removed_at IS NULL AND s.organization IS NOT NULL
            WHERE o.learner_id = :user
            ORDER BY s.organization_position
            """, Map.of("user", user), r -> {
                if (!r.next()) return new Organization(0L, List.of());
                long revision = r.getLong("revision");
                var items = new ArrayList<ShelfItem>();
                do {
                    String json = r.getString("organization");
                    if (json != null) items.add(mapper.readValue(json, ShelfItem.class));
                } while (r.next());
                return new Organization(revision, items);
            });
    }

    @Override @Transactional public Organization organize(UUID user, Organization request) {
        request.validate();
        db.update("""
            INSERT INTO lesson_shelf_organization(learner_id) VALUES (:user)
            ON CONFLICT DO NOTHING
            """, Map.of("user", user));
        int changed = db.update("""
            UPDATE lesson_shelf_organization SET revision = revision + 1
            WHERE learner_id = :user AND revision = :revision
            """, Map.of("user", user, "revision", request.revision()));
        if (changed == 0) throw new StateConflictException("Shelf organization changed");

        db.update("""
            UPDATE lesson_shelf SET organization = NULL, organization_position = NULL
            WHERE learner_id = :user AND organization IS NOT NULL
            """, Map.of("user", user));
        int updated = db.update("""
            UPDATE lesson_shelf s SET organization = entry.item, organization_position = entry.pos
            FROM jsonb_array_elements(CAST(:items AS jsonb)) WITH ORDINALITY AS entry(item, pos)
            WHERE s.learner_id = :user AND s.removed_at IS NULL
              AND s.lesson_id = CAST(entry.item ->> 'lessonId' AS uuid)
            """, Map.of("user", user, "items", mapper.writeValueAsString(request.items())));
        if (updated != request.items().size()) throw new ResourceNotFoundException("Lesson not on shelf");
        return new Organization(request.revision() + 1, request.items());
    }

    // Lock the revision before changing shelf membership so stale tabs cannot reapply removed labels.
    private void invalidateOrganization(UUID user) {
        db.update("""
            INSERT INTO lesson_shelf_organization(learner_id, revision) VALUES (:user, 1)
            ON CONFLICT (learner_id) DO UPDATE SET revision = lesson_shelf_organization.revision + 1
            """, Map.of("user", user));
    }

    @Override public Entry status(UUID user,UUID lessonId) {
        var rows=db.query(ENTRY_SELECT + """
            WHERE l.id=:lessonId AND m.deleted_at IS NULL AND v.channel_visible
              AND lesson_owned_or_public(l.id,:user)
            """,Map.of("user",user,"lessonId",lessonId),this::mapEntry);
        if(rows.isEmpty()) throw new ResourceNotFoundException("Lesson not found");
        return rows.getFirst();
    }

    private static QuotaExceededException limit(String type,int maximum) {
        var zone=java.time.ZoneId.of("Asia/Ho_Chi_Minh");
        var reset="DAILY".equals(type) ? java.time.LocalDate.now(zone).plusDays(1).atStartOfDay(zone).toInstant() : null;
        return new QuotaExceededException(FeatureKey.of("lesson.youtube.create"),type,maximum,0,reset);
    }

    private record Match(UUID id,String state,boolean saved) {}

    // Lock only admission, never source inspection or inference. Covers cross-user duplicate requests.
    @Override @Transactional public UUID submit(UUID user,AuthoringSourcePort.SourceInfo source,long start,long end) {
        if(start<0 || end>source.durationMs() || end-start<30_000 || end-start>720_000 || !source.embedAllowed())
            throw new RequestValidationException("Select 30 seconds to 12 minutes within an embeddable video");
        db.queryForObject("SELECT singleton FROM lesson_processing_limits FOR UPDATE",Map.of(),Boolean.class);
        var args=new HashMap<String,Object>();
        args.put("user",user);args.put("video",source.videoId());args.put("start",start);args.put("end",end);
        if(Boolean.TRUE.equals(db.queryForObject("""
            SELECT EXISTS(SELECT FROM lesson_youtube_source s JOIN lesson_youtube_channel ch USING(channel_id)
              WHERE s.video_id=:video AND NOT ch.visible)
            """,args,Boolean.class))) throw new RequestValidationException("Video unavailable");
        var matches=db.query("""
            SELECT a.lesson_id,coalesce(c.state,'READY') state,s.learner_id IS NOT NULL saved
            FROM lesson_authoring a JOIN lesson_availability v USING(lesson_id)
            JOIN lesson_metadata m USING(lesson_id) LEFT JOIN lesson_community_state c USING(lesson_id)
            LEFT JOIN lesson_shelf s ON s.lesson_id=a.lesson_id AND s.learner_id=:user AND s.removed_at IS NULL
            WHERE a.video_id=:video AND a.source_start_ms=:start AND a.source_end_ms=:end
              AND m.deleted_at IS NULL AND v.channel_visible AND (v.available OR c.state IN ('RUNNING','RETRY_WAIT','QUEUED'))
            ORDER BY saved DESC, v.available DESC, c.lesson_id IS NULL DESC LIMIT 1
            """,args,(r,n)->new Match(r.getObject(1,UUID.class),r.getString(2),r.getBoolean(3)));
        var match=matches.isEmpty()?null:matches.getFirst();
        if(match!=null && match.saved()) return match.id();
        var limits=limits();
        boolean newBuild=match==null;
        if(newBuild || !"READY".equals(match.state())) {
            if(Boolean.TRUE.equals(db.queryForObject("""
                SELECT EXISTS(SELECT FROM lesson_shelf s JOIN lesson_community_state c USING(lesson_id)
                  WHERE s.learner_id=:user AND s.removed_at IS NULL AND c.state NOT IN ('READY','FAILED'))
                """,args,Boolean.class))) throw limit("ACTIVE",1);
        }
        UUID id;
        if(newBuild) {
            if(db.queryForObject("SELECT count(*) FROM lesson_community_state WHERE state NOT IN ('READY','FAILED')",args,Integer.class)>=limits.queue())
                throw limit("QUEUE",limits.queue());
            if(db.queryForObject("""
                SELECT count(*) FROM lesson_community_state WHERE video_id=:video AND created_at>now()-interval '1 hour'
                AND abs(source_start_ms-:start)<5000 AND abs(source_end_ms-:end)<5000
                """,args,Integer.class)>=4) throw limit("RANGE",4);
            var parents=db.queryForList("""
                SELECT c.lesson_id FROM lesson_community_state c JOIN lesson_availability v USING(lesson_id)
                WHERE c.video_id=:video AND v.available AND c.state='READY'
                AND c.source_start_ms<=:start AND c.source_end_ms>=:end
                ORDER BY c.source_end_ms-c.source_start_ms LIMIT 1
                """,args,UUID.class);
            id=parents.isEmpty()?null:authoring.tryPersonalClip(parents.getFirst(),start,end);
            newBuild=id==null;
            if(newBuild) {
                int daily=daily(user,limits);
                if(usage(user).spent()>=daily) throw limit("DAILY",daily);
                id=authoring.createPersonal(source,start,end,limits.captions() && source.englishCaptions()!=null
                    && !source.englishCaptions().automatic()).lessonId();
            }
            db.update("INSERT INTO lesson_community(lesson_id) VALUES(:id)",Map.of("id",id));
        } else id=match.id();
        db.update("""
            INSERT INTO lesson_shelf(learner_id,lesson_id,charged,removed_at)
            VALUES(:user,:id,:charge,NULL)
            ON CONFLICT(learner_id,lesson_id) DO UPDATE
            SET removed_at=NULL, charged=(lesson_shelf.charged OR EXCLUDED.charged)
            """,Map.of("user",user,"id",id,"charge",newBuild));
        return id;
    }

    @Override public void report(UUID user,UUID lesson,UUID sentence) {
        int count=db.update("""
            INSERT INTO lesson_sentence_report(sentence_id,learner_id)
            SELECT s.id,:user FROM lesson_sentence s JOIN lesson_availability v USING(lesson_id)
            JOIN lesson l ON l.id=s.lesson_id
            WHERE s.id=:sentence AND s.lesson_id=:lesson AND v.available AND l.source_type='YOUTUBE'
              AND lesson_owned_or_public(s.lesson_id,:user)
            ON CONFLICT(sentence_id,learner_id) DO UPDATE SET learner_id=excluded.learner_id
            """,Map.of("user",user,"lesson",lesson,"sentence",sentence));
        if(count==0) throw new ResourceNotFoundException("Sentence not found");
    }

    @Override @Transactional public void save(UUID user,UUID id) {
        int rows=db.update("""
            INSERT INTO lesson_shelf(learner_id,lesson_id,charged,removed_at)
            SELECT :user,l.id,false,NULL FROM lesson l JOIN lesson_availability v ON v.lesson_id=l.id
            WHERE l.id=:id AND v.available
              AND NOT EXISTS(SELECT FROM lesson_community c WHERE c.lesson_id=l.id)
            ON CONFLICT(learner_id,lesson_id) DO UPDATE SET removed_at=NULL, charged=lesson_shelf.charged
            """,Map.of("user",user,"id",id));
        if(rows==0) throw new ResourceNotFoundException("Lesson not found");
    }

    @Override @Transactional public void unsave(UUID user,UUID id) {
        invalidateOrganization(user);
        db.update("""
            DELETE FROM lesson_shelf
            WHERE lesson_id=:id AND learner_id=:user
              AND NOT EXISTS(SELECT FROM lesson_community c WHERE c.lesson_id=:id)
            """,Map.of("user",user,"id",id));
    }

    @Override @Transactional public void remove(UUID user,UUID id) {
        invalidateOrganization(user);
        db.queryForObject("SELECT singleton FROM lesson_processing_limits FOR UPDATE",Map.of(),Boolean.class);
        var rows=db.query("""
            SELECT c.lesson_id IS NOT NULL AS community, coalesce(c.state, 'READY') AS state
            FROM lesson_shelf s
            LEFT JOIN lesson_community_state c ON c.lesson_id = s.lesson_id
            WHERE s.learner_id = :user AND s.lesson_id = :id AND s.removed_at IS NULL
            """,Map.of("user",user,"id",id),(r,n)->Map.entry(r.getBoolean("community"),r.getString("state")));
        if(rows.isEmpty()) throw new ResourceNotFoundException("Lesson not found");
        var entry=rows.getFirst();
        if(!entry.getKey()) {
            db.update("DELETE FROM lesson_shelf WHERE learner_id=:user AND lesson_id=:id",Map.of("user",user,"id",id));
            return;
        }
        String state=entry.getValue();
        if(!"READY".equals(state) && !"FAILED".equals(state)) {
            throw new StateConflictException("Cancel the active lesson before removing it");
        }
        db.update("""
            UPDATE lesson_shelf SET removed_at=now(), organization=NULL, organization_position=NULL
            WHERE learner_id=:user AND lesson_id=:id AND removed_at IS NULL
            """,Map.of("user",user,"id",id));
    }

    @Override @Transactional public void cancel(UUID user,UUID id) {
        invalidateOrganization(user);
        db.queryForObject("SELECT singleton FROM lesson_processing_limits FOR UPDATE",Map.of(),Boolean.class);
        var lesson=authoring.get(id);
        if(lesson.publishedAt!=null || db.update("""
            DELETE FROM lesson_shelf WHERE lesson_id=:id AND learner_id=:user AND removed_at IS NULL
            AND EXISTS(SELECT FROM lesson_community WHERE lesson_id=:id)
            """,Map.of("id",id,"user",user))==0) throw new ResourceNotFoundException("Request not found");
        if(db.queryForObject("SELECT count(*) FROM lesson_shelf WHERE lesson_id=:id AND removed_at IS NULL",Map.of("id",id),Integer.class)==0)
            authoring.cancelChain(id,lesson.revision);
    }

    private static final Set<String> REVIEW_FILTERS = Set.of("ALL", "NEEDS_REVIEW", "PUBLIC", "REJECTED", "REPORTED");
    private static final Set<String> REVIEW_SORTS = Set.of("PRIORITY", "NEWEST", "OWNERS", "REPORTS");

    @Override public List<Review> reviews(int page, String video, String filter, String sort) {
        String normalizedFilter = filter == null || filter.isBlank() ? "ALL" : filter.trim().toUpperCase(Locale.ROOT);
        String normalizedSort = sort == null || sort.isBlank() ? "PRIORITY" : sort.trim().toUpperCase(Locale.ROOT);
        if (!REVIEW_FILTERS.contains(normalizedFilter)) throw new RequestValidationException("Invalid review filter");
        if (!REVIEW_SORTS.contains(normalizedSort)) throw new RequestValidationException("Invalid review sort");
        String query = video == null ? "" : video.trim();
        String filterClause = switch (normalizedFilter) {
            case "NEEDS_REVIEW" -> "WHERE state IN ('PENDING', 'EDITING')";
            case "PUBLIC" -> "WHERE state IN ('PUBLIC', 'PUBLISHED')";
            case "REJECTED" -> "WHERE state = 'REJECTED'";
            case "REPORTED" -> "WHERE reports IS NOT NULL";
            default -> "";
        };
        String orderClause = switch (normalizedSort) {
            case "NEWEST" -> "ORDER BY submitted_at DESC NULLS LAST, lesson_id";
            case "OWNERS" -> "ORDER BY owners DESC, submitted_at DESC NULLS LAST, lesson_id";
            case "REPORTS" -> """
                ORDER BY (reports IS NOT NULL) DESC,
                         CASE WHEN state IN ('PENDING', 'EDITING') THEN 0 ELSE 1 END,
                         owners DESC,
                         submitted_at DESC NULLS LAST,
                         lesson_id
                """;
            default -> """
                ORDER BY
                  CASE
                    WHEN state = 'PENDING' THEN 0
                    WHEN state = 'EDITING' THEN 1
                    WHEN reports IS NOT NULL AND state IN ('PUBLIC', 'PUBLISHED') THEN 2
                    WHEN state = 'PUBLISHED' THEN 3
                    WHEN state = 'PUBLIC' THEN 4
                    ELSE 5
                  END,
                  (reports IS NOT NULL) DESC,
                  owners DESC,
                  submitted_at DESC NULLS LAST,
                  video_id, source_start_ms, lesson_id
                """;
        };
        var args = new HashMap<String, Object>();
        args.put("offset", page * 100);
        args.put("query", query);
        return db.query("""
            WITH candidates AS (
                SELECT a.lesson_id,
                       c.review_id,
                       a.video_id,
                       m.title,
                       a.source_start_ms,
                       a.source_end_ms,
                       y.duration_ms,
                       (SELECT count(*)::int FROM lesson_shelf sh WHERE sh.lesson_id = a.lesson_id AND sh.removed_at IS NULL) AS owners,
                       CASE WHEN c.lesson_id IS NULL THEN 'PUBLIC'
                            WHEN c.rejected THEN 'REJECTED'
                            WHEN r.status = 'PUBLISHED' THEN 'PUBLISHED'
                            WHEN c.review_id IS NOT NULL THEN 'EDITING'
                            ELSE 'PENDING' END AS state,
                       (SELECT string_agg(DISTINCT (s.position + 1)::text, ', ')
                          FROM lesson_sentence s
                          JOIN lesson_sentence_report report ON report.sentence_id = s.id
                         WHERE s.lesson_id = a.lesson_id) AS reports,
                       COALESCE(a.active_job_id, (
                          SELECT aj.job_id FROM lesson_authoring_job aj
                          WHERE aj.lesson_id = a.lesson_id
                          ORDER BY CASE aj.operation WHEN 'CONTENT' THEN 3 WHEN 'ALIGN' THEN 2 ELSE 1 END DESC, aj.transcript_revision DESC
                          LIMIT 1)) AS latest_job_id,
                       COALESCE(m.image_url, y.thumbnail_url) AS image_url,
                       COALESCE(ch.title, y.channel_title) AS channel_title,
                       COALESCE(NULLIF(a.content_profile->>'cefr', ''), 'UNKNOWN') AS cefr,
                       COALESCE(c.created_at, a.published_at, m.updated_at) AS submitted_at
                FROM lesson_authoring a
                JOIN lesson_metadata m USING(lesson_id)
                JOIN lesson_youtube_source y ON y.video_id = a.video_id
                LEFT JOIN lesson_youtube_channel ch ON ch.channel_id = y.channel_id
                LEFT JOIN lesson_community c ON c.lesson_id = a.lesson_id
                LEFT JOIN lesson r ON r.id = c.review_id
                WHERE a.published_at IS NOT NULL
                  AND m.deleted_at IS NULL
                  AND NOT EXISTS(SELECT FROM lesson_community rev WHERE rev.review_id = a.lesson_id)
                  AND (:query = ''
                       OR a.video_id = :query
                       OR POSITION(lower(:query) IN lower(m.title)) > 0
                       OR POSITION(lower(:query) IN lower(COALESCE(ch.title, y.channel_title, ''))) > 0)
                  AND (a.video_id IN (SELECT video_id FROM lesson_community_state WHERE state = 'READY')
                       OR EXISTS(SELECT FROM lesson_sentence s JOIN lesson_sentence_report report ON report.sentence_id = s.id WHERE s.lesson_id = a.lesson_id))
            )
            SELECT lesson_id, review_id, video_id, title, source_start_ms, source_end_ms, duration_ms,
                   owners, state, reports, latest_job_id, image_url, channel_title, cefr, submitted_at
            FROM candidates
            """ + filterClause + "\n" + orderClause + "\nLIMIT 100 OFFSET :offset", args, (r, n) -> {
                var ts = r.getTimestamp(15);
                return new Review(
                    r.getObject(1, UUID.class),
                    r.getObject(2, UUID.class),
                    r.getString(3),
                    r.getString(4),
                    r.getLong(5),
                    r.getLong(6),
                    r.getLong(7),
                    r.getInt(8),
                    r.getString(9),
                    r.getString(10),
                    r.getObject(11, UUID.class),
                    r.getString(12),
                    r.getString(13),
                    r.getString(14),
                    ts == null ? null : ts.toInstant()
                );
            });
    }

    @Override @Transactional public UUID review(UUID id, boolean reject, boolean publish, UUID actor) {
        var rows = db.query("SELECT review_id FROM lesson_community WHERE lesson_id=:id FOR UPDATE", Map.of("id", id),
            (r, n) -> r.getObject(1, UUID.class));
        if (rows.isEmpty()) throw new ResourceNotFoundException("Submission not found");
        UUID existingReviewId = rows.getFirst();
        if (existingReviewId != null) {
            if (publish && !reject) {
                var draft = authoring.get(existingReviewId);
                if (draft.publishedAt == null) authoring.publish(existingReviewId, draft.revision, actor);
                db.update("UPDATE lesson_community SET rejected=false WHERE lesson_id=:id", Map.of("id", id));
            }
            return existingReviewId;
        }
        var lesson = authoring.get(id);
        if (lesson.publishedAt == null) throw new StateConflictException("Lesson not ready");
        if (reject) {
            db.update("UPDATE lesson_community SET rejected=true WHERE lesson_id=:id", Map.of("id", id));
            return id;
        }
        UUID review = publish
            ? authoring.duplicateForCommunityPublish(id, lesson.revision, actor).id
            : authoring.duplicate(id, lesson.revision).id;
        db.update("UPDATE lesson_community SET review_id=:review,rejected=false WHERE lesson_id=:id",
            Map.of("id", id, "review", review));
        return review;
    }
}
