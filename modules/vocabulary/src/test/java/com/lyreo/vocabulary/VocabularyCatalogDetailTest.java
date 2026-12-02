package com.lyreo.vocabulary;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.lyreo.contracts.errors.ResourceNotFoundException;
import com.lyreo.entitlement.api.EntitlementService;
import com.lyreo.entitlement.api.FeatureKey;
import com.lyreo.platform.content.AssetStore;
import com.lyreo.vocabulary.application.VocabularyStudyService;
import com.lyreo.vocabulary.application.port.VocabularyCatalog;
import com.lyreo.vocabulary.application.port.VocabularyStudyRepository;
import com.lyreo.vocabulary.application.port.VocabularyStudyRepository.*;
import com.lyreo.vocabulary.domain.PracticeMode;
import java.util.*;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

class VocabularyCatalogDetailTest {
    private final UUID learner = UUID.randomUUID(), pack = UUID.randomUUID(), unit = UUID.randomUUID();
    private final VocabularyStudyRepository repository = mock(VocabularyStudyRepository.class);
    private final EntitlementService entitlements = mock(EntitlementService.class);
    private final VocabularyStudyService service = new VocabularyStudyService(repository, entitlements,
        mock(AssetStore.class), null, event -> {}, new ObjectMapper());

    @Test void packAvailabilityUsesTheWholePoolAndReturnsServerProgressWithoutEntries() {
        when(repository.findVisiblePack(pack)).thenReturn(Optional.of(pack("PUBLIC")));
        when(repository.findVisibleUnits(pack, learner)).thenReturn(List.of(
            new UnitRow(unit, pack, 1, "A1", "First", 1, 1, 0),
            new UnitRow(UUID.randomUUID(), pack, 2, "A2", "Second", 1, 0, 0)));
        when(repository.findVisibleEntriesByPack(pack, learner)).thenReturn(List.of(entry("apple", "fruit", "COMPLETED"), entry("run", "move fast", "NOT_STARTED")));
        var result = service.getPackDetail(learner, pack);
        assertThat(result.pack().entryCount()).isEqualTo(2);
        assertThat(result.pack().completedEntries()).isEqualTo(1);
        assertThat(result.units()).hasSize(2);
        // Each single-entry unit cannot build a choice question. The shared pack pool can.
        assertThat(result.modeAvailability().get(PracticeMode.CHOOSE_MEANING)).isEqualTo(2);
        assertThat(result.modeAvailability().get(PracticeMode.MIXED)).isEqualTo(2);
        assertThat(result.modeAvailability()).hasSize(8);
        assertThat(new ObjectMapper().writeValueAsString(result)).doesNotContain("storage_key", "\"entries\"");
    }

    @Test void inaccessiblePackIsRejectedBeforeLoadingItsEntriesOrAttribution() {
        when(repository.findVisiblePack(pack)).thenReturn(Optional.of(pack("FEATURE")));
        doThrow(new ResourceNotFoundException("denied fixture")).when(entitlements).requireFeature(learner, FeatureKey.of("vocabulary.plus-packs"));
        assertThatThrownBy(() -> service.getPackDetail(learner, pack)).isInstanceOf(ResourceNotFoundException.class);
        verify(repository, never()).findVisibleEntriesByPack(any(), any());
        verify(repository, never()).findVisibleUnits(any(), any());
    }

    @Test void unitMediaUrlsPreserveEachAssetAndNullSecondExample() {
        var source = entry("apple", "fruit", "NOT_STARTED");
        when(repository.findVisibleUnit(unit)).thenReturn(Optional.of(new UnitWithPackRow(unit, pack, 1, "A1", "First", 0, "PUBLIC", null)));
        when(repository.findVisibleEntries(unit, learner)).thenReturn(List.of(source));
        var value = service.getUnitDetail(learner, unit).entries().getFirst();
        assertThat(value.imageUrl()).isEqualTo(url(source.id(), source.imageId()));
        assertThat(value.ukAudioUrl()).isEqualTo(url(source.id(), source.ukAudioId()));
        assertThat(value.usAudioUrl()).isEqualTo(url(source.id(), source.usAudioId()));
        assertThat(value.exampleAudioUrl()).isEqualTo(url(source.id(), source.exampleAudioId()));
        assertThat(value.secondExampleAudioUrl()).isNull();
    }

    private PackRow pack(String access) {
        return new PackRow(pack, "Words", "Từ vựng", 0, 0, 0, access, "FEATURE".equals(access) ? "vocabulary.plus-packs" : null, null);
    }
    private EntryWithProgressRow entry(String term, String meaning, String status) {
        var content = new VocabularyCatalog.LearningContent("ipa-uk", "ipa-us", List.of(new VocabularyCatalog.Sense("n", meaning, meaning)),
            List.of("First example", "Second example"), List.of(), List.of(), List.of(), List.of(), List.of("Một", "Hai"), List.of(), false, List.of());
        return new EntryWithProgressRow(UUID.randomUUID(), unit, 1, term, 0, content,
            UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), null, status);
    }
    private static String url(UUID entry, UUID asset) { return "/api/v1/vocabulary/entries/" + entry + "/media/" + asset; }
}
