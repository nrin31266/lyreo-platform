package com.lyreo.gamification.domain;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record CosmeticState(Theme theme, boolean oceanOwned, Instant oceanRentalExpiresAt,
                            Instant oceanTrialExpiresAt, int trialQuantity, List<TrialUse> trialHistory,
                            Decoration frame, Decoration banner, Decoration sticker, Decoration title,
                            Sound sound, List<Favorite> favorites) {
    public enum Theme { DEFAULT, OCEAN, MATCHA, MIDNIGHT, SAKURA }
    public enum Decoration { NONE, MATCHA, MIDNIGHT, SAKURA, TET, MID_AUTUMN, WINTER }
    public enum Sound { OFF, CHIME, BELL }
    public record TrialUse(Instant usedAt, Instant expiresAt) {}
    public record Appearance(Theme theme, Decoration frame, Decoration banner, Decoration sticker, Decoration title, Sound sound) {}
    public record Favorite(UUID id, String name, Appearance appearance) {}
}
