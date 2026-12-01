package com.lyreo.lexicon.application.port;

import com.lyreo.lexicon.application.AudioAttribution;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

public interface PronunciationAudioCache {
    enum State { FETCHING, READY, FAILED }
    record Entry(State state, UUID assetId, String version, AudioAttribution attribution,
        String errorCode, Instant retryAt) {}
    Optional<Entry> find(String key);
    boolean claim(String key, UUID owner, Instant now, Duration lease);
    boolean ready(String key, UUID owner, UUID assetId, String version, AudioAttribution attribution, Instant now);
    void failed(String key, UUID owner, String code, Instant now, Instant retryAt);
    void expireMissingAsset(String key, UUID assetId, Instant now);
}
