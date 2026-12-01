package com.lyreo.platform.storage;

import java.io.InputStream;
import java.net.URI;
import java.time.Duration;

public interface ObjectStoragePort {
    StoredObject put(String objectKey, String contentType, byte[] content);
    InputStream get(String objectKey);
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
