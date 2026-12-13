package com.lyreo.vocabulary;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.lyreo.identity.application.AppUserProvisioningService;
import com.lyreo.identity.application.ProvisionedUser;
import com.lyreo.platform.content.AssetStore;
import com.lyreo.vocabulary.api.VocabularyCollectionController;
import com.lyreo.vocabulary.api.VocabularyController;
import com.lyreo.vocabulary.application.VocabularyCollectionService;
import com.lyreo.vocabulary.application.VocabularyCommandService;
import com.lyreo.vocabulary.application.port.SpacedRepetitionScheduler;
import com.lyreo.vocabulary.application.port.VocabularyCollectionRepository;
import com.lyreo.vocabulary.domain.VocabularyCard;
import com.lyreo.vocabulary.domain.VocabularyCollection;
import com.lyreo.vocabulary.domain.VocabularyStudyModels.IntervalPreview;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.MethodParameter;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;

class VocabularyPersonalDueControllerTest {

    private static final Jwt MOCK_JWT = Jwt.withTokenValue("mock.jwt")
        .header("alg", "none")
        .claim("sub", "learner-1")
        .claim("email", "learner@lyreo.test")
        .build();

    private UUID learnerId;
    private VocabularyCommandService commandService;
    private VocabularyCollectionService collectionService;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        learnerId = UUID.randomUUID();
        AppUserProvisioningService users = mock(AppUserProvisioningService.class);
        when(users.provision(any(), any())).thenReturn(
            new ProvisionedUser(learnerId, "learner-1", "learner@lyreo.test", Instant.now())
        );
        commandService = mock(VocabularyCommandService.class);
        collectionService = mock(VocabularyCollectionService.class);
        AssetStore assets = mock(AssetStore.class);

        HandlerMethodArgumentResolver jwtResolver = new HandlerMethodArgumentResolver() {
            @Override
            public boolean supportsParameter(MethodParameter parameter) {
                return parameter.getParameterType().equals(Jwt.class);
            }

            @Override
            public Object resolveArgument(
                MethodParameter parameter,
                ModelAndViewContainer mavContainer,
                NativeWebRequest webRequest,
                WebDataBinderFactory binderFactory
            ) {
                return MOCK_JWT;
            }
        };

        mvc = MockMvcBuilders.standaloneSetup(
                new VocabularyController(commandService, users),
                new VocabularyCollectionController(collectionService, commandService, users, assets)
            )
            .setCustomArgumentResolvers(jwtResolver)
            .build();
    }

    @Test
    void savedCardMembershipsUseTheProvisionedLearnerAndReturnOnlyCollectionIds() throws Exception {
        UUID card = UUID.randomUUID(), first = UUID.randomUUID(), second = UUID.randomUUID();
        when(commandService.savedCollectionIds(learnerId, card)).thenReturn(List.of(first, second));

        mvc.perform(get("/api/v1/vocabulary/cards/{cardId}/collections", card))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.collectionIds.length()").value(2))
            .andExpect(jsonPath("$.collectionIds[0]").value(first.toString()))
            .andExpect(jsonPath("$.collectionIds[1]").value(second.toString()))
            .andExpect(jsonPath("$.learnerId").doesNotExist());
    }

    @Test
    void dueAndReviewEndpointsExposeSrsStateAndIntervalPreviews() throws Exception {
        UUID collectionId = UUID.randomUUID();
        UUID cardId = UUID.randomUUID();
        UUID audioId = UUID.randomUUID();
        UUID imageId = UUID.randomUUID();
        Instant now = Instant.parse("2026-12-08T10:00:00Z");

        VocabularyCard card = new VocabularyCard(
            cardId, learnerId, null, "ENTRY:" + cardId, "resilient", "adjective",
            "kiên cường", "able to recover quickly", "/rɪˈzɪl.i.ənt/",
            "She is resilient.", "Cô ấy rất kiên cường.", "VOCABULARY_ENTRY", null,
            null, 0, 1L, audioId, imageId, "{}", now.minusSeconds(60), 2.5, 4.5, 0, 1
        );
        Map<SpacedRepetitionScheduler.Rating, IntervalPreview> previews = Map.of(
            SpacedRepetitionScheduler.Rating.AGAIN, new IntervalPreview(now.plusSeconds(86400), 1),
            SpacedRepetitionScheduler.Rating.HARD, new IntervalPreview(now.plusSeconds(172800), 2),
            SpacedRepetitionScheduler.Rating.GOOD, new IntervalPreview(now.plusSeconds(345600), 4),
            SpacedRepetitionScheduler.Rating.EASY, new IntervalPreview(now.plusSeconds(604800), 7)
        );

        when(commandService.duePage(learnerId, collectionId, 0, 20))
            .thenReturn(new VocabularyCommandService.DuePage(List.of(card), 1L, 0, 20, false));
        when(commandService.classifySrsState(eq(card), any())).thenReturn("DUE");
        when(commandService.intervalPreviews(eq(card), any())).thenReturn(previews);

        mvc.perform(get("/api/v1/vocabulary/due")
                .param("collectionId", collectionId.toString()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.total").value(1))
            .andExpect(jsonPath("$.items[0].srsState").value("DUE"))
            .andExpect(jsonPath("$.items[0].intervalPreviews.GOOD.intervalDays").value(4))
            .andExpect(jsonPath("$.items[0].audioUrl")
                .value("/api/v1/vocabulary/saved-items/" + cardId + "/media/" + audioId))
            .andExpect(jsonPath("$.items[0].imageUrl")
                .value("/api/v1/vocabulary/saved-items/" + cardId + "/media/" + imageId));

        when(commandService.reviewWithDetails(learnerId, cardId, SpacedRepetitionScheduler.Rating.GOOD, 1, "due-key-1"))
            .thenReturn(new VocabularyCommandService.CardReviewOutcome(
                cardId, "MASTERED", now.plusSeconds(432000), 5.4, 4.3, 2, 0, previews
            ));

        mvc.perform(post("/api/v1/vocabulary/cards/{cardId}/review", cardId)
                .header("Idempotency-Key", "due-key-1")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"rating\":\"GOOD\",\"expectedReviewCount\":1}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.srsState").value("MASTERED"))
            .andExpect(jsonPath("$.reviewCount").value(2))
            .andExpect(jsonPath("$.lapseCount").value(0))
            .andExpect(jsonPath("$.intervalPreviews.EASY.intervalDays").value(7));
    }

    @Test
    void collectionsAndItemsExposeDueCountMediaUrlsAndSrsState() throws Exception {
        UUID collectionId = UUID.randomUUID();
        UUID cardId = UUID.randomUUID();
        UUID audioId = UUID.randomUUID();
        Instant now = Instant.now();

        when(collectionService.listCollections(learnerId)).thenReturn(List.of(
            new VocabularyCollection(collectionId, learnerId, "TOEIC", false, "AMBER_STAR", now, now, 12L, 3L)
        ));

        mvc.perform(get("/api/v1/vocabulary/collections"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].itemCount").value(12))
            .andExpect(jsonPath("$[0].dueCount").value(3));

        VocabularyCard card = new VocabularyCard(
            cardId, learnerId, null, "ENTRY:" + cardId, "budget", "noun",
            "ngân sách", null, null, null, null, null, null,
            null, null, null, audioId, null, "{}", now.plusSeconds(3600), 6.0, 4.0, 0, 3
        );
        when(collectionService.listItems(learnerId, collectionId, "", 0, 20)).thenReturn(
            new VocabularyCollectionRepository.CollectionItemPage(
                List.of(new VocabularyCollectionRepository.CollectionItemRow(card, now, List.of(collectionId))),
                0, 20, 1L, false
            )
        );

        mvc.perform(get("/api/v1/vocabulary/collections/{id}/items", collectionId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items[0].srsState").value("MASTERED"))
            .andExpect(jsonPath("$.items[0].audioUrl")
                .value("/api/v1/vocabulary/saved-items/" + cardId + "/media/" + audioId))
            .andExpect(jsonPath("$.items[0].imageUrl").doesNotExist());
    }
}
