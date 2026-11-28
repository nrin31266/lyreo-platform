package com.lyreo.entitlement.api;

import java.util.UUID;
import org.springframework.modulith.NamedInterface;

/** SPI for modules owning capacity-limited resources to report current usage per user. */
@NamedInterface(value = "api", propagate = false)
public interface CapacityUsageProvider {
    FeatureKey featureKey();

    int currentUsage(UUID userId);
}
