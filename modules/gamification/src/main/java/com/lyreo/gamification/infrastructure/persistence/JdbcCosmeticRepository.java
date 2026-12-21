package com.lyreo.gamification.infrastructure.persistence;

import com.lyreo.gamification.application.port.CosmeticRepository;
import com.lyreo.gamification.domain.CosmeticState;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;


public class JdbcCosmeticRepository implements CosmeticRepository {
    private final NamedParameterJdbcTemplate jdbc;

    public JdbcCosmeticRepository(NamedParameterJdbcTemplate jdbc) { this.jdbc = jdbc; }

    @Override
    public CosmeticState read(UUID learnerId) {
        var params = Map.of("id", learnerId);
        var history = jdbc.query("""
            SELECT used_at, expires_at FROM cosmetic_trial_use WHERE learner_id = :id
            ORDER BY used_at DESC LIMIT 100
            """, params, (rs, n) -> new CosmeticState.TrialUse(instant(rs, "used_at"), instant(rs, "expires_at")));
        var favorites = jdbc.query("""
            SELECT id, name, theme, frame, banner, sticker, title, sound FROM learner_cosmetic_favorite
            WHERE learner_id = :id ORDER BY name, id
            """, params, (rs, n) -> new CosmeticState.Favorite(rs.getObject("id", UUID.class), rs.getString("name"), appearance(rs)));
        return jdbc.queryForObject("""
            SELECT coalesce(c.theme, 'DEFAULT') AS theme, c.trial_expires_at,
                coalesce(c.frame, 'NONE') AS frame, coalesce(c.banner, 'NONE') AS banner,
                coalesce(c.sticker, 'NONE') AS sticker, coalesce(c.title, 'NONE') AS title, coalesce(c.sound, 'OFF') AS sound,
                EXISTS (SELECT 1 FROM learner_inventory i JOIN shop_item s ON s.id = i.item_id
                    WHERE i.learner_id = :id AND s.sku = 'theme-ocean') AS permanent,
                (SELECT max(i.expires_at) FROM learner_inventory i JOIN shop_item s ON s.id = i.item_id
                    WHERE i.learner_id = :id AND s.sku = 'theme-ocean-day') AS rental,
                coalesce((SELECT i.quantity FROM learner_inventory i JOIN shop_item s ON s.id = i.item_id
                    WHERE i.learner_id = :id AND s.sku = 'focus-boost'), 0) AS quantity
            FROM app_user u LEFT JOIN learner_cosmetic c ON c.learner_id = u.id WHERE u.id = :id
            """, params, (rs, n) -> new CosmeticState(CosmeticState.Theme.valueOf(rs.getString("theme")),
                rs.getBoolean("permanent"), instant(rs, "rental"), instant(rs, "trial_expires_at"),
                rs.getInt("quantity"), history, decoration(rs, "frame"), decoration(rs, "banner"), decoration(rs, "sticker"),
                decoration(rs, "title"), CosmeticState.Sound.valueOf(rs.getString("sound")), favorites));
    }

    @Override
    public void lock(UUID learnerId) {
        var params = Map.of("id", learnerId);
        jdbc.update("INSERT INTO learner_cosmetic (learner_id) VALUES (:id) ON CONFLICT DO NOTHING", params);
        jdbc.queryForObject("SELECT learner_id FROM learner_cosmetic WHERE learner_id = :id FOR UPDATE", params, UUID.class);
    }

    @Override
    public void equip(UUID learnerId, CosmeticState.Theme theme) {
        jdbc.update("UPDATE learner_cosmetic SET theme = :theme WHERE learner_id = :id",
            Map.of("id", learnerId, "theme", theme.name()));
    }

    @Override
    public void saveAppearance(UUID learnerId, CosmeticState.Appearance appearance) {
        jdbc.update("""
            UPDATE learner_cosmetic SET theme=:theme, frame=:frame, banner=:banner, sticker=:sticker, title=:title, sound=:sound
            WHERE learner_id=:learner
            """, appearanceParams(learnerId, appearance));
    }

    @Override
    public void saveFavorite(UUID learnerId, CosmeticState.Favorite favorite) {
        var params = new java.util.HashMap<>(appearanceParams(learnerId, favorite.appearance()));
        params.put("id", favorite.id());
        params.put("name", favorite.name());
        jdbc.update("""
            INSERT INTO learner_cosmetic_favorite (learner_id,id,name,theme,frame,banner,sticker,title,sound)
            VALUES (:learner,:id,:name,:theme,:frame,:banner,:sticker,:title,:sound)
            ON CONFLICT (learner_id,id) DO UPDATE SET name=excluded.name, theme=excluded.theme, frame=excluded.frame,
                banner=excluded.banner, sticker=excluded.sticker, title=excluded.title, sound=excluded.sound
            """, params);
    }

    @Override
    public void removeFavorite(UUID learnerId, UUID favoriteId) {
        jdbc.update("DELETE FROM learner_cosmetic_favorite WHERE learner_id=:learner AND id=:id", Map.of("learner", learnerId, "id", favoriteId));
    }

    private static Map<String, Object> appearanceParams(UUID learnerId, CosmeticState.Appearance appearance) {
        return Map.of("learner", learnerId, "theme", appearance.theme().name(), "frame", appearance.frame().name(),
            "banner", appearance.banner().name(), "sticker", appearance.sticker().name(), "title", appearance.title().name(), "sound", appearance.sound().name());
    }

    private static CosmeticState.Appearance appearance(ResultSet rs) throws SQLException {
        return new CosmeticState.Appearance(CosmeticState.Theme.valueOf(rs.getString("theme")), decoration(rs, "frame"),
            decoration(rs, "banner"), decoration(rs, "sticker"), decoration(rs, "title"), CosmeticState.Sound.valueOf(rs.getString("sound")));
    }

    private static CosmeticState.Decoration decoration(ResultSet rs, String column) throws SQLException {
        return CosmeticState.Decoration.valueOf(rs.getString(column));
    }

    @Override
    public boolean hasTrialReceipt(UUID learnerId, String key) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
            SELECT EXISTS (SELECT 1 FROM cosmetic_trial_use WHERE learner_id = :id AND idempotency_key = :key)
            """, Map.of("id", learnerId, "key", key), Boolean.class));
    }

    @Override
    public boolean consumeTrial(UUID learnerId) {
        var params = Map.of("id", learnerId);
        var quantities = jdbc.queryForList("""
            SELECT i.quantity FROM learner_inventory i JOIN shop_item s ON s.id = i.item_id
            WHERE i.learner_id = :id AND s.sku = 'focus-boost' FOR UPDATE OF i
            """, params, Integer.class);
        if (quantities.isEmpty()) return false;
        if (quantities.getFirst() == 1) {
            jdbc.update("""
                DELETE FROM learner_inventory WHERE learner_id = :id AND item_id = (SELECT id FROM shop_item WHERE sku = 'focus-boost')
                """, params);
        } else {
            jdbc.update("""
                UPDATE learner_inventory SET quantity = quantity - 1 WHERE learner_id = :id
                    AND item_id = (SELECT id FROM shop_item WHERE sku = 'focus-boost')
                """, params);
        }
        return true;
    }

    @Override
    public void activateTrial(UUID learnerId, String key, Instant now, Instant expiry) {
        var params = Map.of("id", learnerId, "key", key, "used", now.atOffset(ZoneOffset.UTC), "expiry", expiry.atOffset(ZoneOffset.UTC));
        jdbc.update("""
            INSERT INTO cosmetic_trial_use (learner_id, idempotency_key, used_at, expires_at)
                VALUES (:id, :key, :used, :expiry)
            """, params);
        jdbc.update("UPDATE learner_cosmetic SET trial_expires_at = :expiry, theme = 'OCEAN' WHERE learner_id = :id", params);
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        var value = rs.getObject(column, OffsetDateTime.class);
        return value == null ? null : value.toInstant();
    }
}
