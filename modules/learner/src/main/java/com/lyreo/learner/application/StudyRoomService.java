package com.lyreo.learner.application;

import com.lyreo.contracts.errors.StateConflictException;
import com.lyreo.learner.application.port.StudyRoomRepository;
import com.lyreo.learner.domain.StudyRoom;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class StudyRoomService {
    private final StudyRoomRepository rooms;
    public StudyRoomService(StudyRoomRepository rooms) { this.rooms = rooms; }

    @Transactional(readOnly = true)
    public StudyRoom read(UUID learnerId) { return effective(rooms.read(learnerId), Instant.now()); }

    @Transactional
    public StudyRoom save(UUID learnerId, StudyRoom.Action action, StudyRoom input) {
        Instant now = Instant.now();
        StudyRoom current = effective(rooms.lock(learnerId), now);
        if (current.revision() != input.revision()) throw new StateConflictException("Study room changed in another session");
        var phase = current.phase();
        int focus = current.focusMinutes(), rest = current.breakMinutes(), remaining = current.remainingSeconds();
        var end = current.endsAt();
        var plant = current.plantPosition(); var lamp = current.lampPosition(); boolean companion = current.companionVisible();
        switch (action) {
            case LAYOUT -> { plant = input.plantPosition(); lamp = input.lampPosition(); companion = input.companionVisible(); }
            case CONFIGURE -> { focus = input.focusMinutes(); rest = input.breakMinutes(); remaining = (phase == StudyRoom.Phase.FOCUS ? focus : rest) * 60; end = null; }
            case START -> { if (end == null && remaining > 0) end = now.plusSeconds(remaining); }
            case PAUSE -> end = null;
            case RESET -> { remaining = (phase == StudyRoom.Phase.FOCUS ? focus : rest) * 60; end = null; }
            case NEXT_PHASE -> { phase = phase == StudyRoom.Phase.FOCUS ? StudyRoom.Phase.BREAK : StudyRoom.Phase.FOCUS; remaining = (phase == StudyRoom.Phase.FOCUS ? focus : rest) * 60; end = null; }
        }
        StudyRoom saved = new StudyRoom(current.revision() + 1, plant, lamp, companion, focus, rest, phase, remaining, end);
        rooms.save(learnerId, saved);
        return saved;
    }

    private static StudyRoom effective(StudyRoom room, Instant now) {
        if (room.endsAt() == null) return room;
        int remaining = (int) Math.max(0, Math.ceil(Duration.between(now, room.endsAt()).toMillis() / 1000.0));
        return new StudyRoom(room.revision(), room.plantPosition(), room.lampPosition(), room.companionVisible(),
            room.focusMinutes(), room.breakMinutes(), room.phase(), remaining, remaining > 0 ? room.endsAt() : null);
    }
}
