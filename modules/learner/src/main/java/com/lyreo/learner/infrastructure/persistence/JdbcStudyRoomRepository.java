package com.lyreo.learner.infrastructure.persistence;

import com.lyreo.learner.application.port.StudyRoomRepository;
import com.lyreo.learner.domain.StudyRoom;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;


public class JdbcStudyRoomRepository implements StudyRoomRepository {
    private final NamedParameterJdbcTemplate jdbc;
    public JdbcStudyRoomRepository(NamedParameterJdbcTemplate jdbc) { this.jdbc = jdbc; }

    @Override
    public StudyRoom lock(UUID learnerId) {
        jdbc.update("INSERT INTO learner_study_room (learner_id) VALUES (:id) ON CONFLICT DO NOTHING", Map.of("id", learnerId));
        return query(learnerId, true);
    }

    @Override
    public StudyRoom read(UUID learnerId) { return query(learnerId, false); }

    private StudyRoom query(UUID learnerId, boolean lock) {
        var result = jdbc.query("""
            SELECT revision, plant_position, lamp_position, companion_visible, focus_minutes,
                break_minutes, phase, remaining_seconds, ends_at FROM learner_study_room WHERE learner_id = :id
            """ + (lock ? " FOR UPDATE" : ""), Map.of("id", learnerId), (rs, n) -> {
            var end = rs.getObject("ends_at", OffsetDateTime.class);
            return new StudyRoom(rs.getInt("revision"), StudyRoom.Position.valueOf(rs.getString("plant_position")),
                StudyRoom.Position.valueOf(rs.getString("lamp_position")), rs.getBoolean("companion_visible"),
                rs.getInt("focus_minutes"), rs.getInt("break_minutes"), StudyRoom.Phase.valueOf(rs.getString("phase")),
                rs.getInt("remaining_seconds"), end == null ? null : end.toInstant());
        });
        return result.isEmpty() ? new StudyRoom(0, StudyRoom.Position.LEFT, StudyRoom.Position.RIGHT, true, 25, 5,
            StudyRoom.Phase.FOCUS, 1500, null) : result.getFirst();
    }

    @Override
    public void save(UUID learnerId, StudyRoom room) {
        var params = new MapSqlParameterSource().addValue("id", learnerId).addValue("revision", room.revision())
            .addValue("plant", room.plantPosition().name()).addValue("lamp", room.lampPosition().name())
            .addValue("companion", room.companionVisible()).addValue("focus", room.focusMinutes()).addValue("break", room.breakMinutes())
            .addValue("phase", room.phase().name()).addValue("remaining", room.remainingSeconds())
            .addValue("ends", room.endsAt() == null ? null : room.endsAt().atOffset(ZoneOffset.UTC));
        jdbc.update("""
            UPDATE learner_study_room SET revision = :revision, plant_position = :plant, lamp_position = :lamp,
              companion_visible = :companion, focus_minutes = :focus, break_minutes = :break, phase = :phase,
              remaining_seconds = :remaining, ends_at = :ends WHERE learner_id = :id
            """, params);
    }
}
