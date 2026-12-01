package com.lyreo.lexicon.application.port;

import java.time.Duration;
import java.util.UUID;

public interface PronunciationAssets {
    boolean available(UUID id);
    UUID store(String namespace, byte[] bytes, Duration budget);
    byte[] bytes(UUID id);
}
