package com.lyreo.learner.application;

import com.lyreo.contracts.errors.StateConflictException;
import com.lyreo.learner.application.port.DonationRepository;
import com.lyreo.learner.domain.DonationSettings;
import java.util.UUID;
import org.springframework.stereotype.Service;

@Service
public class DonationService {
    private final DonationRepository repository;

    public DonationService(DonationRepository repository) {
        this.repository = repository;
    }

    public DonationSettings settings() {
        return repository.current();
    }

    public record Publication(boolean enabled, String purpose, String url) {}

    public Publication publication() {
        var settings = settings();
        return settings.enabled() && DonationSettings.validDestination(settings.url())
            ? new Publication(true, settings.purpose(), settings.url())
            : new Publication(false, "", "");
    }

    public DonationSettings save(UUID editor, DonationSettings settings) {
        return repository.update(editor, settings)
            .orElseThrow(() -> new StateConflictException("Donation settings have changed"));
    }
}
