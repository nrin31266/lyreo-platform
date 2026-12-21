package com.lyreo.learner.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

import com.lyreo.learner.application.port.StudyRoomRepository;
import com.lyreo.learner.domain.StudyRoom;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class StudyRoomServiceTest {
    private final StudyRoomRepository repository = mock(StudyRoomRepository.class);
    private final StudyRoomService service = new StudyRoomService(repository);
    private final UUID learner = UUID.randomUUID();

    @Test
    void startsAndPersistsClockEnd() {
        var initial = new StudyRoom(0, StudyRoom.Position.LEFT, StudyRoom.Position.RIGHT, true, 25, 5,
            StudyRoom.Phase.FOCUS, 1500, null);
        when(repository.lock(learner)).thenReturn(initial);
        var result = service.save(learner, StudyRoom.Action.START, initial);
        assertThat(result.revision()).isEqualTo(1);
        assertThat(result.endsAt()).isNotNull();
        verify(repository).save(eq(learner), any(StudyRoom.class));
    }

    @Test
    void pausesByClearingClockEnd() {
        var initial = new StudyRoom(3, StudyRoom.Position.LEFT, StudyRoom.Position.RIGHT, true, 25, 5,
            StudyRoom.Phase.FOCUS, 1490, java.time.Instant.now().plusSeconds(1490));
        when(repository.lock(learner)).thenReturn(initial);
        var result = service.save(learner, StudyRoom.Action.PAUSE, initial);
        assertThat(result.revision()).isEqualTo(4);
        assertThat(result.endsAt()).isNull();
    }
}
