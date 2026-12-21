package com.lyreo.learner.application.port;

import com.lyreo.learner.domain.DonationSettings;
import java.util.Optional;
import java.util.UUID;

public interface DonationRepository {
    DonationSettings current();
    Optional<DonationSettings> update(UUID editor, DonationSettings settings);
}
