package com.lyreo.vocabulary.application.port;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface NotebookRepository {
    enum Kind { NOTE, READING, JOURNAL, EMAIL, TRANSLATION, RETELL }
    record Draft(Kind kind, String title, String folder, String tags, String source, String body) {}
    record Revision(UUID id, int version, Instant savedAt, Draft draft) {}

    List<Revision> read(UUID learner, UUID entry, String search, int page);
    boolean append(UUID learner, UUID entry, int expected, Draft draft);
}
