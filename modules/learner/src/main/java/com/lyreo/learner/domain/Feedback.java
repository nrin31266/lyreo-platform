package com.lyreo.learner.domain;

import java.time.Instant;
import java.util.UUID;

public record Feedback(UUID id, String category, String message, Instant createdAt, String reply, Instant closedAt,
                       String sourceType, UUID sourceId, Long sourceRevision, String flag,
                       Integer stars, String difficulty, long revision, boolean hasAttachment) {
    public record Submission(String category, String message, String sourceType, UUID sourceId, Long sourceRevision,
                             String flag, Integer stars, String difficulty) {}
}
