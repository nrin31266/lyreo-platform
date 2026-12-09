package com.lyreo.vocabulary.infrastructure;

import com.lyreo.vocabulary.application.port.SpacedRepetitionScheduler;
import com.lyreo.vocabulary.domain.VocabularyCard;
import java.time.Duration;
import java.time.Instant;

/**
 * Starter policy only, deliberately behind a port. Replace with a validated FSRS
 * implementation after algorithm/library evaluation; do not spread scheduling
 * math through domain/application code.
 */
public final class StarterFsrsCompatibleScheduler implements SpacedRepetitionScheduler {
    private static final double MAX_STABILITY = 3650.0;

    @Override
    public ScheduleResult schedule(VocabularyCard card, Rating rating, Instant reviewedAt) {
        double rawStability = switch (rating) {
            case AGAIN -> Math.min(0.8, Math.max(0.2, card.stability() * 0.5));
            case HARD -> card.reviewCount() == 0 ? 0.25 : Math.max(0.25, card.stability() * 1.2);
            case GOOD -> card.reviewCount() == 0 ? 1.0 : Math.max(1.0, card.stability() * 2.0);
            case EASY -> card.reviewCount() == 0 ? 3.0 : Math.max(3.0, card.stability() * 3.5);
        };
        double newStability = Math.min(MAX_STABILITY, rawStability);
        double newDifficulty = Math.max(1, Math.min(10,
            card.difficulty() + (rating == Rating.AGAIN ? 0.5 : rating == Rating.EASY ? -0.3 : 0)));
        Instant nextReviewAt = switch (rating) {
            case AGAIN -> reviewedAt.plus(Duration.ofMinutes(1));
            case HARD -> (card.reviewCount() == 0 || card.stability() < 1.0)
                ? reviewedAt.plus(Duration.ofHours(6))
                : reviewedAt.plus(Duration.ofDays(Math.max(1, Math.round(newStability))));
            case GOOD -> card.reviewCount() == 0
                ? reviewedAt.plus(Duration.ofDays(1))
                : reviewedAt.plus(Duration.ofDays(Math.max(1, Math.round(newStability))));
            case EASY -> card.reviewCount() == 0
                ? reviewedAt.plus(Duration.ofDays(3))
                : reviewedAt.plus(Duration.ofDays(Math.max(3, Math.round(newStability))));
        };
        return new ScheduleResult(nextReviewAt, newStability, newDifficulty);
    }
}
