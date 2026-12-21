package com.lyreo.vocabulary.infrastructure.persistence;

import com.lyreo.vocabulary.application.port.NotebookRepository;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class JdbcNotebookRepository implements NotebookRepository {
    private final JdbcTemplate jdbc;

    public JdbcNotebookRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public List<Revision> read(UUID learner, UUID entry, String search, int page) {
        String sql = entry == null ? """
            SELECT * FROM (
                SELECT DISTINCT ON (entry_id) * FROM learner_notebook_revision
                WHERE learner_id = ? ORDER BY entry_id, revision DESC
            ) latest
            WHERE strpos(lower(concat_ws(' ', title, folder, tags, body)), lower(?)) > 0
            ORDER BY saved_at DESC, entry_id LIMIT 20 OFFSET ?
            """ : """
            SELECT * FROM learner_notebook_revision WHERE learner_id = ? AND entry_id = ?
            ORDER BY revision DESC LIMIT 20 OFFSET ?
            """;
        return jdbc.query(sql, (r, n) -> new Revision(
            r.getObject("entry_id", UUID.class), r.getInt("revision"), r.getTimestamp("saved_at").toInstant(),
            new Draft(Kind.valueOf(r.getString("kind")), r.getString("title"), r.getString("folder"),
                r.getString("tags"), r.getString("source"), r.getString("body"))
        ), learner, entry == null ? search : entry, page * 20);
    }

    @Override
    public boolean append(UUID learner, UUID entry, int expected, Draft draft) {
        // Concurrent writers race for the same next revision. Only one can claim it.
        return jdbc.update("""
            INSERT INTO learner_notebook_revision
                (learner_id, entry_id, revision, kind, title, folder, tags, source, body)
            SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
            WHERE ? = (SELECT coalesce(max(revision), 0) FROM learner_notebook_revision
                       WHERE learner_id = ? AND entry_id = ?)
            ON CONFLICT DO NOTHING
            """, learner, entry, expected + 1, draft.kind().name(), draft.title(), draft.folder(),
            draft.tags(), draft.source(), draft.body(), expected, learner, entry) == 1;
    }
}
