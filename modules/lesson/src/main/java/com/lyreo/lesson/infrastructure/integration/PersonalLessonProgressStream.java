package com.lyreo.lesson.infrastructure.integration;

import com.lyreo.contracts.jobs.JobProgressChangedEvent;
import com.lyreo.lesson.application.authoring.LessonAuthoringService;
import com.lyreo.lesson.application.port.PersonalLessonProgressFeed;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Consumer;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/** Module-local in-memory fanout for learner-scoped personal lesson progress streams. */
@Component
public class PersonalLessonProgressStream implements PersonalLessonProgressFeed {
    private final CopyOnWriteArrayList<Consumer<JobProgressChangedEvent>> subscribers =
        new CopyOnWriteArrayList<>();

    @Override
    public AutoCloseable subscribe(Consumer<JobProgressChangedEvent> consumer) {
        subscribers.add(consumer);
        return () -> subscribers.remove(consumer);
    }

    @EventListener
    public void onProgress(JobProgressChangedEvent event) {
        if (!LessonAuthoringService.JOB_TYPE.equals(event.jobType())) {
            return;
        }
        for (var subscriber : subscribers) {
            try {
                subscriber.accept(event);
            } catch (RuntimeException ignored) {
                // Transport callback handles closing its own emitter subscription.
            }
        }
    }
}
