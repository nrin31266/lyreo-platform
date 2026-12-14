package com.lyreo.notification.application;

import com.lyreo.contracts.lesson.PersonalLessonProcessed;
import com.lyreo.notification.application.port.LearnerNotificationRepository;
import com.lyreo.notification.domain.LearnerNotification;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.modulith.events.ApplicationModuleListener;
import org.springframework.stereotype.Component;

@Component
public class PersonalLessonNotification {
    private final LearnerNotificationRepository messages;
    public PersonalLessonNotification(LearnerNotificationRepository messages) {this.messages=messages;}

    @ApplicationModuleListener
    public void receive(PersonalLessonProcessed event) {
        var id=UUID.nameUUIDFromBytes(("personal-lesson:"+event.jobId()+":"+event.learnerId()).getBytes(StandardCharsets.UTF_8));
        if(messages.findByIdForUpdate(id).isPresent()) return;
        var now=Instant.now();
        String route=event.lessonId()==null?null:event.ready()
            ?"/lessons/"+event.lessonId()+"?mode=WATCH"
            :"/lessons/personal/"+event.lessonId();
        messages.insert(new LearnerNotification(id,
            event.ready()?"Bài học đã sẵn sàng":"Chưa tạo được bài học",
            event.ready()?"Chạm để mở bài học ở chế độ Xem & nghe.":"Mở Bài của tôi để kiểm tra và thử lại.",
            "SYSTEM","SELECTED","PUBLISHED",now,null,"Lyreo",now,now,List.of(event.learnerId()),List.of(),
            false,null,route));
    }
}
