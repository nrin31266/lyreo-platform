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

    private int spent(UUID user) {
        return db.queryForObject("""
            SELECT count(*) FROM lesson_shelf s JOIN lesson_community_state c USING(lesson_id)
            WHERE s.learner_id=:user AND s.charged AND c.state<>'FAILED'
              AND s.created_at >= date_trunc('day',now(),'Asia/Ho_Chi_Minh')
            """,Map.of("user",user),Integer.class);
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
        LEFT JOIN lesson_shelf s ON s.lesson_id = l.id AND s.learner_id = :user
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
        return new Library(items,Math.max(0,daily-spent(user)),daily);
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
            LEFT JOIN lesson_shelf s ON s.lesson_id=a.lesson_id AND s.learner_id=:user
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
                  WHERE s.learner_id=:user AND c.state NOT IN ('READY','FAILED'))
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
                if(spent(user)>=daily) throw limit("DAILY",daily);
                id=authoring.createPersonal(source,start,end,limits.captions() && source.englishCaptions()!=null
                    && !source.englishCaptions().automatic()).lessonId();
            }
            db.update("INSERT INTO lesson_community(lesson_id) VALUES(:id)",Map.of("id",id));
        } else id=match.id();
        db.update("INSERT INTO lesson_shelf(learner_id,lesson_id,charged) VALUES(:user,:id,:charge) ON CONFLICT DO NOTHING",
            Map.of("user",user,"id",id,"charge",newBuild));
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
            INSERT INTO lesson_shelf(learner_id,lesson_id,charged)
            SELECT :user,l.id,false FROM lesson l JOIN lesson_availability v ON v.lesson_id=l.id
            WHERE l.id=:id AND v.available
              AND NOT EXISTS(SELECT FROM lesson_community c WHERE c.lesson_id=l.id)
            ON CONFLICT(learner_id,lesson_id) DO UPDATE SET charged=false
            """,Map.of("user",user,"id",id));
        if(rows==0) throw new ResourceNotFoundException("Lesson not found");
    }

    @Override @Transactional public void unsave(UUID user,UUID id) {
        db.update("""
            DELETE FROM lesson_shelf
            WHERE lesson_id=:id AND learner_id=:user
              AND NOT EXISTS(SELECT FROM lesson_community c WHERE c.lesson_id=:id)
            """,Map.of("user",user,"id",id));
    }

    @Override @Transactional public void cancel(UUID user,UUID id) {
        db.queryForObject("SELECT singleton FROM lesson_processing_limits FOR UPDATE",Map.of(),Boolean.class);
        var lesson=authoring.get(id);
        if(lesson.publishedAt!=null || db.update("""
            DELETE FROM lesson_shelf WHERE lesson_id=:id AND learner_id=:user
            AND EXISTS(SELECT FROM lesson_community WHERE lesson_id=:id)
            """,Map.of("id",id,"user",user))==0) throw new ResourceNotFoundException("Request not found");
        if(db.queryForObject("SELECT count(*) FROM lesson_shelf WHERE lesson_id=:id",Map.of("id",id),Integer.class)==0)
            authoring.cancelChain(id,lesson.revision);
    }

    @Override public List<Review> reviews(int page,String video) {
        return db.query("""
            SELECT a.lesson_id,c.review_id,a.video_id,m.title,a.source_start_ms,a.source_end_ms,y.duration_ms,
              (SELECT count(*) FROM lesson_shelf sh WHERE sh.lesson_id=a.lesson_id),
              CASE WHEN c.lesson_id IS NULL THEN 'PUBLIC' WHEN c.rejected THEN 'REJECTED'
                WHEN r.status='PUBLISHED' THEN 'PUBLISHED' WHEN c.review_id IS NOT NULL THEN 'EDITING' ELSE 'PENDING' END,
              (SELECT string_agg(DISTINCT (s.position+1)::text, ', ') FROM lesson_sentence s
                 JOIN lesson_sentence_report report ON report.sentence_id=s.id WHERE s.lesson_id=a.lesson_id),
              COALESCE(a.active_job_id, (
                 SELECT aj.job_id FROM lesson_authoring_job aj
                 WHERE aj.lesson_id=a.lesson_id
                 ORDER BY CASE aj.operation WHEN 'CONTENT' THEN 3 WHEN 'ALIGN' THEN 2 ELSE 1 END DESC, aj.transcript_revision DESC
                 LIMIT 1))
            FROM lesson_authoring a JOIN lesson_metadata m USING(lesson_id)
            JOIN lesson_youtube_source y ON y.video_id=a.video_id
            LEFT JOIN lesson_community c ON c.lesson_id=a.lesson_id LEFT JOIN lesson r ON r.id=c.review_id
            WHERE a.published_at IS NOT NULL AND m.deleted_at IS NULL AND (:video='' OR a.video_id=:video)
              AND (a.video_id IN (SELECT video_id FROM lesson_community_state WHERE state='READY')
                OR EXISTS(SELECT FROM lesson_sentence s JOIN lesson_sentence_report report ON report.sentence_id=s.id WHERE s.lesson_id=a.lesson_id))
            ORDER BY a.video_id,a.source_start_ms,a.lesson_id LIMIT 100 OFFSET :offset
            """,Map.of("offset",page*100,"video",video),(r,n)->new Review(r.getObject(1,UUID.class),r.getObject(2,UUID.class),
            r.getString(3),r.getString(4),r.getLong(5),r.getLong(6),r.getLong(7),r.getInt(8),r.getString(9),r.getString(10),r.getObject(11,UUID.class)));
    }

    @Override @Transactional public UUID review(UUID id,boolean reject) {
        var rows=db.query("SELECT review_id FROM lesson_community WHERE lesson_id=:id FOR UPDATE",Map.of("id",id),
            (r,n)->r.getObject(1,UUID.class));
        if(rows.isEmpty()) throw new ResourceNotFoundException("Submission not found");
        if(rows.getFirst()!=null) return rows.getFirst();
        var lesson=authoring.get(id);
        if(lesson.publishedAt==null) throw new StateConflictException("Lesson not ready");
        if(reject) {
            db.update("UPDATE lesson_community SET rejected=true WHERE lesson_id=:id",Map.of("id",id));
            return id;
        }
        UUID review=authoring.duplicate(id,lesson.revision).id;
        db.update("UPDATE lesson_community SET review_id=:review,rejected=false WHERE lesson_id=:id",Map.of("id",id,"review",review));
        return review;
    }
}
