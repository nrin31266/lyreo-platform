package com.lyreo.platform.storage;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.time.Duration;

public interface ObjectStoragePort {
    StoredObject put(String objectKey, String contentType, byte[] content);
    InputStream get(String objectKey);
    default InputStream openStream(String objectKey) { return get(objectKey); }
    default InputStream openRange(String objectKey, long startInclusive, long endInclusive) {
        if (startInclusive < 0 || endInclusive < startInclusive) {
            throw new IllegalArgumentException("Invalid byte range");
        }
        InputStream stream = openStream(objectKey);
        try {
            long toSkip = startInclusive;
            while (toSkip > 0) {
                long skipped = stream.skip(toSkip);
                if (skipped <= 0) {
                    if (stream.read() < 0) break;
                    skipped = 1;
                }
                toSkip -= skipped;
            }
            long remaining = endInclusive - startInclusive + 1;
            return new BoundedRangeInputStream(stream, remaining);
        } catch (IOException | RuntimeException failure) {
            try {
                stream.close();
            } catch (IOException suppressed) {
                failure.addSuppressed(suppressed);
            }
            if (failure instanceof RuntimeException runtime) throw runtime;
            throw new IllegalStateException("Unable to read object range " + objectKey, failure);
        }
    }
    boolean exists(String objectKey);
    void delete(String objectKey);
    URI createDownloadUrl(String objectKey, Duration ttl);

    /** Scoped cache operations. Existing upload callers retain their original behavior. */
    default StoredObject putIfAbsent(String key, String mime, byte[] bytes, Duration timeout) {
        throw new UnsupportedOperationException("Conditional object creation is not supported");
    }
    default InputStream get(String key, Duration timeout) { return get(key); }
    default boolean exists(String key, Duration timeout) { return exists(key); }

    record StoredObject(String objectKey, long size, String eTag) {}
}
