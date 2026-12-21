package com.lyreo.notification.application;

import com.lyreo.contracts.identity.FeedbackClosed;
import com.lyreo.notification.application.port.LearnerNotificationRepository;
import com.lyreo.notification.domain.LearnerNotification;
import java.time.Instant;
import java.util.List;
import org.springframework.modulith.events.ApplicationModuleListener;
import org.springframework.stereotype.Component;

@Component
public class FeedbackNotification {
    private final LearnerNotificationRepository messages;

    public FeedbackNotification(LearnerNotificationRepository messages) {
        this.messages = messages;
    }

    @ApplicationModuleListener
    public void receive(FeedbackClosed event) {
        if (messages.findByIdForUpdate(event.ticketId()).isPresent()) return;
        var now = Instant.now();
        messages.insert(new LearnerNotification(event.ticketId(), "Lyreo đã phản hồi",
            "Mở phiếu góp ý để xem phản hồi.", "SYSTEM", "SELECTED", "PUBLISHED", now, null, "Lyreo",
            now, now, List.of(event.learnerId()), List.of(), false, null, "/feedback/" + event.ticketId()));
    }
}
