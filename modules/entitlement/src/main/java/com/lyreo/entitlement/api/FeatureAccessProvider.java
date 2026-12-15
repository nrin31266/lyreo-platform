package com.lyreo.entitlement.api;

import java.time.Instant;
import java.util.UUID;
import org.springframework.modulith.NamedInterface;

/** SPI for modules owning feature quotas managed outside static quota policies. */
@NamedInterface(value = "api", propagate = false)
public interface FeatureAccessProvider {
    FeatureKey featureKey();

    FeatureAccess evaluate(UUID userId, boolean plus, Instant now);
}
