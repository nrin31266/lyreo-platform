package com.lyreo.gamification.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

import com.lyreo.contracts.errors.StateConflictException;
import com.lyreo.gamification.application.port.CosmeticRepository;
import com.lyreo.gamification.domain.CosmeticState;
import com.lyreo.gamification.domain.CosmeticState.Appearance;
import com.lyreo.gamification.domain.CosmeticState.Decoration;
import com.lyreo.gamification.domain.CosmeticState.Sound;
import com.lyreo.gamification.domain.CosmeticState.Theme;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class CosmeticServiceTest {
    private final CosmeticRepository repository = mock(CosmeticRepository.class);
    private final CosmeticService service = new CosmeticService(repository);
    private final UUID learner = UUID.randomUUID();

    private CosmeticState state(Theme theme) {
        return new CosmeticState(theme, false, Instant.EPOCH, Instant.EPOCH, 1, List.of(),
            Decoration.NONE, Decoration.NONE, Decoration.NONE, Decoration.NONE, Sound.OFF, List.of());
    }

    @Test
    void allowsFreeThemeButFallsBackFromExpiredOcean() {
        when(repository.read(learner)).thenReturn(state(Theme.MATCHA));
        assertThat(service.read(learner).theme()).isEqualTo(Theme.MATCHA);
        when(repository.read(learner)).thenReturn(state(Theme.OCEAN));
        assertThat(service.read(learner).theme()).isEqualTo(Theme.DEFAULT);
        assertThatThrownBy(() -> service.equip(learner, Theme.OCEAN)).isInstanceOf(StateConflictException.class);
    }

    @Test
    void persistsFreeFavoriteCombinationAndRejectsUnownedOcean() {
        when(repository.read(learner)).thenReturn(state(Theme.DEFAULT));
        UUID id = UUID.randomUUID();
        var appearance = new Appearance(Theme.SAKURA, Decoration.TET, Decoration.TET, Decoration.TET, Decoration.TET, Sound.CHIME);
        service.saveFavorite(learner, id, "Spring", appearance);
        verify(repository).saveFavorite(learner, new CosmeticState.Favorite(id, "Spring", appearance));
        var ocean = new Appearance(Theme.OCEAN, Decoration.NONE, Decoration.NONE, Decoration.NONE, Decoration.NONE, Sound.OFF);
        assertThatThrownBy(() -> service.saveAppearance(learner, ocean)).isInstanceOf(StateConflictException.class);
    }

    @Test
    void trialRetryDoesNotConsumeAgain() {
        when(repository.read(learner)).thenReturn(state(Theme.DEFAULT));
        when(repository.hasTrialReceipt(learner, "retry")).thenReturn(true);
        service.useTrial(learner, "retry");
        verify(repository, never()).consumeTrial(any());
    }
}
