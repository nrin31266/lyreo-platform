package com.lyreo.learner.application.port;

import com.lyreo.learner.domain.StudyRoom;
import java.util.UUID;

public interface StudyRoomRepository {
    StudyRoom lock(UUID learnerId);
    StudyRoom read(UUID learnerId);
    void save(UUID learnerId, StudyRoom room);
}
