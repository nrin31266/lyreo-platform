package com.lyreo.entitlement.application.internal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.lyreo.entitlement.api.CapacityUsageProvider;
import com.lyreo.entitlement.api.FeatureAccess;
import com.lyreo.entitlement.api.FeatureEntitlementRequiredException;
import com.lyreo.entitlement.api.FeatureKey;
import com.lyreo.entitlement.application.port.EntitlementAuditRepository;
import com.lyreo.entitlement.application.port.FeatureRepository;
import com.lyreo.entitlement.application.port.LearnerPlanRepository;
import com.lyreo.entitlement.application.port.QuotaPolicyRepository;
import com.lyreo.entitlement.application.port.UsageQuotaRepository;
import com.lyreo.entitlement.domain.QuotaPolicy;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class DefaultEntitlementServiceTest {
    private static final UUID USER_ID = UUID.fromString("a6f6db04-8fd4-4e92-9329-57f4860ee7a4");
    private static final FeatureKey FEATURE = FeatureKey.of("grammar.advanced");
    private static final Instant NOW = Instant.parse("2026-09-27T00:00:00Z");

    private final FeatureRepository features = mock(FeatureRepository.class);
    private final LearnerPlanRepository plans = mock(LearnerPlanRepository.class);
    private final DefaultEntitlementService service = new DefaultEntitlementService(
        features,
        plans,
        Clock.fixed(NOW, ZoneOffset.UTC)
    );

    @Test
    void permitsAUserWithPlus() {
        when(features.isActive(FEATURE)).thenReturn(true);
        when(plans.isPlus(USER_ID, NOW)).thenReturn(true);

        assertThat(service.hasFeature(USER_ID, FEATURE)).isTrue();
        verify(plans).isPlus(USER_ID, NOW);
    }

    @Test
    void treatsUnknownOrDeprecatedFeaturesAsUnavailable() {
        when(features.isActive(FEATURE)).thenReturn(false);

        assertThat(service.hasFeature(USER_ID, FEATURE)).isFalse();
        verifyNoInteractions(plans);
    }

    @Test
    void requireFeatureUsesTheApplicationsAccessDeniedConvention() {
        when(features.isActive(FEATURE)).thenReturn(true);
        when(plans.isPlus(USER_ID, NOW)).thenReturn(false);

        assertThatThrownBy(() -> service.requireFeature(USER_ID, FEATURE))
            .isInstanceOf(FeatureEntitlementRequiredException.class)
            .satisfies(error -> assertThat(((FeatureEntitlementRequiredException) error).featureKey()).isEqualTo(FEATURE));
    }

    @Test
    void evaluateFeaturePopulatesCapacityUsedRemainingAndLockReasonFromProvider() {
        FeatureKey savedCards = FeatureKey.of("vocabulary.saved-cards");
        QuotaPolicyRepository policies = mock(QuotaPolicyRepository.class);
        CapacityUsageProvider provider = new CapacityUsageProvider() {
            @Override
            public FeatureKey featureKey() {
                return savedCards;
            }

            @Override
            public int currentUsage(UUID userId) {
                return 42;
            }
        };
        DefaultEntitlementService capacityService = new DefaultEntitlementService(
            features,
            plans,
            policies,
            UsageQuotaRepository.noop(),
            EntitlementAuditRepository.noop(),
            Clock.fixed(NOW, ZoneOffset.UTC),
            List.of(provider)
        );
        when(features.isActive(savedCards)).thenReturn(true);
        when(plans.isPlus(USER_ID, NOW)).thenReturn(false);
        when(policies.findPolicy(savedCards, "FREE"))
            .thenReturn(Optional.of(new QuotaPolicy(savedCards, "FREE", "CAPACITY", "NONE", 100, "dev-v1")));

        FeatureAccess underLimit = capacityService.evaluateFeature(USER_ID, savedCards);
        assertThat(underLimit.granted()).isTrue();
        assertThat(underLimit.limitType()).isEqualTo("CAPACITY");
        assertThat(underLimit.limit()).isEqualTo(100);
        assertThat(underLimit.used()).isEqualTo(42);
        assertThat(underLimit.remaining()).isEqualTo(58);
        assertThat(underLimit.lockReason()).isNull();

        when(policies.findPolicy(savedCards, "FREE"))
            .thenReturn(Optional.of(new QuotaPolicy(savedCards, "FREE", "CAPACITY", "NONE", 42, "dev-v1")));

        FeatureAccess atLimit = capacityService.evaluateFeature(USER_ID, savedCards);
        assertThat(atLimit.granted()).isFalse();
        assertThat(atLimit.used()).isEqualTo(42);
        assertThat(atLimit.remaining()).isZero();
        assertThat(atLimit.lockReason()).isEqualTo("QUOTA_EXCEEDED");
    }
}
