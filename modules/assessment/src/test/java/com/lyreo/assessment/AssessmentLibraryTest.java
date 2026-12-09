package com.lyreo.assessment;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.lyreo.assessment.api.AssessmentLibrary;
import com.lyreo.assessment.api.AssessmentSessions;
import com.lyreo.assessment.application.port.SessionRepository;
import com.lyreo.assessment.application.port.QuestionSource;
import com.lyreo.assessment.domain.QuestionContent;
import com.lyreo.contracts.errors.RequestValidationException;
import com.lyreo.platform.content.DocumentStore;
import com.lyreo.platform.content.AssetStore;
import java.time.Instant;
import java.util.*;
import org.springframework.context.ApplicationEventPublisher;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

class AssessmentLibraryTest {
    DocumentStore documents=mock(DocumentStore.class);
    QuestionSource source=mock(QuestionSource.class);
    AssessmentLibrary library=new AssessmentLibrary(documents,source);
    QuestionContent question(String answer) {
        return new QuestionContent("Choose", "GRAMMAR",List.of(new QuestionContent.Option("A","First"),new QuestionContent.Option("B","Second")),answer,1,null,null,null,null,null,List.of());
    }

    @Test void sourceReferencesKeepOriginalAnswerAfterSharedItemIsEdited() {
        UUID id=UUID.randomUUID();var original=question("A");
        when(source.find(id)).thenReturn(Optional.of(original));
        assertThat(library.published(id,null)).isEqualTo(original);
        assertThat(library.pin(id,null)).isNull();
        verifyNoInteractions(documents);
    }

    @Test void newQuestionsPinAnImmutablePublication() {
        UUID id=UUID.randomUUID(),revision=UUID.randomUUID();
        when(source.find(id)).thenReturn(Optional.empty());
        when(documents.published("assessment",id,QuestionContent.class)).thenReturn(Optional.of(
            new DocumentStore.Publication<>(revision,4,question("B"),"Reviewed",Instant.now(),"admin")));
        assertThat(library.pin(id,null)).isEqualTo(revision);
        when(documents.publication("assessment",id,revision,QuestionContent.class)).thenReturn(
            new DocumentStore.Publication<>(revision,4,question("B"),"Reviewed",Instant.now(),"admin"));
        assertThat(library.published(id,revision).correctOption()).isEqualTo("B");
    }

    @Test void malformedOptionsAndAnswersAreRejectedAtTheBoundary() {
        var invalid=new QuestionContent("Choose","GRAMMAR",Arrays.asList((QuestionContent.Option)null),"A",1,null,null,null,null,null,List.of());
        assertThatThrownBy(()->AssessmentLibrary.validate(invalid,true)).isInstanceOf(RequestValidationException.class);
        assertThatThrownBy(()->AssessmentLibrary.validate(question("C"),true)).isInstanceOf(RequestValidationException.class);
    }
    @Test void aClozeItemCanPublishOptionsWithoutInventingAStandaloneStem() {
        var q=question("A");
        var cloze=new QuestionContent(null,"CLOZE",q.options(),"A",1,null,null,null,null,null,List.of());
        assertThatCode(()->AssessmentLibrary.validate(cloze,true)).doesNotThrowAnyException();
        var empty=new QuestionContent(null,"MCQ_SINGLE",q.options(),"A",1,null,null,null,null,null,List.of());
        assertThatThrownBy(()->AssessmentLibrary.validate(empty,true)).isInstanceOf(RequestValidationException.class);
    }
    @Test void groupedSourceQuestionsCannotPublishInStandaloneGrammarBanks() {
        UUID id=UUID.randomUUID();when(source.find(id)).thenReturn(Optional.of(question("A")));
        when(source.requiresContext(id)).thenReturn(true);
        assertThatThrownBy(()->library.validateStandalone(id,null)).isInstanceOf(RequestValidationException.class).hasMessageContaining("passage/audio");
        when(source.requiresContext(id)).thenReturn(false);
        assertThatCode(()->library.validateStandalone(id,null)).doesNotThrowAnyException();
    }

    @Test void sessionRejectsMalformedGroupMediaBeforePersistence() {
        var sessions = new AssessmentSessions(mock(SessionRepository.class), new ObjectMapper(),
            mock(ApplicationEventPublisher.class), mock(AssetStore.class));
        UUID itemId = UUID.randomUUID();
        var item = new AssessmentSessions.Item(itemId, itemId, null, 5, 101, null, null, null, question("A"), null);
        var group = new AssessmentSessions.Group(UUID.randomUUID(), 7, List.of(),
            List.of(new QuestionContent.Media(UUID.randomUUID(), "video")));
        var snapshot = new AssessmentSessions.Snapshot("Test", null, List.of(item), List.of(group));
        assertThatThrownBy(() -> sessions.start(UUID.randomUUID(), "toeic", UUID.randomUUID(), "full", snapshot))
            .isInstanceOf(RequestValidationException.class)
            .hasMessage("Invalid session group");
    }

    @Test void authorizesAndExposesFullListeningAudioAssetAndCues() {
        var repo = mock(SessionRepository.class);
        var assetStore = mock(AssetStore.class);
        var json = new ObjectMapper();
        var sessions = new AssessmentSessions(repo, json, mock(ApplicationEventPublisher.class), assetStore);
        UUID learnerId = UUID.randomUUID();
        UUID sessionId = UUID.randomUUID();
        UUID fullAudioId = UUID.randomUUID();
        UUID itemId = UUID.randomUUID();
        var item = new AssessmentSessions.Item(itemId, itemId, null, 1, 1, null, null, null, question("A"), null);
        var cues = List.of(new AssessmentSessions.FullAudioCue(1, 1, 1, 0L, 12_000L));
        var snapshot = new AssessmentSessions.Snapshot("ETS 2024 Test 1", null, List.of(item), List.of(),
            2700, 4500, fullAudioId, 2580, cues);
        var row = new SessionRepository.Row(sessionId, learnerId, "toeic", UUID.randomUUID(), "FULL_TEST",
            json.writeValueAsString(snapshot), "{}", null, 1L, Instant.now(), Instant.now().plusSeconds(3600), null);
        var expectedAsset = new AssetStore.Asset(fullAudioId, "audio/mpeg", 1024L, "full.mp3", false);
        when(repo.find(sessionId, learnerId, false)).thenReturn(Optional.of(row));
        when(assetStore.get(fullAudioId)).thenReturn(expectedAsset);

        assertThat(sessions.media(learnerId, sessionId, fullAudioId)).isEqualTo(expectedAsset);
        var view = sessions.get(learnerId, sessionId);
        assertThat(view.fullListeningAudioAssetId()).isEqualTo(fullAudioId);
        assertThat(view.fullListeningAudioDurationSeconds()).isEqualTo(2580);
        assertThat(view.fullListeningAudioCues()).containsExactlyElementsOf(cues);
    }

    @Test void authorizesDirectionMediaAndScoresPartialListeningOrReading495() {
        var repo = mock(SessionRepository.class);
        var assetStore = mock(AssetStore.class);
        var json = new ObjectMapper();
        var sessions = new AssessmentSessions(repo, json, mock(ApplicationEventPublisher.class), assetStore);
        UUID learnerId = UUID.randomUUID();
        UUID sessionId = UUID.randomUUID();
        UUID dirAudioId = UUID.randomUUID();
        UUID sampleImgId = UUID.randomUUID();

        var items = new ArrayList<AssessmentSessions.Item>();
        for (int n = 1; n <= 100; n++) {
            UUID id = UUID.randomUUID();
            int part = n <= 6 ? 1 : n <= 31 ? 2 : n <= 70 ? 3 : 4;
            items.add(new AssessmentSessions.Item(id, id, null, part, n, null, null, null, question("A"), null));
        }
        var direction = new AssessmentSessions.DirectionView(
            "PART_1", 2, "Part 1", "Phần 1", "Look at the picture.", "Nhìn vào tranh.",
            dirAudioId, 63, sampleImgId, "Sample caption", "Ví dụ mẫu");
        var snapshot = new AssessmentSessions.Snapshot("Listening 100", null, items, List.of(),
            2700, 4500, null, null, null, List.of(direction));
        var row = new SessionRepository.Row(sessionId, learnerId, "toeic", UUID.randomUUID(), "DRILL",
            json.writeValueAsString(snapshot), "{}", null, 1L, Instant.now(), Instant.now().plusSeconds(3600), null);
        var dirAudioAsset = new AssetStore.Asset(dirAudioId, "audio/mpeg", 1024L, "dir.mp3", false);
        var sampleImgAsset = new AssetStore.Asset(sampleImgId, "image/jpeg", 2048L, "sample.jpg", false);
        var currentRow = new java.util.concurrent.atomic.AtomicReference<>(row);
        when(repo.find(eq(sessionId), eq(learnerId), anyBoolean())).thenAnswer(inv -> Optional.of(currentRow.get()));
        org.mockito.Mockito.doAnswer(inv -> {
            String resultJson = inv.getArgument(1, String.class);
            var prev = currentRow.get();
            currentRow.set(new SessionRepository.Row(prev.id(), prev.learnerId(), prev.domain(), prev.catalogId(),
                prev.mode(), prev.snapshot(), prev.answers(), resultJson, prev.revision() + 1,
                prev.createdAt(), prev.expiresAt(), Instant.now()));
            return null;
        }).when(repo).submit(eq(sessionId), anyString());
        when(assetStore.get(dirAudioId)).thenReturn(dirAudioAsset);
        when(assetStore.get(sampleImgId)).thenReturn(sampleImgAsset);

        assertThat(sessions.media(learnerId, sessionId, dirAudioId)).isEqualTo(dirAudioAsset);
        assertThat(sessions.media(learnerId, sessionId, sampleImgId)).isEqualTo(sampleImgAsset);

        var answers = new LinkedHashMap<UUID, String>();
        items.forEach(item -> answers.put(item.id(), "A"));
        var submitted = sessions.submit(learnerId, sessionId, 1L, answers);
        assertThat(submitted.result().listeningScaledScore()).isEqualTo(495);
        assertThat(submitted.result().readingScaledScore()).isNull();
        assertThat(submitted.result().totalScaledScore()).isNull();

        UUID catalogId = UUID.randomUUID();
        UUID openId = UUID.randomUUID();
        when(repo.catalogStats(learnerId, "toeic")).thenReturn(Map.of(
            catalogId, new SessionRepository.CatalogAttemptStatsRow(catalogId, 2, 745, 79, openId)
        ));
        var stats = sessions.catalogStats(learnerId, "toeic").get(catalogId);
        assertThat(stats.attemptCount()).isEqualTo(2);
        assertThat(stats.bestTotalScaledScore()).isEqualTo(745);
        assertThat(stats.bestAccuracyPercent()).isEqualTo(79);
        assertThat(stats.openSessionId()).isEqualTo(openId);
    }

    @Test
    void studyModeBlocksCheckedOverwriteAndKeepsScaledScoresNull() {
        var repo = mock(SessionRepository.class);
        var assetStore = mock(AssetStore.class);
        var json = tools.jackson.databind.json.JsonMapper.builder().build();
        var sessions = new AssessmentSessions(repo, json, mock(org.springframework.context.ApplicationEventPublisher.class), assetStore);
        UUID learnerId = UUID.randomUUID();
        UUID sessionId = UUID.randomUUID();

        var items = new java.util.ArrayList<AssessmentSessions.Item>();
        for (int i = 0; i < 100; i++) {
            UUID id = UUID.randomUUID();
            items.add(new AssessmentSessions.Item(id, id, null, 1, i + 1, null, null, null, question("A"), null));
        }
        UUID q1Id = items.getFirst().id();
        var snapshot = new AssessmentSessions.Snapshot("Study 100", null, items, List.of());
        var currentRow = new java.util.concurrent.atomic.AtomicReference<>(new SessionRepository.Row(
            sessionId, learnerId, "toeic", UUID.randomUUID(), "STUDY",
            json.writeValueAsString(snapshot), json.writeValueAsString(Map.of(q1Id, "B")),
            null, 2L, Instant.now(), Instant.now().plusSeconds(3600), null
        ));
        when(repo.find(eq(sessionId), eq(learnerId), anyBoolean())).thenAnswer(inv -> Optional.of(currentRow.get()));
        org.mockito.Mockito.doAnswer(inv -> {
            String resultJson = inv.getArgument(1, String.class);
            var prev = currentRow.get();
            currentRow.set(new SessionRepository.Row(prev.id(), prev.learnerId(), prev.domain(), prev.catalogId(),
                prev.mode(), prev.snapshot(), prev.answers(), resultJson, prev.revision() + 1,
                prev.createdAt(), prev.expiresAt(), Instant.now()));
            return null;
        }).when(repo).submit(eq(sessionId), anyString());

        assertThatThrownBy(() -> sessions.save(learnerId, sessionId, 2L, Map.of(q1Id, "A")))
            .isInstanceOf(com.lyreo.contracts.errors.StateConflictException.class);

        var submitted = sessions.submit(learnerId, sessionId, 2L);
        assertThat(submitted.result().listeningScaledScore()).isNull();
        assertThat(submitted.result().readingScaledScore()).isNull();
        assertThat(submitted.result().totalScaledScore()).isNull();
    }
}
