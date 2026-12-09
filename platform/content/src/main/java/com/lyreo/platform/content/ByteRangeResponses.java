package com.lyreo.platform.content;

import java.util.Arrays;
import java.util.List;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.InputStreamResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpRange;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

/** Shared Byte-Range streaming response builder with no-store and nosniff security headers. */
public final class ByteRangeResponses {

    private ByteRangeResponses() {}

    public static ResponseEntity<Resource> stream(AssetStore.Asset asset, byte[] bytes, String rangeHeader) {
        return stream(asset.mimeType(), bytes, rangeHeader);
    }

    public static ResponseEntity<Resource> stream(AssetStore.Asset asset, AssetStore store, String rangeHeader) {
        long totalLength = asset.sizeBytes();
        String effectiveMime = (asset.mimeType() == null || asset.mimeType().isBlank())
            ? MediaType.APPLICATION_OCTET_STREAM_VALUE
            : asset.mimeType();
        MediaType mediaType = MediaType.parseMediaType(effectiveMime);
        if (rangeHeader == null || rangeHeader.isBlank()) {
            return ResponseEntity.ok()
                .contentType(mediaType)
                .cacheControl(CacheControl.noStore())
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.ACCEPT_RANGES, "bytes")
                .contentLength(totalLength)
                .body(new InputStreamResource(() -> store.openStream(asset.id())));
        }

        List<HttpRange> ranges;
        try {
            ranges = HttpRange.parseRanges(rangeHeader);
        } catch (IllegalArgumentException ex) {
            return unsatisfiable(totalLength);
        }

        if (ranges.size() != 1 || totalLength == 0) {
            return unsatisfiable(totalLength);
        }

        HttpRange range = ranges.getFirst();
        long start = range.getRangeStart(totalLength);
        long end = range.getRangeEnd(totalLength);
        if (start < 0 || start >= totalLength || start > end) {
            return unsatisfiable(totalLength);
        }

        long inclusiveEnd = Math.min(end, totalLength - 1L);
        long sliceLength = inclusiveEnd - start + 1L;
        return ResponseEntity.status(HttpStatus.PARTIAL_CONTENT)
            .contentType(mediaType)
            .cacheControl(CacheControl.noStore())
            .header("X-Content-Type-Options", "nosniff")
            .header(HttpHeaders.ACCEPT_RANGES, "bytes")
            .header(HttpHeaders.CONTENT_RANGE, "bytes " + start + "-" + inclusiveEnd + "/" + totalLength)
            .contentLength(sliceLength)
            .body(new InputStreamResource(() -> store.openRange(asset.id(), start, inclusiveEnd)));
    }

    public static ResponseEntity<Resource> stream(String rawMimeType, byte[] bytes, String rangeHeader) {
        String effectiveMime = (rawMimeType == null || rawMimeType.isBlank())
            ? MediaType.APPLICATION_OCTET_STREAM_VALUE
            : rawMimeType;
        MediaType mediaType = MediaType.parseMediaType(effectiveMime);
        if (rangeHeader == null || rangeHeader.isBlank()) {
            return ResponseEntity.ok()
                .contentType(mediaType)
                .cacheControl(CacheControl.noStore())
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.ACCEPT_RANGES, "bytes")
                .contentLength(bytes.length)
                .body(new ByteArrayResource(bytes));
        }

        List<HttpRange> ranges;
        try {
            ranges = HttpRange.parseRanges(rangeHeader);
        } catch (IllegalArgumentException ex) {
            return unsatisfiable(bytes.length);
        }

        if (ranges.size() != 1 || bytes.length == 0) {
            return unsatisfiable(bytes.length);
        }

        HttpRange range = ranges.getFirst();
        long start = range.getRangeStart(bytes.length);
        long end = range.getRangeEnd(bytes.length);
        if (start < 0 || start >= bytes.length || start > end) {
            return unsatisfiable(bytes.length);
        }

        int inclusiveEnd = (int) Math.min(end, bytes.length - 1L);
        byte[] slice = Arrays.copyOfRange(bytes, (int) start, inclusiveEnd + 1);
        return ResponseEntity.status(HttpStatus.PARTIAL_CONTENT)
            .contentType(mediaType)
            .cacheControl(CacheControl.noStore())
            .header("X-Content-Type-Options", "nosniff")
            .header(HttpHeaders.ACCEPT_RANGES, "bytes")
            .header(HttpHeaders.CONTENT_RANGE, "bytes " + start + "-" + inclusiveEnd + "/" + bytes.length)
            .contentLength(slice.length)
            .body(new ByteArrayResource(slice));
    }

    private static ResponseEntity<Resource> unsatisfiable(long totalLength) {
        return ResponseEntity.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
            .cacheControl(CacheControl.noStore())
            .header("X-Content-Type-Options", "nosniff")
            .header(HttpHeaders.CONTENT_RANGE, "bytes */" + totalLength)
            .build();
    }
}
