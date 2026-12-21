package com.lyreo.gamification.application;

import com.lyreo.gamification.application.port.StreakRepository;
import com.lyreo.gamification.domain.LearnerStreak;
import com.lyreo.gamification.domain.StreakFreezeUse;
import com.lyreo.contracts.errors.IdempotencyConflictException;
import com.lyreo.contracts.errors.StateConflictException;
import com.lyreo.platform.config.application.ConsumerReceiptStore;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Objects;
import java.util.ArrayList;
import java.util.Optional;
import java.util.UUID;
import org.springframework.transaction.annotation.Transactional;

/**
 * Maintains UTC daily study dates and consecutive streak counters, including
 * out-of-order/late events and skipped-day resets.
 */
public class StreakService {
    private static final String CONSUMER_NAME = "gamification.streak";

    private final StreakRepository streaks;
    private final ConsumerReceiptStore receipts;

    public StreakService(StreakRepository streaks) {
        this(streaks, null);
    }

    public StreakService(StreakRepository streaks, ConsumerReceiptStore receipts) {
        this.streaks = Objects.requireNonNull(streaks, "streaks");
        this.receipts = receipts;
    }

    @Transactional
    public LearnerStreak recordActivity(UUID factId, UUID learnerId, Instant occurredAt) {
        if (learnerId == null) {
            return null;
        }
        if (factId != null && receipts != null && !receipts.tryRecord(CONSUMER_NAME, factId)) {
            return streaks.findStreak(learnerId);
        }

        Instant timestamp = occurredAt == null ? Instant.now() : occurredAt;
        LocalDate studyDate = timestamp.atZone(ZoneOffset.UTC).toLocalDate();

        streaks.lockLearner(learnerId);
        streaks.recordStudyDate(learnerId, studyDate, factId != null ? factId : UUID.randomUUID());

        List<LocalDate> dates = effectiveDates(learnerId);
        if (dates.isEmpty()) {
            return LearnerStreak.empty(learnerId);
        }

        int longest = 0;
        int run = 0;
        LocalDate prev = null;
        for (LocalDate date : dates) {
            if (prev != null && prev.plusDays(1).equals(date)) {
                run++;
            } else {
                run = 1;
            }
            if (run > longest) {
                longest = run;
            }
            prev = date;
        }

        LocalDate lastDate = dates.getLast();
        int current = run;
        return streaks.upsertStreak(learnerId, current, longest, lastDate);
    }

    /**
     * Protects one missed UTC day by consuming one inventory item. The day must
     * be between two real or already protected study days, so a freeze cannot
     * manufacture a streak or be used for a future day.
     */
    @Transactional
    public StreakFreezeUse useFreeze(UUID learnerId, LocalDate protectedDate, UUID idempotencyKey) {
        if (learnerId == null || protectedDate == null || idempotencyKey == null) {
            throw new IllegalArgumentException("learnerId, protectedDate and idempotencyKey are required");
        }
        streaks.lockLearner(learnerId);
        Optional<StreakFreezeUse> previous = streaks.findFreezeUse(learnerId, idempotencyKey);
        if (previous.isPresent()) {
            if (!protectedDate.equals(previous.get().protectedDate())) {
                throw new IdempotencyConflictException("Freeze details changed", idempotencyKey.toString());
            }
            return previous.get();
        }
        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        if (!protectedDate.isBefore(today)) {
            throw new StateConflictException("A streak freeze can only protect a past UTC day");
        }
        List<LocalDate> realDates = streaks.listStudyDates(learnerId);
        List<LocalDate> effectiveDates = effectiveDates(realDates, streaks.listProtectedDates(learnerId));
        if (effectiveDates.contains(protectedDate)) {
            throw new StateConflictException("That UTC day is already protected or studied");
        }
        if (!effectiveDates.contains(protectedDate.minusDays(1))
            || !effectiveDates.contains(protectedDate.plusDays(1))) {
            throw new StateConflictException("A freeze must bridge two consecutive study days");
        }
        return streaks.consumeFreeze(learnerId, protectedDate, idempotencyKey);
    }

    public List<StreakFreezeUse> freezeHistory(UUID learnerId) {
        return streaks.listFreezeUses(learnerId);
    }

    private List<LocalDate> effectiveDates(UUID learnerId) {
        return effectiveDates(streaks.listStudyDates(learnerId), streaks.listProtectedDates(learnerId));
    }

    private static List<LocalDate> effectiveDates(List<LocalDate> studyDates, List<LocalDate> protectedDates) {
        List<LocalDate> dates = new ArrayList<>();
        if (studyDates != null) dates.addAll(studyDates);
        if (protectedDates != null) dates.addAll(protectedDates);
        return dates.stream().distinct().sorted().toList();
    }
}
