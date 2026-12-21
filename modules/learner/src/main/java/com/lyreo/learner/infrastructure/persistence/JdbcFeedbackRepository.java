package com.lyreo.learner.infrastructure.persistence;

import com.lyreo.learner.application.port.FeedbackRepository;
import com.lyreo.learner.domain.Feedback;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

@Repository
public class JdbcFeedbackRepository implements FeedbackRepository {
    private static final String COLUMNS = """
        id, category, message, created_at, reply, closed_at, source_type, source_id,
        source_revision, flag, stars, difficulty, revision, has_attachment
        """;
    private final JdbcTemplate jdbc;
    private static final RowMapper<Feedback> ROW = (rs, index) -> {
        var closed = rs.getTimestamp("closed_at");
        return new Feedback(rs.getObject("id", UUID.class), rs.getString("category"), rs.getString("message"),
            rs.getTimestamp("created_at").toInstant(), rs.getString("reply"), closed == null ? null : closed.toInstant(),
            rs.getString("source_type"), rs.getObject("source_id", UUID.class), rs.getObject("source_revision", Long.class),
            rs.getString("flag"), rs.getObject("stars", Integer.class), rs.getString("difficulty"), rs.getLong("revision"), rs.getBoolean("has_attachment"));
    };

    public JdbcFeedbackRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Optional<Feedback> submit(UUID learner, UUID key, Feedback.Submission input, String fingerprint, byte[] image) {
        return jdbc.query("""
            INSERT INTO learner_feedback AS f (learner_id, request_key, category, message, source_type,
                source_id, source_revision, flag, stars, difficulty, request_fingerprint, attachment_png)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (learner_id, request_key) DO UPDATE SET category = f.category
            WHERE f.request_fingerprint = excluded.request_fingerprint
            RETURNING %s
            """.formatted(COLUMNS), ROW, learner, key, input.category(), input.message(), input.sourceType(), input.sourceId(),
            input.sourceRevision(), input.flag(), input.stars(), input.difficulty(), fingerprint, image).stream().findFirst();
    }

    @Override
    public Optional<byte[]> image(UUID learner, UUID id) {
        return jdbc.query("SELECT attachment_png FROM learner_feedback WHERE id=? AND learner_id=? AND has_attachment",
            (rs, index) -> rs.getBytes(1), id, learner).stream().findFirst();
    }

    @Override
    public Optional<byte[]> adminImage(UUID id) {
        return jdbc.query("SELECT attachment_png FROM learner_feedback WHERE id=? AND has_attachment",
            (rs, index) -> rs.getBytes(1), id).stream().findFirst();
    }

    @Override
    public List<Feedback> history(UUID learner) {
        return jdbc.query("SELECT " + COLUMNS + " FROM learner_feedback WHERE learner_id = ? ORDER BY created_at DESC, id LIMIT 50",
            ROW, learner);
    }

    @Override
    public Optional<Feedback> find(UUID learner, UUID id) {
        return jdbc.query("SELECT " + COLUMNS + " FROM learner_feedback WHERE learner_id = ? AND id = ?", ROW, learner, id)
            .stream().findFirst();
    }

    @Override
    public Optional<Feedback> edit(UUID learner, UUID id, long revision, String message, Integer stars, String difficulty) {
        return jdbc.query("""
            UPDATE learner_feedback SET message = ?, stars = ?, difficulty = ?, revision = revision + 1
            WHERE learner_id = ? AND id = ? AND revision = ? AND closed_at IS NULL RETURNING %s
            """.formatted(COLUMNS), ROW, message, stars, difficulty, learner, id, revision).stream().findFirst();
    }

    @Override
    public List<Feedback> queue(String category) {
        return jdbc.query("""
            SELECT %s FROM learner_feedback WHERE closed_at IS NULL AND category = COALESCE(?, category)
            ORDER BY created_at, id LIMIT 50
            """.formatted(COLUMNS), ROW, category);
    }

    @Override
    public Optional<Closure> close(UUID id, UUID admin, String reply, long revision) {
        return jdbc.query("""
            UPDATE learner_feedback SET closed_at = now(), closed_by = ?, reply = ?, revision = revision + 1
            WHERE id = ? AND revision = ? AND closed_at IS NULL RETURNING %s
            """.formatted(COLUMNS + ", learner_id"), (rs, index) -> new Closure(ROW.mapRow(rs, index), rs.getObject("learner_id", UUID.class)),
            admin, reply, id, revision).stream().findFirst();
    }

    @Override
    public void audit(Feedback ticket, String action, UUID actor) {
        jdbc.update("""
            INSERT INTO learner_feedback_audit(ticket_id, revision, action, actor_id)
            VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING
            """, ticket.id(), ticket.revision(), action, actor);
    }
}
