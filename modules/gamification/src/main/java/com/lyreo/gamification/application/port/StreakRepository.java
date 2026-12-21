package com.lyreo.gamification.application.port;

import com.lyreo.gamification.domain.LearnerStreak;
import com.lyreo.gamification.domain.StreakFreezeUse;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface StreakRepository {
    void lockLearner(UUID learnerId);

    boolean recordStudyDate(UUID learnerId, LocalDate studyDate, UUID firstFactId);

    List<LocalDate> listStudyDates(UUID learnerId);

    LearnerStreak upsertStreak(UUID learnerId, int currentStreak, int longestStreak, LocalDate lastStudyDate);

    LearnerStreak findStreak(UUID learnerId);

    List<LocalDate> listProtectedDates(UUID learnerId);

    Optional<StreakFreezeUse> findFreezeUse(UUID learnerId, UUID idempotencyKey);

    StreakFreezeUse consumeFreeze(UUID learnerId, LocalDate protectedDate, UUID idempotencyKey);

    List<StreakFreezeUse> listFreezeUses(UUID learnerId);
}
