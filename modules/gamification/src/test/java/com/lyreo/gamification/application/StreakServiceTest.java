package com.lyreo.gamification.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.lyreo.contracts.errors.StateConflictException;
import com.lyreo.gamification.application.port.StreakRepository;
import com.lyreo.gamification.domain.StreakFreezeUse;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class StreakServiceTest {
    private static final UUID LEARNER = UUID.randomUUID();
    private static final UUID KEY = UUID.randomUUID();
    private final StreakRepository repository = mock(StreakRepository.class);
    private final StreakService service = new StreakService(repository);

    @Test
    void consumesOneFreezeOnlyForAnUnstudiedBridgingUtcDay() {
        LocalDate target = LocalDate.now(ZoneOffset.UTC).minusDays(1);
        when(repository.findFreezeUse(LEARNER, KEY)).thenReturn(Optional.empty());
        when(repository.listStudyDates(LEARNER)).thenReturn(List.of(target.minusDays(1), target.plusDays(1)));
        when(repository.listProtectedDates(LEARNER)).thenReturn(List.of());
        StreakFreezeUse expected = new StreakFreezeUse(
            UUID.randomUUID(), LEARNER, target, KEY, 0, Instant.now()
        );
        when(repository.consumeFreeze(LEARNER, target, KEY)).thenReturn(expected);

        assertThat(service.useFreeze(LEARNER, target, KEY)).isEqualTo(expected);
        verify(repository).consumeFreeze(LEARNER, target, KEY);
    }

    @Test
    void rejectsAFreezeThatWouldCreateAStreak() {
        LocalDate target = LocalDate.now(ZoneOffset.UTC).minusDays(1);
        when(repository.findFreezeUse(LEARNER, KEY)).thenReturn(Optional.empty());
        when(repository.listStudyDates(LEARNER)).thenReturn(List.of(target.minusDays(2), target.plusDays(1)));
        when(repository.listProtectedDates(LEARNER)).thenReturn(List.of());

        assertThatThrownBy(() -> service.useFreeze(LEARNER, target, KEY))
            .isInstanceOf(StateConflictException.class)
            .hasMessageContaining("bridge");
    }

    @Test
    void sameIdempotencyKeyReturnsOriginalUseWithoutConsumingAgain() {
        LocalDate target = LocalDate.now(ZoneOffset.UTC).minusDays(1);
        StreakFreezeUse expected = new StreakFreezeUse(
            UUID.randomUUID(), LEARNER, target, KEY, 2, Instant.now()
        );
        when(repository.findFreezeUse(LEARNER, KEY)).thenReturn(Optional.of(expected));

        assertThat(service.useFreeze(LEARNER, target, KEY)).isEqualTo(expected);
    }
}
