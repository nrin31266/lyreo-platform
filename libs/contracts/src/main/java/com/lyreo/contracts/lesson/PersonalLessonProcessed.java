package com.lyreo.contracts.lesson;

import java.util.UUID;

public record PersonalLessonProcessed(UUID jobId, UUID lessonId, UUID learnerId, boolean ready) {}
