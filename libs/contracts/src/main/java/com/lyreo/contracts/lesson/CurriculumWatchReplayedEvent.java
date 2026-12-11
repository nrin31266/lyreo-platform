package com.lyreo.contracts.lesson;

import java.util.List;
import java.util.UUID;

/** Evidence from an explicit Watch replay, scoped to one curriculum item and excluded from rewards. */
public record CurriculumWatchReplayedEvent(
    UUID learnerId,
    UUID lessonId,
    UUID curriculumItemId,
    List<UUID> sentenceIds
) {
    public CurriculumWatchReplayedEvent {
        sentenceIds = List.copyOf(sentenceIds);
    }
}
