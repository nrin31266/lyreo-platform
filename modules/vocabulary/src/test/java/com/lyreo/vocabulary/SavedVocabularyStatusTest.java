package com.lyreo.vocabulary;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import com.lyreo.contracts.errors.RequestValidationException;
import com.lyreo.contracts.errors.ResourceNotFoundException;
import com.lyreo.vocabulary.application.*;
import com.lyreo.vocabulary.application.port.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;

class SavedVocabularyStatusTest {
    @Test
    void membershipReadDistinguishesAnUnfiledCardFromAnUnavailableCard() {
        var repo = mock(VocabularyRepository.class);
        var service = new VocabularyCommandService(repo, mock(SpacedRepetitionScheduler.class), mock(ApplicationEventPublisher.class));
        UUID learner = UUID.randomUUID(), card = UUID.randomUUID(), missing = UUID.randomUUID();
        when(repo.findOwnedCollectionIds(learner, card)).thenReturn(Optional.of(List.of()));
        when(repo.findOwnedCollectionIds(learner, missing)).thenReturn(Optional.empty());

        assertThat(service.savedCollectionIds(learner, card)).isEmpty();
        assertThatThrownBy(() -> service.savedCollectionIds(learner, missing)).isInstanceOf(ResourceNotFoundException.class);
        verify(repo).findOwnedCollectionIds(learner, card);
        verify(repo).findOwnedCollectionIds(learner, missing);
        verifyNoMoreInteractions(repo);
    }

    @Test void queriesOneLearnerScopedBatchAndPreservesInputOrderAndDuplicateReferences() {
        var repo=mock(VocabularyRepository.class);UUID learner=UUID.randomUUID(),sense=UUID.randomUUID(),card=UUID.randomUUID(),entry=UUID.randomUUID();
        var lex=new SavedVocabularyTarget(SavedVocabularyTarget.Type.LEXICON_SENSE,sense,null,null);
        var curated=new SavedVocabularyTarget(SavedVocabularyTarget.Type.ENTRY_SENSE,null,entry,0);
        when(repo.findSavedCardIds(learner,List.of(lex.dedupKey(),curated.dedupKey()))).thenReturn(Map.of(lex.dedupKey(),card));
        var service=new VocabularyCommandService(repo,mock(SpacedRepetitionScheduler.class),mock(ApplicationEventPublisher.class));
        var result=service.savedStatuses(learner,List.of(lex,curated,lex));
        assertThat(result).extracting(VocabularyCommandService.SavedStatus::saved).containsExactly(true,false,true);
        assertThat(result.getFirst().cardId()).isEqualTo(card);assertThat(result.get(1).cardId()).isNull();
        verify(repo).findSavedCardIds(learner,List.of(lex.dedupKey(),curated.dedupKey()));verifyNoMoreInteractions(repo);
    }
    @Test void rejectsAmbiguousAndOversizedBatchesBeforeAnyDatabaseRead() {
        var repo=mock(VocabularyRepository.class);
        var service=new VocabularyCommandService(repo,mock(SpacedRepetitionScheduler.class),mock(ApplicationEventPublisher.class));
        UUID id=UUID.randomUUID();
        var valid=new SavedVocabularyTarget(SavedVocabularyTarget.Type.LEXICON_SENSE,id,null,null);
        for(var batch:List.of(List.<SavedVocabularyTarget>of(),Collections.nCopies(101,valid),
            List.of(new SavedVocabularyTarget(null,id,null,null)),List.of(new SavedVocabularyTarget(SavedVocabularyTarget.Type.LEXICON_SENSE,id,id,0)),
            List.of(new SavedVocabularyTarget(SavedVocabularyTarget.Type.ENTRY_SENSE,null,id,-1))))
            assertThatThrownBy(()->service.savedStatuses(id,batch)).isInstanceOf(RequestValidationException.class);
        verifyNoInteractions(repo);
    }
}
