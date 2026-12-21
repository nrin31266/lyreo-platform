package com.lyreo.gamification.application;

import com.lyreo.contracts.errors.StateConflictException;
import com.lyreo.gamification.application.port.CosmeticRepository;
import com.lyreo.gamification.domain.CosmeticState;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class CosmeticService {
    private final CosmeticRepository repository;
    private final Clock clock = Clock.systemUTC();

    public CosmeticService(CosmeticRepository repository) {
        this.repository = repository;
    }

    @Transactional(readOnly = true)
    public CosmeticState read(UUID learnerId) {
        return effective(repository.read(learnerId), clock.instant());
    }

    @Transactional
    public CosmeticState equip(UUID learnerId, CosmeticState.Theme theme) {
        repository.lock(learnerId);
        Instant now = clock.instant();
        if (theme == CosmeticState.Theme.OCEAN && !available(repository.read(learnerId), now)) {
            throw new StateConflictException("Ocean theme is not available in your inventory");
        }
        repository.equip(learnerId, theme);
        return effective(repository.read(learnerId), now);
    }

    @Transactional
    public CosmeticState saveAppearance(UUID learnerId, CosmeticState.Appearance appearance) {
        repository.lock(learnerId);
        Instant now = clock.instant();
        if (appearance.theme() == CosmeticState.Theme.OCEAN && !available(repository.read(learnerId), now)) {
            throw new StateConflictException("Ocean theme is not available in your inventory");
        }
        repository.saveAppearance(learnerId, appearance);
        return effective(repository.read(learnerId), now);
    }

    @Transactional
    public CosmeticState saveFavorite(UUID learnerId, UUID favoriteId, String name, CosmeticState.Appearance appearance) {
        repository.lock(learnerId);
        var state = repository.read(learnerId);
        if (state.favorites().size() >= 12 && state.favorites().stream().noneMatch(f -> f.id().equals(favoriteId))) {
            throw new StateConflictException("Save up to 12 favorite combinations");
        }
        if (appearance.theme() == CosmeticState.Theme.OCEAN && !available(state, clock.instant())) {
            throw new StateConflictException("Ocean theme is not available in your inventory");
        }
        repository.saveFavorite(learnerId, new CosmeticState.Favorite(favoriteId, name, appearance));
        return read(learnerId);
    }

    @Transactional
    public CosmeticState removeFavorite(UUID learnerId, UUID favoriteId) {
        repository.lock(learnerId);
        repository.removeFavorite(learnerId, favoriteId);
        return read(learnerId);
    }

    @Transactional
    public CosmeticState useTrial(UUID learnerId, String key) {
        repository.lock(learnerId);
        Instant now = clock.instant();
        CosmeticState state = repository.read(learnerId);
        if (repository.hasTrialReceipt(learnerId, key)) return effective(state, now);
        if (available(state, now)) throw new StateConflictException("Ocean theme is already available");
        if (!repository.consumeTrial(learnerId)) throw new StateConflictException("No trial item is available");
        repository.activateTrial(learnerId, key, now, now.plus(Duration.ofHours(1)));
        return effective(repository.read(learnerId), now);
    }

    private static boolean available(CosmeticState state, Instant now) {
        return state.oceanOwned() || active(state.oceanRentalExpiresAt(), now) || active(state.oceanTrialExpiresAt(), now);
    }

    private static boolean active(Instant expiry, Instant now) {
        return expiry != null && expiry.isAfter(now);
    }

    private static CosmeticState effective(CosmeticState state, Instant now) {
        var theme = state.theme() == CosmeticState.Theme.OCEAN && !available(state, now)
            ? CosmeticState.Theme.DEFAULT : state.theme();
        return new CosmeticState(theme, state.oceanOwned(), state.oceanRentalExpiresAt(), state.oceanTrialExpiresAt(),
            state.trialQuantity(), state.trialHistory(), state.frame(), state.banner(), state.sticker(), state.title(), state.sound(), state.favorites());
    }
}
