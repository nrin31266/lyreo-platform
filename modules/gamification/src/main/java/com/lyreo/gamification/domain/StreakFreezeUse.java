package com.lyreo.gamification.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** Immutable audit fact for one consumed streak-freeze item. */
public record StreakFreezeUse(
    UUID id,
    UUID learnerId,
    LocalDate protectedDate,
    UUID idempotencyKey,
    int remainingQuantity,
    Instant usedAt
) {}
