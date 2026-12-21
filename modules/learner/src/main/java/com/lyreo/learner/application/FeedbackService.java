package com.lyreo.learner.application;

import com.lyreo.contracts.errors.IdempotencyConflictException;
import com.lyreo.contracts.errors.ResourceNotFoundException;
import com.lyreo.contracts.errors.StateConflictException;
import com.lyreo.contracts.identity.FeedbackClosed;
import com.lyreo.learner.application.port.FeedbackRepository;
import com.lyreo.learner.domain.Feedback;
import java.util.List;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class FeedbackService {
    private final FeedbackRepository repository;
    private final ApplicationEventPublisher events;

    public FeedbackService(FeedbackRepository repository, ApplicationEventPublisher events) {
        this.repository = repository;
        this.events = events;
    }

    @Transactional
    public Feedback submit(UUID learner, UUID key, Feedback.Submission input, byte[] image) {
        String fingerprint = fingerprint(input, image);
        var ticket = repository.submit(learner, key, input, fingerprint, image)
            .orElseThrow(() -> new IdempotencyConflictException("Feedback request already used"));
        if (ticket.revision() == 0) repository.audit(ticket, "SUBMITTED", learner);
        return ticket;
    }

    private static String fingerprint(Feedback.Submission input, byte[] image) {
        try {
            var digest = java.security.MessageDigest.getInstance("SHA-256");
            if (image != null) digest.update(digest.digest(image));
            String payload = String.join("|", input.category(), input.sourceType(), String.valueOf(input.sourceId()),
                String.valueOf(input.sourceRevision()), String.valueOf(input.flag()), String.valueOf(input.stars()),
                String.valueOf(input.difficulty()), input.message());
            return java.util.HexFormat.of().formatHex(digest.digest(payload.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException unavailable) {
            throw new IllegalStateException(unavailable);
        }
    }

    public byte[] image(UUID learner, UUID id) {
        return repository.image(learner, id).orElseThrow(() -> new ResourceNotFoundException("Image not found"));
    }

    public byte[] adminImage(UUID id) {
        return repository.adminImage(id).orElseThrow(() -> new ResourceNotFoundException("Image not found"));
    }

    public List<Feedback> history(UUID learner) {
        return repository.history(learner);
    }

    public Feedback find(UUID learner, UUID id) {
        return repository.find(learner, id).orElseThrow(() -> new ResourceNotFoundException("Feedback not found"));
    }

    @Transactional
    public Feedback edit(UUID learner, UUID id, long revision, String message, Integer stars, String difficulty) {
        var current = find(learner, id);
        if ((stars == null) != (current.stars() == null)) throw new StateConflictException("Category cannot change");
        var updated = repository.edit(learner, id, revision, message.strip(), stars, difficulty)
            .orElseThrow(() -> new StateConflictException("Feedback has changed"));
        repository.audit(updated, "EDITED", learner);
        return updated;
    }

    public List<Feedback> queue(String category) {
        return repository.queue(category);
    }

    @Transactional
    public Feedback close(UUID id, UUID admin, String reply, long revision) {
        var closure = repository.close(id, admin, reply.strip(), revision)
            .orElseThrow(() -> new StateConflictException("Feedback has changed"));
        repository.audit(closure.ticket(), "CLOSED", admin);
        events.publishEvent(new FeedbackClosed(id, closure.learner()));
        return closure.ticket();
    }
}
