package com.lyreo.lexicon.infrastructure.audio;

import com.lyreo.lexicon.application.port.PronunciationAssets;
import com.lyreo.platform.content.AssetStore;
import java.time.Duration;
import java.util.UUID;

public final class AssetStorePronunciationAssets implements PronunciationAssets {
    private final AssetStore assets;
    public AssetStorePronunciationAssets(AssetStore assets) { this.assets=assets; }
    @Override public boolean available(UUID id) { return assets.recordingAvailable(id); }
    @Override public byte[] bytes(UUID id) { return assets.recordingBytes(id); }
    @Override public UUID store(String namespace,byte[] bytes,Duration budget) {
        try { return assets.cacheRecording(namespace,bytes,budget).id(); }
        catch(com.lyreo.contracts.errors.RequestValidationException invalid) {
            throw new com.lyreo.lexicon.application.PronunciationAudioException("AUDIO_SOURCE_INVALID",503,300);
        }
    }
}
