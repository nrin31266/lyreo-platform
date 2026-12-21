package com.lyreo.learner.api;

import com.lyreo.identity.application.AppUserProvisioningService;
import com.lyreo.learner.application.StudyRoomService;
import com.lyreo.learner.domain.StudyRoom;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/learner/study-room")
public class StudyRoomController {
    private final StudyRoomService rooms;
    private final AppUserProvisioningService users;
    public StudyRoomController(StudyRoomService rooms, AppUserProvisioningService users) { this.rooms = rooms; this.users = users; }
    @GetMapping public StudyRoom read(@AuthenticationPrincipal Jwt jwt) { return rooms.read(learner(jwt)); }
    @PutMapping public StudyRoom save(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody SaveRequest request) {
        return rooms.save(learner(jwt), request.action(), new StudyRoom(request.revision(), request.plantPosition(), request.lampPosition(),
            request.companionVisible(), request.focusMinutes(), request.breakMinutes(), StudyRoom.Phase.FOCUS, 0, null));
    }
    private UUID learner(Jwt jwt) { return users.provision(jwt.getSubject(), jwt.getClaimAsString("email")).id(); }
    public record SaveRequest(@NotNull StudyRoom.Action action, @Min(0) int revision, @NotNull StudyRoom.Position plantPosition,
        @NotNull StudyRoom.Position lampPosition, boolean companionVisible, @Min(1) @Max(120) int focusMinutes,
        @Min(1) @Max(60) int breakMinutes) {}
}
