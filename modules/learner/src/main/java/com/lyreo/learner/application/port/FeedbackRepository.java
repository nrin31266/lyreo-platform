package com.lyreo.learner.application.port;

import com.lyreo.learner.domain.Feedback;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface FeedbackRepository {
    Optional<Feedback> submit(UUID learner, UUID key, Feedback.Submission input, String fingerprint, byte[] image);
    Optional<byte[]> image(UUID learner, UUID id);
    Optional<byte[]> adminImage(UUID id);
    List<Feedback> history(UUID learner);
    Optional<Feedback> find(UUID learner, UUID id);
    Optional<Feedback> edit(UUID learner, UUID id, long revision, String message, Integer stars, String difficulty);
    List<Feedback> queue(String category);
    record Closure(Feedback ticket, UUID learner) {}
    Optional<Closure> close(UUID id, UUID admin, String reply, long revision);
    void audit(Feedback ticket, String action, UUID actor);
}
