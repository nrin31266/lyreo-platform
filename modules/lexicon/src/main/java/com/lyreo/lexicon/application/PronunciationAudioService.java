package com.lyreo.lexicon.application;

import com.lyreo.contracts.errors.ResourceNotFoundException;
import com.lyreo.lexicon.application.port.PronunciationAssets;
import com.lyreo.lexicon.application.port.PronunciationAudioCache;
import com.lyreo.lexicon.application.port.RecordingProvider;
import com.lyreo.lexicon.domain.LexiconEntry.Pronunciation;
import java.time.Clock;
import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.Semaphore;

public final class PronunciationAudioService {
    public record Playback(UUID assetId, String audioVersion, AudioAttribution attribution) {}
    private final LexiconSearchService search;
    private final PronunciationAudioCache cache;
    private final RecordingProvider provider;
    private final PronunciationAssets assets;
    private final String namespace;
    private final Clock clock;
    private final Semaphore preparations = new Semaphore(2);

    public PronunciationAudioService(LexiconSearchService search, PronunciationAudioCache cache, RecordingProvider provider,
        PronunciationAssets assets, String namespace, Clock clock) {
        this.search=search; this.cache=cache; this.provider=provider; this.assets=assets; this.namespace=namespace; this.clock=clock;
    }

    public Playback prepare(UUID entryId, UUID pronunciationId) {
        long deadline = System.nanoTime()+Duration.ofSeconds(60).toNanos();
        // Never serve a cached object without checking current publication and exact recording ownership.
        Pronunciation sound = search.findById(entryId).orElseThrow(() -> new ResourceNotFoundException("Published entry not found"))
            .pronunciations().stream().filter(p -> p.id().equals(pronunciationId)).findFirst()
            .orElseThrow(() -> new ResourceNotFoundException("Published recording not found"));
        if (sound.assetId() != null) return new Playback(sound.assetId(), sound.assetId().toString(), null);
        RecordingSource source = RecordingSource.from(sound).orElseThrow(() -> failure("AUDIO_SOURCE_BLOCKED", 404, 0));
        if (namespace == null || namespace.length()>128 || !namespace.matches("[a-z0-9][a-z0-9_-]*(/[a-z0-9][a-z0-9_-]*)+"))
            throw failure("AUDIO_CACHE_NOT_CONFIGURED",503,60);
        String key = source.cacheKey(namespace);
        var existing = cache.find(key);
        if (existing.isPresent()) {
            var entry = existing.get();
            if (entry.state() == PronunciationAudioCache.State.READY) {
                try {
                    if (assets.available(entry.assetId())) return new Playback(entry.assetId(),entry.version(),entry.attribution());
                } catch(RuntimeException unavailable) {throw failure("AUDIO_STORAGE_UNAVAILABLE",503,30);}
                cache.expireMissingAsset(key,entry.assetId(),clock.instant());
            } else if (entry.state() == PronunciationAudioCache.State.FAILED && entry.retryAt().isAfter(clock.instant())) {
                int retry = (int)Math.clamp(Duration.between(clock.instant(),entry.retryAt()).toSeconds()+1,1,3600);
                throw failure(entry.errorCode(), "AUDIO_SOURCE_NOT_FOUND".equals(entry.errorCode()) ? 404 : 503,retry);
            }
        }
        if (!preparations.tryAcquire()) throw failure("AUDIO_PREPARATION_BUSY",503,2);
        UUID owner = UUID.randomUUID();
        boolean claimed = false;
        try {
            claimed = cache.claim(key,owner,clock.instant(),Duration.ofSeconds(90));
            if (!claimed) throw failure("AUDIO_PREPARATION_BUSY",503,2);
            var recording = provider.fetch(source,deadline);
            if (recording.attribution() == null) throw failure("AUDIO_ATTRIBUTION_UNAVAILABLE",503,300);
            long remaining = deadline-System.nanoTime();
            if (remaining <= 0) throw failure("AUDIO_SOURCE_TIMEOUT",503,30);
            UUID asset = assets.store(namespace,recording.bytes(),Duration.ofNanos(remaining));
            if (System.nanoTime() > deadline) throw failure("AUDIO_SOURCE_TIMEOUT",503,30);
            String version = key + ":" + asset;
            // Keep the public version opaque and bound to both source and stored bytes.
            version = RecordingSource.hash(version);
            if (!cache.ready(key,owner,asset,version,recording.attribution(),clock.instant())) throw failure("AUDIO_PREPARATION_BUSY",503,2);
            return new Playback(asset,version,recording.attribution());
        } catch (PronunciationAudioException failure) {
            if (claimed) cache.failed(key,owner,failure.code(),clock.instant(),clock.instant().plusSeconds(Math.max(2,failure.retryAfterSeconds())));
            throw failure;
        } catch (RuntimeException unavailable) {
            if (claimed) cache.failed(key,owner,"AUDIO_STORAGE_UNAVAILABLE",clock.instant(),clock.instant().plusSeconds(30));
            throw failure("AUDIO_STORAGE_UNAVAILABLE",503,30);
        } finally { preparations.release(); }
    }

    public byte[] bytes(UUID id) {
        try {return assets.bytes(id);}
        catch(RuntimeException unavailable) {throw failure("AUDIO_STORAGE_UNAVAILABLE",503,30);}
    }

    private static PronunciationAudioException failure(String code, int status, int retry) { return new PronunciationAudioException(code,status,retry); }
}
