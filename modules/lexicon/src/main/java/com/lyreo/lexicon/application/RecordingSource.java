package com.lyreo.lexicon.application;

import com.lyreo.lexicon.domain.LexiconEntry.Pronunciation;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.Normalizer;
import java.util.HexFormat;
import java.util.Optional;

/** Source identity only: parsing this value never performs network or storage I/O. */
public record RecordingSource(URI audioUri, String fileTitle) {
    public static Optional<RecordingSource> from(Pronunciation sound) {
        try {
            URI uri = URI.create(sound.audioUrl());
            if (!"https".equals(uri.getScheme()) || !"upload.wikimedia.org".equals(uri.getRawAuthority())
                || uri.getRawQuery() != null || uri.getRawFragment() != null) return Optional.empty();
            String path = uri.getPath();
            String[] parts = path.split("/", -1);
            String title;
            if (path.matches("/wikipedia/commons/transcoded/[0-9a-f]/[0-9a-f]{2}/[^/]+/[^/]+\\.mp3")) {
                title = parts[6];
                if (!parts[7].equals(title + ".mp3")) return Optional.empty();
            } else if (path.matches("/wikipedia/commons/[0-9a-f]/[0-9a-f]{2}/[^/]+\\.mp3")) {
                title = parts[5];
            } else return Optional.empty();
            if (title.length() > 240 || title.codePoints().anyMatch(c -> Character.isISOControl(c) || "\\/?#".indexOf(c) >= 0)
                || sound.audioFile() == null || !matchesTitle(title, sound.audioFile())) return Optional.empty();
            return Optional.of(new RecordingSource(uri, title));
        } catch (IllegalArgumentException | NullPointerException invalid) {
            return Optional.empty();
        }
    }

    private static String normalized(String value) {
        return Normalizer.normalize(value.replace(' ', '_'), Normalizer.Form.NFC);
    }

    private static boolean matchesTitle(String title, String file) {
        String expected = normalized(file), actual = normalized(title);
        if (actual.equals(expected)) return true;
        if (expected.isEmpty()) return false;
        int firstEnd = expected.offsetByCodePoints(0, 1);
        // Commons File titles capitalize only the first character; the remainder stays case-sensitive.
        return actual.equals(expected.substring(0, firstEnd).toUpperCase(java.util.Locale.ROOT) + expected.substring(firstEnd));
    }

    public String cacheKey(String namespace) { return hash("recording-v1|" + namespace + "|" + audioUri + "|" + fileTitle); }

    public static String hash(String value) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8))); }
        catch (java.security.NoSuchAlgorithmException impossible) { throw new IllegalStateException(impossible); }
    }
}
