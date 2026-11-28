package com.lyreo.vocabulary;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.lyreo.entitlement.api.CapacityUsageProvider;
import com.lyreo.entitlement.api.FeatureKey;
import com.lyreo.vocabulary.application.port.VocabularyRepository;
import com.lyreo.vocabulary.infrastructure.VocabularyConfiguration;
import java.lang.reflect.Method;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class SavedCardsCapacityUsageProviderTest {

    @Test
    void savedCardsCapacityUsageProviderReportsRepositoryCardCount() throws Exception {
        VocabularyRepository repository = mock(VocabularyRepository.class);
        UUID learnerId = UUID.randomUUID();
        when(repository.countCards(learnerId)).thenReturn(17);

        VocabularyConfiguration config = new VocabularyConfiguration();
        Method factory = VocabularyConfiguration.class
            .getDeclaredMethod("savedCardsCapacityUsageProvider", VocabularyRepository.class);
        factory.setAccessible(true);
        CapacityUsageProvider provider = (CapacityUsageProvider) factory.invoke(config, repository);

        assertThat(provider.featureKey()).isEqualTo(FeatureKey.of("vocabulary.saved-cards"));
        assertThat(provider.currentUsage(learnerId)).isEqualTo(17);
    }
}
