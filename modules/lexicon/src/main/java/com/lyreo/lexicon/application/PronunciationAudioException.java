package com.lyreo.lexicon.application;

/** Contains only public, bounded error information; upstream bodies/URLs are never included. */
public final class PronunciationAudioException extends RuntimeException {
    private final String code;
    private final int status;
    private final int retryAfterSeconds;

    public PronunciationAudioException(String code, int status, int retryAfterSeconds) {
        super("The selected recording is unavailable. Please try again later.");
        this.code = code; this.status = status; this.retryAfterSeconds = Math.clamp(retryAfterSeconds, 0, 3600);
    }
    public String code() { return code; }
    public int status() { return status; }
    public int retryAfterSeconds() { return retryAfterSeconds; }
}
