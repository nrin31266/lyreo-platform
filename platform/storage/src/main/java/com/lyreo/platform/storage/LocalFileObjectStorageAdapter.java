package com.lyreo.platform.storage;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.time.Duration;
import java.util.HexFormat;
import java.util.Objects;
import java.security.MessageDigest;

/**
 * Zero-dependency development adapter. It is deliberately not a production CDN.
 * Local Core + local FastAPI can share the absolute file URI on the same machine.
 */
public final class LocalFileObjectStorageAdapter implements ObjectStoragePort {
    private final Path root;

    public LocalFileObjectStorageAdapter(Path root) {
        this.root = root.toAbsolutePath().normalize();
        try {
            Files.createDirectories(this.root);
        } catch (IOException failure) {
            throw new IllegalStateException("Unable to create local storage root " + this.root, failure);
        }
    }

    @Override
    public StoredObject put(String objectKey, String contentType, byte[] content) {
        Path target = resolve(objectKey);
        try {
            Files.createDirectories(target.getParent());
            Path temporary = target.resolveSibling(target.getFileName() + ".tmp");
            Files.write(temporary, content);
            Files.move(temporary, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            return new StoredObject(objectKey, content.length, sha256(content));
        } catch (IOException failure) {
            throw new IllegalStateException("Unable to write local object " + objectKey, failure);
        }
    }

    @Override
    public InputStream get(String objectKey) {
        try {
            return Files.newInputStream(resolve(objectKey));
        } catch (IOException failure) {
            throw new IllegalStateException("Unable to read local object " + objectKey, failure);
        }
    }

    @Override
    public InputStream openRange(String objectKey, long startInclusive, long endInclusive) {
        if (startInclusive < 0 || endInclusive < startInclusive) {
            throw new IllegalArgumentException("Invalid byte range");
        }
        Path path = resolve(objectKey);
        try {
            FileChannel channel = FileChannel.open(path, StandardOpenOption.READ);
            try {
                channel.position(startInclusive);
                long maxBytes = endInclusive - startInclusive + 1;
                return new InputStream() {
                    private long remaining = maxBytes;

                    @Override
                    public int read() throws IOException {
                        if (remaining <= 0) return -1;
                        byte[] single = new byte[1];
                        int count = read(single, 0, 1);
                        return count < 0 ? -1 : (single[0] & 0xFF);
                    }

                    @Override
                    public int read(byte[] b, int off, int len) throws IOException {
                        Objects.checkFromIndexSize(off, len, b.length);
                        if (len == 0) return 0;
                        if (remaining <= 0) return -1;
                        int toRead = (int) Math.min(len, remaining);
                        int count = channel.read(ByteBuffer.wrap(b, off, toRead));
                        if (count > 0) remaining -= count;
                        return count;
                    }

                    @Override
                    public void close() throws IOException {
                        channel.close();
                    }
                };
            } catch (IOException | RuntimeException failure) {
                channel.close();
                throw failure;
            }
        } catch (IOException failure) {
            throw new IllegalStateException("Unable to read local object range " + objectKey, failure);
        }
    }

    @Override
    public StoredObject putIfAbsent(String key, String mime, byte[] bytes, Duration timeout) {
        Path target=resolve(key), temporary=null;
        try {
            Files.createDirectories(target.getParent());
            temporary=Files.createTempFile(target.getParent(),".recording-",".part");
            Files.write(temporary,bytes);
            // A hard link publishes a complete file atomically and cannot replace an existing name.
            try { Files.createLink(target,temporary); }
            catch (java.nio.file.FileAlreadyExistsException alreadyStored) { /* Verified by the caller. */ }
            return new StoredObject(key,bytes.length,sha256(bytes));
        } catch (IOException failure) { throw new IllegalStateException("Unable to cache media",failure); }
        finally { if(temporary!=null) try {Files.deleteIfExists(temporary);} catch(IOException ignored) {} }
    }

    @Override
    public boolean exists(String objectKey) { return Files.isRegularFile(resolve(objectKey)); }

    @Override
    public void delete(String objectKey) {
        try {
            Files.deleteIfExists(resolve(objectKey));
        } catch (IOException failure) {
            throw new IllegalStateException("Unable to delete local object " + objectKey, failure);
        }
    }

    @Override
    public URI createDownloadUrl(String objectKey, Duration ttl) {
        return resolve(objectKey).toUri();
    }

    private Path resolve(String objectKey) {
        if (objectKey == null || objectKey.isBlank()) {
            throw new IllegalArgumentException("objectKey is required");
        }
        Path resolved = root.resolve(objectKey).normalize();
        if (!resolved.startsWith(root)) {
            throw new IllegalArgumentException("Object key escapes configured storage root");
        }
        return resolved;
    }

    private static String sha256(byte[] value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value));
        } catch (Exception impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
