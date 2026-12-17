package com.lyreo.lesson.infrastructure.persistence;

import com.lyreo.contracts.jobs.JobProgressChangedEvent;
import com.lyreo.contracts.lesson.PersonalLessonProcessed;
import com.lyreo.lesson.application.authoring.LessonAuthoringService;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

@Component
public class PersonalLessonCompletion {
    private final NamedParameterJdbcTemplate jdbc;
    private final ApplicationEventPublisher events;
    public PersonalLessonCompletion(NamedParameterJdbcTemplate jdbc,ApplicationEventPublisher events) {
        this.jdbc=jdbc;
        this.events=events;
    }

    @EventListener
    public void progress(JobProgressChangedEvent event) {
        if(!LessonAuthoringService.JOB_TYPE.equals(event.jobType())) return;
        boolean success="SUCCEEDED".equals(event.status());
        if(!success && !"FAILED".equals(event.status()) && !"CANCELLED".equals(event.status())) return;
        record Recipient(UUID lessonId, UUID learnerId) {}
        var recipients=jdbc.query("""
            SELECT j.lesson_id, s.learner_id FROM lesson_authoring_job j JOIN lesson_community_state c USING(lesson_id)
            JOIN lesson_shelf s USING(lesson_id)
            WHERE j.job_id=:job AND s.removed_at IS NULL AND ((c.state='READY' AND (j.operation='CONTENT' OR NOT EXISTS(SELECT FROM lesson_authoring_job x WHERE x.lesson_id=j.lesson_id AND x.operation='CONTENT'))) OR c.active_job_id=:job)
            """,Map.of("job",event.jobId()),(r,n)->new Recipient(r.getObject("lesson_id",UUID.class),r.getObject("learner_id",UUID.class)));
        for(var row:recipients) events.publishEvent(new PersonalLessonProcessed(event.jobId(),row.lessonId(),row.learnerId(),success));
    }
}
