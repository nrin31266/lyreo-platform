package com.lyreo.lexicon.application.port;

import com.lyreo.lexicon.application.AudioAttribution;
import com.lyreo.lexicon.application.RecordingSource;

public interface RecordingProvider {
    record Recording(byte[] bytes, AudioAttribution attribution) {}
    Recording fetch(RecordingSource source, long deadlineNanos);
}
