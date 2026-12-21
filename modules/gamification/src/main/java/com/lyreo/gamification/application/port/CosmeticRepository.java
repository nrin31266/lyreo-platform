package com.lyreo.gamification.application.port;

import com.lyreo.gamification.domain.CosmeticState;
import java.time.Instant;
import java.util.UUID;

public interface CosmeticRepository {
    CosmeticState read(UUID learnerId);
    void lock(UUID learnerId);
    void equip(UUID learnerId, CosmeticState.Theme theme);
    void saveAppearance(UUID learnerId, CosmeticState.Appearance appearance);
    void saveFavorite(UUID learnerId, CosmeticState.Favorite favorite);
    void removeFavorite(UUID learnerId, UUID favoriteId);
    boolean hasTrialReceipt(UUID learnerId, String key);
    boolean consumeTrial(UUID learnerId);
    void activateTrial(UUID learnerId, String key, Instant now, Instant expiry);
}
