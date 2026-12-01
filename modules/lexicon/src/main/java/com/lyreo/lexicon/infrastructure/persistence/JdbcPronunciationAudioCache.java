package com.lyreo.lexicon.infrastructure.persistence;

import com.lyreo.lexicon.application.AudioAttribution;
import com.lyreo.lexicon.application.port.PronunciationAudioCache;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import tools.jackson.databind.ObjectMapper;

/** Every operation is a short atomic SQL statement. No transaction spans network/process I/O. */
public final class JdbcPronunciationAudioCache implements PronunciationAudioCache {
    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper json;
    public JdbcPronunciationAudioCache(NamedParameterJdbcTemplate jdbc, ObjectMapper json) { this.jdbc = jdbc; this.json = json; }

    @Override public Optional<Entry> find(String key) {
        return jdbc.query("SELECT * FROM lexicon_pronunciation_audio_cache WHERE cache_key=:key", Map.of("key", key), (r,n) -> {
            Timestamp retry = r.getTimestamp("retry_at");
            return new Entry(State.valueOf(r.getString("state")), r.getObject("asset_id", UUID.class), r.getString("audio_version"),
                r.getString("attribution") == null ? null : json.readValue(r.getString("attribution"), AudioAttribution.class),
                r.getString("error_code"), retry == null ? null : retry.toInstant());
        }).stream().findFirst();
    }

    @Override public boolean claim(String key, UUID owner, Instant now, Duration lease) {
        return jdbc.update("""
            INSERT INTO lexicon_pronunciation_audio_cache(cache_key,state,owner_token,lease_until,updated_at)
            VALUES(:key,'FETCHING',:owner,:lease,:now)
            ON CONFLICT(cache_key) DO UPDATE SET state='FETCHING', owner_token=:owner, lease_until=:lease,
                asset_id=NULL, audio_version=NULL, attribution=NULL, error_code=NULL, retry_at=NULL, updated_at=:now
            WHERE (lexicon_pronunciation_audio_cache.state='FETCHING' AND lexicon_pronunciation_audio_cache.lease_until <= :now)
               OR (lexicon_pronunciation_audio_cache.state='FAILED' AND lexicon_pronunciation_audio_cache.retry_at <= :now)
            """, Map.of("key",key,"owner",owner,"lease",Timestamp.from(now.plus(lease)),"now",Timestamp.from(now))) == 1;
    }

    @Override public boolean ready(String key, UUID owner, UUID assetId, String version, AudioAttribution attribution, Instant now) {
        return jdbc.update("""
            UPDATE lexicon_pronunciation_audio_cache SET state='READY',asset_id=:asset,audio_version=:version,
                attribution=CAST(:attribution AS jsonb), owner_token=NULL,lease_until=NULL,updated_at=:now
            WHERE cache_key=:key AND state='FETCHING' AND owner_token=:owner AND lease_until > :now
            """, Map.of("key",key,"owner",owner,"asset",assetId,"version",version,"attribution",json.writeValueAsString(attribution),"now",Timestamp.from(now))) == 1;
    }

    @Override public void failed(String key, UUID owner, String code, Instant now, Instant retryAt) {
        jdbc.update("""
            UPDATE lexicon_pronunciation_audio_cache SET state='FAILED',asset_id=NULL,audio_version=NULL,attribution=NULL,
                error_code=:code,retry_at=:retry,owner_token=NULL,lease_until=NULL,updated_at=:now
            WHERE cache_key=:key AND state='FETCHING' AND owner_token=:owner AND lease_until > :now
            """, Map.of("key",key,"owner",owner,"code",code,"retry",Timestamp.from(retryAt),"now",Timestamp.from(now)));
    }

    @Override public void expireMissingAsset(String key, UUID assetId, Instant now) {
        jdbc.update("""
            UPDATE lexicon_pronunciation_audio_cache SET state='FAILED',asset_id=NULL,audio_version=NULL,attribution=NULL,
                error_code='AUDIO_ASSET_MISSING',retry_at=:now,updated_at=:now
            WHERE cache_key=:key AND state='READY' AND asset_id=:asset
            """, Map.of("key",key,"asset",assetId,"now",Timestamp.from(now)));
    }
}
