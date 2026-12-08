package com.lyreo.grammar.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.lyreo.assessment.api.AssessmentLibrary;
import com.lyreo.assessment.api.AssessmentSessions;
import com.lyreo.assessment.domain.QuestionContent;
import com.lyreo.contracts.errors.RequestValidationException;
import com.lyreo.contracts.errors.ResourceNotFoundException;
import com.lyreo.entitlement.api.EntitlementService;
import com.lyreo.entitlement.api.FeatureEntitlementRequiredException;
import com.lyreo.entitlement.api.FeatureKey;
import com.lyreo.grammar.application.port.GrammarCatalogSource;
import com.lyreo.grammar.domain.GrammarCatalog;
import com.lyreo.platform.content.DocumentStore;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class PublishedGrammarCatalogsTest {
    private static final UUID LEARNER_ID = UUID.randomUUID();
    private static final UUID TOPIC_ID = UUID.randomUUID();
    private static final UUID OTHER_TOPIC_ID = UUID.randomUUID();
    private static final UUID SUB_1 = UUID.randomUUID();
    private static final UUID SUB_2 = UUID.randomUUID();
    private static final UUID SUB_LOCKED = UUID.randomUUID();
    private static final UUID SUB_FOREIGN = UUID.randomUUID();
    private static final UUID BANK_ID = UUID.randomUUID();
    private static final UUID ITEM_1 = UUID.randomUUID();
    private static final UUID ITEM_2 = UUID.randomUUID();
    private static final UUID ITEM_3 = UUID.randomUUID();

    private final DocumentStore documents = mock(DocumentStore.class);
    private final GrammarCatalogSource source = mock(GrammarCatalogSource.class);
    private final GrammarCatalogEditor editor = new GrammarCatalogEditor(documents, source, mock(AssessmentLibrary.class));
    private final EntitlementService entitlements = mock(EntitlementService.class);
    private final AssessmentLibrary questions = mock(AssessmentLibrary.class);
    private final AssessmentSessions sessions = mock(AssessmentSessions.class);
    private final PublishedGrammarCatalogs catalogs = new PublishedGrammarCatalogs(
        documents, source, editor, entitlements, questions, sessions
    );

    private static QuestionContent sampleQuestion(String text) {
        return new QuestionContent(
            text, "MCQ_SINGLE",
            List.of(new QuestionContent.Option("A", "Opt A"), new QuestionContent.Option("B", "Opt B")),
            "A", 1, "Exp", null, null, null, null, List.of()
        );
    }

    private void stubTopicAndSubtopics() {
        var topicData = new GrammarCatalog(
            "Tenses", "Tenses", null, null, null, 1, "PUBLIC", null,
            List.of(
                new GrammarCatalog.QuestionRef(ITEM_1, null),
                new GrammarCatalog.QuestionRef(ITEM_2, null),
                new GrammarCatalog.QuestionRef(ITEM_3, null)
            )
        );
        when(source.find("topic", TOPIC_ID)).thenReturn(Optional.of(topicData));
        when(source.status("topic", TOPIC_ID)).thenReturn("PUBLISHED");
        when(source.metadata("subtopic", SUB_1)).thenReturn(Optional.of(new GrammarCatalogSource.Metadata(
            new GrammarCatalog("Sub 1", "Sub 1", null, null, TOPIC_ID, 1, "PUBLIC", null, List.of()), 1
        )));
        when(source.status("subtopic", SUB_1)).thenReturn("PUBLISHED");
        when(source.metadata("subtopic", SUB_2)).thenReturn(Optional.of(new GrammarCatalogSource.Metadata(
            new GrammarCatalog("Sub 2", "Sub 2", null, null, TOPIC_ID, 2, "PUBLIC", null, List.of()), 1
        )));
        when(source.status("subtopic", SUB_2)).thenReturn("PUBLISHED");
        when(source.metadata("subtopic", SUB_LOCKED)).thenReturn(Optional.of(new GrammarCatalogSource.Metadata(
            new GrammarCatalog("Sub Locked", "Sub Locked", null, null, TOPIC_ID, 3, "FEATURE", "grammar.advanced", List.of()), 1
        )));
        when(source.status("subtopic", SUB_LOCKED)).thenReturn("PUBLISHED");
        when(source.metadata("subtopic", SUB_FOREIGN)).thenReturn(Optional.of(new GrammarCatalogSource.Metadata(
            new GrammarCatalog("Foreign Sub", "Foreign Sub", null, null, OTHER_TOPIC_ID, 1, "PUBLIC", null, List.of()), 1
        )));
        when(source.status("subtopic", SUB_FOREIGN)).thenReturn("PUBLISHED");

        when(source.itemSubtopicIdsForTopic(TOPIC_ID)).thenReturn(Map.of(
            ITEM_1, SUB_1,
            ITEM_2, SUB_2,
            ITEM_3, SUB_LOCKED
        ));
        when(questions.published(ITEM_1, null)).thenReturn(sampleQuestion("Q1"));
        when(questions.published(ITEM_2, null)).thenReturn(sampleQuestion("Q2"));
        when(questions.published(ITEM_3, null)).thenReturn(sampleQuestion("Q3"));
        when(sessions.start(any(), any(), any(), any(), any())).thenReturn(
            new AssessmentSessions.View(UUID.randomUUID(), "grammar", TOPIC_ID, "PRACTICE", 1L, "OPEN",
                Instant.now(), Instant.now().plusSeconds(3600), "Tenses", List.of(), List.of(), Map.of(), null)
        );
    }

    @Test
    void filtersTopicItemsBySubtopicIdsAndPopulatesItemSubtopicId() {
        stubTopicAndSubtopics();

        catalogs.start(LEARNER_ID, "topic", TOPIC_ID, 10, null, List.of(SUB_2));

        ArgumentCaptor<AssessmentSessions.Snapshot> captor = ArgumentCaptor.forClass(AssessmentSessions.Snapshot.class);
        verify(sessions).start(eq(LEARNER_ID), eq("grammar"), eq(TOPIC_ID), eq("PRACTICE"), captor.capture());
        assertThat(captor.getValue().items()).hasSize(1);
        assertThat(captor.getValue().items().getFirst().itemId()).isEqualTo(ITEM_2);
        assertThat(captor.getValue().items().getFirst().topicId()).isEqualTo(TOPIC_ID);
        assertThat(captor.getValue().items().getFirst().subtopicId()).isEqualTo(SUB_2);
    }

    @Test
    void populatesItemSubtopicIdOnTopicStartWithoutSubtopicIds() {
        stubTopicAndSubtopics();

        catalogs.start(LEARNER_ID, "topic", TOPIC_ID, 10, null, (List<UUID>) null);

        ArgumentCaptor<AssessmentSessions.Snapshot> captor = ArgumentCaptor.forClass(AssessmentSessions.Snapshot.class);
        verify(sessions).start(eq(LEARNER_ID), eq("grammar"), eq(TOPIC_ID), eq("PRACTICE"), captor.capture());
        assertThat(captor.getValue().items())
            .extracting(AssessmentSessions.Item::subtopicId)
            .containsExactly(SUB_1, SUB_2, SUB_LOCKED);
    }

    @Test
    void rejectsDuplicateForeignOrUnpublishedSubtopicsForTopic() {
        stubTopicAndSubtopics();

        assertThatThrownBy(() -> catalogs.start(LEARNER_ID, "topic", TOPIC_ID, 10, null, List.of(SUB_1, SUB_1)))
            .isInstanceOf(RequestValidationException.class);
        assertThatThrownBy(() -> catalogs.start(LEARNER_ID, "topic", TOPIC_ID, 10, null, List.of(SUB_FOREIGN)))
            .isInstanceOf(RequestValidationException.class)
            .hasMessage("Choose subtopics belonging to this topic");

        UUID missingSub = UUID.randomUUID();
        when(source.metadata("subtopic", missingSub)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> catalogs.start(LEARNER_ID, "topic", TOPIC_ID, 10, null, List.of(missingSub)))
            .isInstanceOf(RequestValidationException.class)
            .hasMessage("Choose subtopics belonging to this topic");

        when(source.status("subtopic", SUB_2)).thenReturn("DRAFT");
        assertThatThrownBy(() -> catalogs.start(LEARNER_ID, "topic", TOPIC_ID, 10, null, List.of(SUB_2)))
            .isInstanceOf(RequestValidationException.class)
            .hasMessage("Choose subtopics belonging to this topic");
    }

    @Test
    void rejectsItemIdsOutsideSelectedSubtopics() {
        stubTopicAndSubtopics();

        assertThatThrownBy(() -> catalogs.start(LEARNER_ID, "topic", TOPIC_ID, 10, List.of(ITEM_1), List.of(SUB_2)))
            .isInstanceOf(RequestValidationException.class);
    }

    @Test
    void enforcesEntitlementForFeatureGatedSubtopicInTopicStart() {
        stubTopicAndSubtopics();
        org.mockito.Mockito.doThrow(new FeatureEntitlementRequiredException(FeatureKey.of("grammar.advanced")))
            .when(entitlements).requireFeature(LEARNER_ID, FeatureKey.of("grammar.advanced"));

        assertThatThrownBy(() -> catalogs.start(LEARNER_ID, "topic", TOPIC_ID, 10, null, List.of(SUB_LOCKED)))
            .isInstanceOf(FeatureEntitlementRequiredException.class);
    }

    @Test
    void validatesSubtopicIdsForBankAndSubtopicCatalogs() {
        when(source.find("bank", BANK_ID)).thenReturn(Optional.of(
            new GrammarCatalog("Bank", "Bank", null, null, null, 1, "PUBLIC", null, List.of(new GrammarCatalog.QuestionRef(ITEM_1, null)))
        ));
        when(source.status("bank", BANK_ID)).thenReturn("PUBLISHED");
        assertThatThrownBy(() -> catalogs.start(LEARNER_ID, "bank", BANK_ID, 10, null, List.of(SUB_1)))
            .isInstanceOf(RequestValidationException.class)
            .hasMessage("Bank catalogs do not support subtopicIds");

        stubTopicAndSubtopics();
        when(source.find("subtopic", SUB_1)).thenReturn(Optional.of(
            new GrammarCatalog("Sub 1", "Sub 1", null, null, TOPIC_ID, 1, "PUBLIC", null, List.of(new GrammarCatalog.QuestionRef(ITEM_1, null)))
        ));
        when(source.find("topic", TOPIC_ID)).thenReturn(Optional.of(
            new GrammarCatalog("Tenses", "Tenses", null, null, null, 1, "PUBLIC", null, List.of())
        ));
        assertThatThrownBy(() -> catalogs.start(LEARNER_ID, "subtopic", SUB_1, 10, null, List.of(SUB_2)))
            .isInstanceOf(RequestValidationException.class);
        assertThatThrownBy(() -> catalogs.start(LEARNER_ID, "subtopic", SUB_1, 10, null, List.of(SUB_1, SUB_2)))
            .isInstanceOf(RequestValidationException.class);

        catalogs.start(LEARNER_ID, "subtopic", SUB_1, 10, null, List.of(SUB_1));
        verify(sessions).start(eq(LEARNER_ID), eq("grammar"), eq(SUB_1), eq("PRACTICE"), any());
    }

    @Test
    void includesSubtopicIdsInIdempotencyFingerprint() {
        stubTopicAndSubtopics();
        when(sessions.startWithIdempotency(any(), any(), any(), any(), any(), any(), any())).thenReturn(
            new AssessmentSessions.View(UUID.randomUUID(), "grammar", TOPIC_ID, "PRACTICE", 1L, "OPEN",
                Instant.now(), Instant.now().plusSeconds(3600), "Tenses", List.of(), List.of(), Map.of(), null)
        );

        catalogs.start(LEARNER_ID, "topic", TOPIC_ID, 10, null, List.of(SUB_1), "idem-1");
        catalogs.start(LEARNER_ID, "topic", TOPIC_ID, 10, null, List.of(SUB_2), "idem-1");

        ArgumentCaptor<String> fpCaptor = ArgumentCaptor.forClass(String.class);
        verify(sessions, org.mockito.Mockito.times(2))
            .startWithIdempotency(eq(LEARNER_ID), eq("grammar"), eq(TOPIC_ID), eq("PRACTICE"), any(), eq("idem-1"), fpCaptor.capture());
        assertThat(fpCaptor.getAllValues().get(0)).isNotEqualTo(fpCaptor.getAllValues().get(1));
    }

    @Test
    void listsDifficultyLevelsValidatesRangeAndStartsDifficultySession() {
        UUID diffCatalogId = UUID.randomUUID();
        var level3 = new GrammarCatalogSource.DifficultyLevel(3, diffCatalogId, "Trung bình", "Intermediate", "Part 5", 2);
        when(source.listDifficultyLevels()).thenReturn(List.of(level3));
        when(source.findDifficultyLevel(3)).thenReturn(Optional.of(level3));
        when(source.findDifficultyLevel(4)).thenReturn(Optional.empty());
        when(source.difficultyQuestions(3)).thenReturn(List.of(
            new GrammarCatalog.QuestionRef(ITEM_1, null),
            new GrammarCatalog.QuestionRef(ITEM_2, null)
        ));
        when(questions.published(ITEM_1, null)).thenReturn(sampleQuestion("Q1"));
        when(questions.published(ITEM_2, null)).thenReturn(sampleQuestion("Q2"));
        when(sessions.startWithIdempotency(any(), any(), any(), any(), any(), any(), any())).thenReturn(
            new AssessmentSessions.View(UUID.randomUUID(), "grammar", diffCatalogId, "PRACTICE", 1L, "OPEN",
                Instant.now(), Instant.now().plusSeconds(3600), "Part 5 · Trung bình", List.of(), List.of(), Map.of(), null)
        );

        assertThat(catalogs.listDifficultyLevels()).hasSize(1);
        assertThat(catalogs.difficultyLevelDetail(3).nameEn()).isEqualTo("Intermediate");
        assertThatThrownBy(() -> catalogs.difficultyLevelDetail(0)).isInstanceOf(RequestValidationException.class);
        assertThatThrownBy(() -> catalogs.difficultyLevelDetail(6)).isInstanceOf(RequestValidationException.class);
        assertThatThrownBy(() -> catalogs.difficultyLevelDetail(4)).isInstanceOf(ResourceNotFoundException.class);

        catalogs.startDifficulty(LEARNER_ID, 3, 1, null, "idem-diff");
        ArgumentCaptor<AssessmentSessions.Snapshot> snapshotCaptor = ArgumentCaptor.forClass(AssessmentSessions.Snapshot.class);
        verify(sessions).startWithIdempotency(
            eq(LEARNER_ID), eq("grammar"), eq(diffCatalogId), eq("PRACTICE"),
            snapshotCaptor.capture(), eq("idem-diff"), eq("grammar:difficulty:3:1:")
        );
        assertThat(snapshotCaptor.getValue().title()).isEqualTo("Part 5 · Trung bình");
        assertThat(snapshotCaptor.getValue().items()).hasSize(1);
        assertThat(snapshotCaptor.getValue().items().getFirst().subtopicId()).isNull();

        assertThatThrownBy(() -> catalogs.startDifficulty(LEARNER_ID, 3, 10, List.of(ITEM_3), null))
            .isInstanceOf(RequestValidationException.class);
    }
}
