package com.lyreo.vocabulary;

import static org.assertj.core.api.Assertions.assertThat;

import com.lyreo.vocabulary.application.port.SpacedRepetitionScheduler;
import com.lyreo.vocabulary.domain.VocabularyCard;
import com.lyreo.vocabulary.infrastructure.StarterFsrsCompatibleScheduler;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class StarterSchedulerTest {

    private final StarterFsrsCompatibleScheduler scheduler = new StarterFsrsCompatibleScheduler();

    @Test
    void easyShouldScheduleLaterAndReduceDifficulty() {
        Instant reviewedAt = Instant.parse("2026-09-06T00:00:00Z");
        VocabularyCard card = new VocabularyCard(
            UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
            "LESSON", UUID.randomUUID(), reviewedAt, 2.0, 5.0, 0, 3
        );

        var result = scheduler.schedule(card, SpacedRepetitionScheduler.Rating.EASY, reviewedAt);

        assertThat(result.nextReviewAt()).isAfter(reviewedAt.plusSeconds(24 * 60 * 60));
        assertThat(result.stability()).isGreaterThan(card.stability());
        assertThat(result.difficulty()).isLessThan(card.difficulty());
    }

    @Test
    void againShouldNeverProduceInvalidDifficultyOrPastReview() {
        Instant reviewedAt = Instant.parse("2026-09-06T00:00:00Z");
        VocabularyCard card = new VocabularyCard(
            UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
            "LEXICON", UUID.randomUUID(), reviewedAt, 0.2, 10.0, 4, 12
        );

        var result = scheduler.schedule(card, SpacedRepetitionScheduler.Rating.AGAIN, reviewedAt);

        assertThat(result.nextReviewAt()).isAfter(reviewedAt);
        assertThat(result.stability()).isGreaterThanOrEqualTo(0.2);
        assertThat(result.difficulty()).isBetween(1.0, 10.0);
    }

    @Test
    void initialCardUsesStarterIntervalsOneMinuteSixHoursOneDayThreeDays() {
        Instant reviewedAt = Instant.parse("2026-09-06T00:00:00Z");
        VocabularyCard newCard = new VocabularyCard(
            UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
            "VOCABULARY_ENTRY", UUID.randomUUID(), reviewedAt, 1.0, 5.0, 0, 0
        );

        assertThat(Duration.between(reviewedAt, scheduler.schedule(newCard, SpacedRepetitionScheduler.Rating.AGAIN, reviewedAt).nextReviewAt()).toMinutes())
            .isEqualTo(1L);
        assertThat(Duration.between(reviewedAt, scheduler.schedule(newCard, SpacedRepetitionScheduler.Rating.HARD, reviewedAt).nextReviewAt()).toHours())
            .isEqualTo(6L);
        assertThat(Duration.between(reviewedAt, scheduler.schedule(newCard, SpacedRepetitionScheduler.Rating.GOOD, reviewedAt).nextReviewAt()).toDays())
            .isEqualTo(1L);
        assertThat(Duration.between(reviewedAt, scheduler.schedule(newCard, SpacedRepetitionScheduler.Rating.EASY, reviewedAt).nextReviewAt()).toDays())
            .isEqualTo(3L);

        assertThat(scheduler.schedule(newCard, SpacedRepetitionScheduler.Rating.HARD, reviewedAt).stability())
            .isLessThan(scheduler.schedule(newCard, SpacedRepetitionScheduler.Rating.GOOD, reviewedAt).stability());
    }

    @Test
    void capsEasyStabilityToPreventNumericOverflowAndDropsMasteredCardOnAgain() {
        Instant reviewedAt = Instant.parse("2026-09-06T00:00:00Z");
        VocabularyCard card = new VocabularyCard(
            UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
            "VOCABULARY_ENTRY", UUID.randomUUID(), reviewedAt, 180.0, 2.0, 0, 1
        );

        for (int i = 0; i < 20; i++) {
            var easy = scheduler.schedule(card, SpacedRepetitionScheduler.Rating.EASY, reviewedAt);
            assertThat(easy.stability()).isLessThanOrEqualTo(3650.0);
            card = new VocabularyCard(
                card.id(), card.learnerId(), card.headwordId(), card.sourceContextType(), card.sourceContextId(),
                easy.nextReviewAt(), easy.stability(), easy.difficulty(), card.lapseCount(), card.reviewCount() + 1
            );
        }

        var lapsed = scheduler.schedule(card, SpacedRepetitionScheduler.Rating.AGAIN, reviewedAt);
        assertThat(lapsed.stability()).isLessThan(5.0);
        assertThat(com.lyreo.vocabulary.domain.VocabularyStudyModels.classifySrsState(
            card.reviewCount() + 1, lapsed.nextReviewAt(), lapsed.stability(), reviewedAt
        )).isEqualTo("LEARNING");
    }
}
