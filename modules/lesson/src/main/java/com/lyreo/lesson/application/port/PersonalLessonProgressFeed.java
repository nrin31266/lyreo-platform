package com.lyreo.lesson.application.port;

import com.lyreo.contracts.jobs.JobProgressChangedEvent;
import java.util.function.Consumer;

public interface PersonalLessonProgressFeed {
    AutoCloseable subscribe(Consumer<JobProgressChangedEvent> consumer);
}
