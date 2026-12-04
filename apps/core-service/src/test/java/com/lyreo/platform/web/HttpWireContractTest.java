package com.lyreo.platform.web;

import static org.hamcrest.Matchers.nullValue;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.lyreo.ai.api.AiAdminController;
import com.lyreo.ai.application.admin.AiAdminService;
import com.lyreo.ai.application.admin.ProviderSummary;
import com.lyreo.ai.application.admin.RouteSummary;
import com.lyreo.contracts.errors.StateConflictException;
import com.lyreo.grammar.api.GrammarCatalogController;
import com.lyreo.grammar.application.PublishedGrammarCatalogs;
import com.lyreo.assessment.api.AssessmentSessions;
import com.lyreo.identity.application.AppUserProvisioningService;
import com.lyreo.identity.application.ProvisionedUser;
import com.lyreo.learner.api.LearnerController;
import com.lyreo.learner.application.LearnerProfileService;
import com.lyreo.learner.application.OnboardingService;
import com.lyreo.learner.domain.LearnerPreferences;
import com.lyreo.learner.domain.LearnerProfile;
import com.lyreo.lesson.api.AdminLessonController;
import com.lyreo.lesson.api.LessonPracticeController;
import com.lyreo.lesson.application.build.CreateLessonBuildService;
import com.lyreo.lesson.application.practice.DictationScoringPolicy;
import com.lyreo.lesson.application.practice.LearnerLessonService;
import com.lyreo.lesson.application.practice.LessonPracticeService;
import com.lyreo.lesson.application.port.LessonPreviewQuery;
import com.lyreo.lesson.application.preview.LessonPreviewService;
import com.lyreo.lesson.application.preview.LessonPreviewView;
import com.lyreo.lesson.domain.build.LessonBuildPlan;
import com.lyreo.lesson.domain.content.LessonSourceType;
import com.lyreo.lexicon.api.LexiconController;
import com.lyreo.lexicon.application.LexiconSearchService;
import com.lyreo.lexicon.domain.LexiconEntry;
import com.lyreo.lexicon.domain.LexiconSearchResult;
import com.lyreo.platform.jobs.application.BackgroundJobService;
import com.lyreo.platform.jobs.domain.BackgroundJob;
import com.lyreo.platform.jobs.domain.BackgroundJobStatus;
import com.lyreo.platform.observability.CorrelationIdFilter;
import com.lyreo.toeic.api.ToeicCatalogController;
import com.lyreo.toeic.application.PublishedToeicTests;
import com.lyreo.vocabulary.api.VocabularyController;
import com.lyreo.vocabulary.application.port.SpacedRepetitionScheduler;
import com.lyreo.vocabulary.application.VocabularyCommandService;
import com.lyreo.vocabulary.domain.VocabularyCard;
import io.swagger.v3.oas.models.media.Schema;
import com.lyreo.platform.bootstrap.OpenApiConfiguration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

/**
 * Focused contract tests asserting exact wire JSON shapes, field presence/absence,
 * and HTTP response status/header semantics across all Core HTTP controllers.
 */
class HttpWireContractTest {

    private CreateLessonBuildService lessonBuildService;
    private LessonPreviewQuery lessonPreviewQuery;
    private BackgroundJobService backgroundJobService;
    private LessonPreviewService lessonPreviewService;
    private LessonPracticeService lessonPracticeService;
    private LearnerLessonService learnerLessonService;
    private PublishedGrammarCatalogs grammarCatalogs;
    private PublishedToeicTests toeicTests;
    private VocabularyCommandService vocabularyCommandService;
    private AiAdminService aiAdminService;
    private AppUserProvisioningService provisioningService;
    private LearnerProfileService learnerProfileService;
    private OnboardingService onboardingService;
    private LexiconSearchService lexiconSearchService;

    private MockMvc lessonMvc;
    private MockMvc practiceMvc;
    private MockMvc grammarMvc;
    private MockMvc toeicMvc;
    private MockMvc vocabularyMvc;
    private MockMvc aiMvc;
    private MockMvc learnerMvc;
    private MockMvc lexiconMvc;
    private MockMvc jobMvc;

    private static final Jwt MOCK_JWT = Jwt.withTokenValue("mock.jwt.token")
        .header("alg", "none")
        .claim("sub", "keycloak-user-1")
        .claim("email", "test@lyreo.com")
        .build();

    @BeforeEach
    void setUp() {
        provisioningService = mock(AppUserProvisioningService.class);
        UUID learnerId = UUID.randomUUID();
        when(provisioningService.provision(any(), any()))
            .thenReturn(new ProvisionedUser(learnerId, "keycloak-user-1", "test@lyreo.com", Instant.now()));

        var jwtResolver = new org.springframework.web.method.support.HandlerMethodArgumentResolver() {
            @Override
            public boolean supportsParameter(org.springframework.core.MethodParameter parameter) {
                return parameter.getParameterType().equals(Jwt.class);
            }

            @Override
            public Object resolveArgument(
                org.springframework.core.MethodParameter parameter,
                org.springframework.web.method.support.ModelAndViewContainer mavContainer,
                org.springframework.web.context.request.NativeWebRequest webRequest,
                org.springframework.web.bind.support.WebDataBinderFactory binderFactory
            ) {
                return MOCK_JWT;
            }
        };

        // Lesson build & preview
        lessonBuildService = mock(CreateLessonBuildService.class);
        lessonPreviewQuery = mock(LessonPreviewQuery.class);
        backgroundJobService = mock(BackgroundJobService.class);
        lessonPreviewService = new LessonPreviewService(lessonPreviewQuery, backgroundJobService);
        lessonMvc = MockMvcBuilders.standaloneSetup(new AdminLessonController(lessonBuildService, lessonPreviewService))
            .setControllerAdvice(new ApiExceptionHandler())
            .addFilters(new CorrelationIdFilter())
            .build();

        // Lesson practice (dictation)
        lessonPracticeService = mock(LessonPracticeService.class);
        learnerLessonService = mock(LearnerLessonService.class);
        practiceMvc = MockMvcBuilders.standaloneSetup(new LessonPracticeController(
                lessonPracticeService,
                learnerLessonService,
                provisioningService
            ))
            .setCustomArgumentResolvers(jwtResolver)
            .setControllerAdvice(new ApiExceptionHandler())
            .addFilters(new CorrelationIdFilter())
            .build();

        // Published Grammar catalogs and pinned sessions
        grammarCatalogs = mock(PublishedGrammarCatalogs.class);
        grammarMvc = MockMvcBuilders.standaloneSetup(new GrammarCatalogController(grammarCatalogs, provisioningService))
            .setCustomArgumentResolvers(jwtResolver)
            .setControllerAdvice(new ApiExceptionHandler())
            .addFilters(new CorrelationIdFilter())
            .build();

        // TOEIC
        toeicTests = mock(PublishedToeicTests.class);
        toeicMvc = MockMvcBuilders.standaloneSetup(new ToeicCatalogController(toeicTests, provisioningService))
            .setCustomArgumentResolvers(jwtResolver)
            .setControllerAdvice(new ApiExceptionHandler())
            .addFilters(new CorrelationIdFilter())
            .build();

        // Vocabulary
        vocabularyCommandService = mock(VocabularyCommandService.class);
        vocabularyMvc = MockMvcBuilders.standaloneSetup(new VocabularyController(vocabularyCommandService, provisioningService))
            .setCustomArgumentResolvers(jwtResolver)
            .setControllerAdvice(new ApiExceptionHandler())
            .addFilters(new CorrelationIdFilter())
            .build();

        // AI Admin
        aiAdminService = mock(AiAdminService.class);
        aiMvc = MockMvcBuilders.standaloneSetup(new AiAdminController(aiAdminService))
            .setControllerAdvice(new ApiExceptionHandler())
            .addFilters(new CorrelationIdFilter())
            .build();

        // Learner
        learnerProfileService = mock(LearnerProfileService.class);
        onboardingService = mock(OnboardingService.class);
        learnerMvc = MockMvcBuilders.standaloneSetup(new LearnerController(provisioningService, learnerProfileService, onboardingService))
            .setCustomArgumentResolvers(jwtResolver)
            .setControllerAdvice(new ApiExceptionHandler())
            .addFilters(new CorrelationIdFilter())
            .build();

        // Lexicon
        lexiconSearchService = mock(LexiconSearchService.class);
        lexiconMvc = MockMvcBuilders.standaloneSetup(new LexiconController(lexiconSearchService, TestMappers.productionJsonMapper()))
            .setControllerAdvice(new ApiExceptionHandler())
            .addFilters(new CorrelationIdFilter())
            .build();

        // Jobs
        jobMvc = MockMvcBuilders.standaloneSetup(new JobController(backgroundJobService))
            .setControllerAdvice(new ApiExceptionHandler())
            .addFilters(new CorrelationIdFilter())
            .build();
    }

    @Test
    void removingProviderReturnsNoContentAndNormalizesCode() throws Exception {
        aiMvc.perform(delete("/api/v1/admin/ai/providers/groq"))
            .andExpect(status().isNoContent());
        org.mockito.Mockito.verify(aiAdminService).removeProvider("GROQ");
    }

    @Test
    void lessonBuildReturns202WithLocationAndOmitsInternalPlan() throws Exception {
        UUID lessonId = UUID.randomUUID();
        UUID jobId = UUID.randomUUID();
        when(lessonBuildService.create(any(), any(), any(), any()))
            .thenReturn(new CreateLessonBuildService.BuildAccepted(
                lessonId, jobId, new LessonBuildPlan(LessonSourceType.TEXT, List.of(), null)
            ));

        String requestBody = """
            {
                "title": "Business English Negotiation",
                "sourceType": "TEXT",
                "sourceText": "Today we discuss the terms of agreement."
            }
            """;

        lessonMvc.perform(post("/api/v1/admin/lessons/build")
                .contentType(MediaType.APPLICATION_JSON)
                .content(requestBody))
            .andExpect(status().isAccepted())
            .andExpect(header().string("Location", "/api/v1/jobs/" + jobId))
            .andExpect(jsonPath("$.lessonId").value(lessonId.toString()))
            .andExpect(jsonPath("$.jobId").value(jobId.toString()))
            .andExpect(jsonPath("$.plan").doesNotExist());
    }

    @Test
    void lessonPreviewReturnsExactPublicContract() throws Exception {
        UUID lessonId = UUID.randomUUID();
        UUID sentenceId = UUID.randomUUID();
        UUID jobId = UUID.randomUUID();
        Instant now = Instant.parse("2026-09-11T12:00:00Z");

        LessonPreviewView previewView = new LessonPreviewView(
            lessonId,
            "Preview Lesson",
            "TEXT",
            "Sample source text",
            "Ref-1",
            "audio/canonical.mp3",
            "READY",
            now,
            now,
            List.of(new LessonPreviewView.SentenceView(
                sentenceId,
                1,
                "Sentence text",
                100,
                500,
                "audio/clip.mp3",
                List.of(new LessonPreviewView.WordView(1, "Sentence", 100, 300)),
                List.of(new LessonPreviewView.AnnotationView("TRANSLATION", "Translation text", "ai", "openai", "gpt-4o", "VERIFIED", now))
            )),
            List.of(new LessonPreviewView.ActivityView(UUID.randomUUID(), "DICTATION", 1, true, "{}")),
            List.of(new LessonPreviewView.BuildJobView(jobId, now, null, null, null, null, null))
        );

        when(lessonPreviewQuery.find(lessonId)).thenReturn(Optional.of(previewView));
        when(backgroundJobService.findById(jobId)).thenReturn(Optional.of(new BackgroundJob(
            jobId, "LESSON_BUILD", "lesson", lessonId,
            BackgroundJobStatus.SUCCEEDED, 10, "DONE", 100,
            1, 3, null, null, null, null, null
        , null, java.time.Instant.EPOCH, null, null)));

        lessonMvc.perform(get("/api/v1/admin/lessons/" + lessonId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(lessonId.toString()))
            .andExpect(jsonPath("$.title").value("Preview Lesson"))
            .andExpect(jsonPath("$.source_type").value("TEXT"))
            .andExpect(jsonPath("$.source_text").value("Sample source text"))
            .andExpect(jsonPath("$.canonical_audio_object_key").value("audio/canonical.mp3"))
            .andExpect(jsonPath("$.sentences[0].id").value(sentenceId.toString()))
            .andExpect(jsonPath("$.sentences[0].audio_start_ms").value(100))
            .andExpect(jsonPath("$.sentences[0].words[0].surface_text").value("Sentence"))
            .andExpect(jsonPath("$.activities[0].activity_type").value("DICTATION"))
            .andExpect(jsonPath("$.buildJobs[0].job_id").value(jobId.toString()))
            .andExpect(jsonPath("$.buildJobs[0].status").value("SUCCEEDED"))
            .andExpect(jsonPath("$.buildJobs[0].current_step").value("DONE"))
            .andExpect(jsonPath("$.buildJobs[0].progress_percent").value(100));
    }

    @Test
    void lessonPreviewReturnsStoredErrorMessageWhenJobFailed() throws Exception {
        UUID lessonId = UUID.randomUUID();
        UUID jobId = UUID.randomUUID();
        Instant now = Instant.parse("2026-09-11T12:00:00Z");

        LessonPreviewView previewView = new LessonPreviewView(
            lessonId, "Failed Lesson", "TEXT", "Source", "Ref", null, "BUILD_FAILED", now, now,
            List.of(), List.of(),
            List.of(new LessonPreviewView.BuildJobView(jobId, now, null, null, null, null, null))
        );

        when(lessonPreviewQuery.find(lessonId)).thenReturn(Optional.of(previewView));
        when(backgroundJobService.findById(jobId)).thenReturn(Optional.of(new BackgroundJob(
            jobId, "LESSON_BUILD", "lesson", lessonId,
            BackgroundJobStatus.FAILED, 10, "GENERATE_TEXT", 30,
            3, 3, null, null, null, null, "AI provider rate limit exceeded: 429 Too Many Requests"
        , null, java.time.Instant.EPOCH, null, null)));

        lessonMvc.perform(get("/api/v1/admin/lessons/" + lessonId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(lessonId.toString()))
            .andExpect(jsonPath("$.buildJobs[0].job_id").value(jobId.toString()))
            .andExpect(jsonPath("$.buildJobs[0].status").value("FAILED"))
            .andExpect(jsonPath("$.buildJobs[0].current_step").value("GENERATE_TEXT"))
            .andExpect(jsonPath("$.buildJobs[0].error_message").value("AI provider rate limit exceeded: 429 Too Many Requests"));
    }

    @Test
    void dictationAttemptReturnsExactPublicContract() throws Exception {
        UUID attemptId = UUID.randomUUID();
        when(lessonPracticeService.submitDictation(any(), any(), any(), any(), eq("sample answer")))
            .thenReturn(new LessonPracticeService.DictationAttemptResult(
                attemptId,
                85,
                "sample expected text",
                List.of(new DictationScoringPolicy.TokenOperation("MATCH", "sample", "sample")),
                3,
                5,
                false,
                false
            ));

        UUID lessonId = UUID.randomUUID();
        UUID activityId = UUID.randomUUID();
        UUID sentenceId = UUID.randomUUID();
        var sentence = new LearnerLessonService.SentenceView(
            sentenceId,
            1,
            0L,
            1_000L,
            "sample expected text",
            "sample expected text",
            true,
            List.of(),
            List.of(),
            "bản dịch mẫu",
            "ˈsæmpəl",
            "US",
            "v1",
            List.of(),
            List.of(),
            List.of(),
            List.of(),
            85,
            85,
            null,
            List.of()
        );
        when(learnerLessonService.getActivity(
            any(),
            eq(lessonId),
            eq(activityId),
            eq("NONE"),
            org.mockito.ArgumentMatchers.isNull(),
            eq(List.of(sentenceId)),
            eq(false)
        )).thenReturn(new LearnerLessonService.ActivityView(
            lessonId,
            1L,
            null,
            null,
            null,
            true,
            null,
            "NONE",
            false,
            List.of(sentence)
        ));

        String body = """
            {
                "sentenceId": "%s",
                "answer": "sample answer"
            }
            """.formatted(sentenceId);

        practiceMvc.perform(post("/api/v1/lessons/%s/activities/%s/dictation/attempts".formatted(lessonId, activityId))
                .with(SecurityMockMvcRequestPostProcessors.jwt().jwt(MOCK_JWT))
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.attemptId").value(attemptId.toString()))
            .andExpect(jsonPath("$.serverScore").value(85))
            .andExpect(jsonPath("$.expectedText").value("sample expected text"))
            .andExpect(jsonPath("$.diff[0].operation").value("MATCH"))
            .andExpect(jsonPath("$.sentence.id").value(sentenceId.toString()))
            .andExpect(jsonPath("$.sentence.translation").value("bản dịch mẫu"))
            .andExpect(jsonPath("$.completedItems").value(3))
            .andExpect(jsonPath("$.totalItems").value(5))
            .andExpect(jsonPath("$.activityCompleted").value(false))
            .andExpect(jsonPath("$.lessonCompleted").value(false));
    }

    @Test
    void publishedCatalogsStartPinnedSessionsWithLocationAndNoAnswerKey() throws Exception {
        UUID catalogId = UUID.randomUUID();
        UUID grammarSessionId = UUID.randomUUID();
        UUID toeicSessionId = UUID.randomUUID();
        Instant created = Instant.parse("2026-11-18T00:00:00Z");
        var grammarSession = new AssessmentSessions.View(grammarSessionId, "grammar", catalogId,
            "PRACTICE", 1, "OPEN", created, created.plusSeconds(86400), "Grammar bank",
            List.of(), List.of(), java.util.Map.of(), null);
        var toeicSession = new AssessmentSessions.View(toeicSessionId, "toeic", catalogId,
            "FULL_TEST", 1, "OPEN", created, created.plusSeconds(86400), "TOEIC L&R",
            List.of(), List.of(), java.util.Map.of(), null);
        when(grammarCatalogs.start(any(), eq("bank"), eq(catalogId), eq(10), org.mockito.ArgumentMatchers.isNull()))
            .thenReturn(grammarSession);
        when(toeicTests.start(any(), eq(catalogId), eq("FULL_TEST"), org.mockito.ArgumentMatchers.isNull()))
            .thenReturn(toeicSession);

        grammarMvc.perform(post("/api/v1/grammar/catalogs/bank/" + catalogId + "/sessions")
                .contentType(MediaType.APPLICATION_JSON).content("{}"))
            .andExpect(status().isCreated())
            .andExpect(header().string("Location", "/api/v1/assessment-sessions/" + grammarSessionId))
            .andExpect(jsonPath("$.id").value(grammarSessionId.toString()))
            .andExpect(jsonPath("$.domain").value("grammar"))
            .andExpect(jsonPath("$.revision").value(1))
            .andExpect(jsonPath("$.correctAnswer").doesNotExist());
        toeicMvc.perform(post("/api/v1/toeic/catalog/" + catalogId + "/sessions")
                .contentType(MediaType.APPLICATION_JSON).content("{\"mode\":\"FULL_TEST\"}"))
            .andExpect(status().isCreated())
            .andExpect(header().string("Location", "/api/v1/assessment-sessions/" + toeicSessionId))
            .andExpect(jsonPath("$.id").value(toeicSessionId.toString()))
            .andExpect(jsonPath("$.domain").value("toeic"))
            .andExpect(jsonPath("$.mode").value("FULL_TEST"))
            .andExpect(jsonPath("$.correctAnswer").doesNotExist());
    }

    @Test
    void vocabularyDueAndReviewReturnExactContract() throws Exception {
        UUID cardId = UUID.randomUUID();
        UUID learnerId = UUID.randomUUID();
        UUID lexiconId = UUID.randomUUID();
        Instant nextReview = Instant.parse("2026-09-12T10:00:00Z");

        when(vocabularyCommandService.duePage(any(), anyInt(), anyInt()))
            .thenReturn(new VocabularyCommandService.DuePage(
                List.of(new VocabularyCard(
                    cardId, learnerId, lexiconId, "LESSON", UUID.randomUUID(),
                    nextReview, 2.5, 3.0, 0, 1
                )),
                1L,
                0,
                20,
                false
            ));

        vocabularyMvc.perform(get("/api/v1/vocabulary/due")
                .with(SecurityMockMvcRequestPostProcessors.jwt().jwt(MOCK_JWT)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.total").value(1))
            .andExpect(jsonPath("$.hasMore").value(false))
            .andExpect(jsonPath("$.items[0].id").value(cardId.toString()))
            .andExpect(jsonPath("$.items[0].learnerId").value(learnerId.toString()))
            .andExpect(jsonPath("$.items[0].headwordId").value(lexiconId.toString()))
            .andExpect(jsonPath("$.items[0].sourceContextType").value("LESSON"))
            .andExpect(jsonPath("$.items[0].nextReviewAt").value("2026-09-12T10:00:00Z"))
            .andExpect(jsonPath("$.items[0].stability").value(2.5))
            .andExpect(jsonPath("$.items[0].difficulty").value(3.0))
            .andExpect(jsonPath("$.items[0].lapseCount").value(0))
            .andExpect(jsonPath("$.items[0].reviewCount").value(1));

        when(vocabularyCommandService.review(any(), eq(cardId), any()))
            .thenReturn(new SpacedRepetitionScheduler.ScheduleResult(nextReview, 2.7, 2.9));

        vocabularyMvc.perform(post("/api/v1/vocabulary/cards/%s/review".formatted(cardId))
                .with(SecurityMockMvcRequestPostProcessors.jwt().jwt(MOCK_JWT))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"rating\": \"GOOD\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.cardId").value(cardId.toString()))
            .andExpect(jsonPath("$.nextReviewAt").value("2026-09-12T10:00:00Z"))
            .andExpect(jsonPath("$.stability").value(2.7))
            .andExpect(jsonPath("$.difficulty").value(2.9));
    }

    @Test
    void aiProvidersAndRoutesRetainIntendedWireKeys() throws Exception {
        UUID providerId = UUID.randomUUID();
        when(aiAdminService.providers()).thenReturn(List.of(
            new ProviderSummary(
                providerId, "OPENAI", "OpenAI Official", "https://api.openai.com/v1",
                true, "HEALTHY", "4821", true
            )
        ));

        aiMvc.perform(get("/api/v1/admin/ai/providers"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].id").value(providerId.toString()))
            .andExpect(jsonPath("$[0].code").value("OPENAI"))
            .andExpect(jsonPath("$[0].display_name").value("OpenAI Official"))
            .andExpect(jsonPath("$[0].base_url").value("https://api.openai.com/v1"))
            .andExpect(jsonPath("$[0].enabled").value(true))
            .andExpect(jsonPath("$[0].connection_status").value("HEALTHY"))
            .andExpect(jsonPath("$[0].key_last4").value("4821"))
            .andExpect(jsonPath("$[0].configured").value(true));

        UUID routeId = UUID.randomUUID();
        when(aiAdminService.routes()).thenReturn(List.of(
            new RouteSummary(
                routeId, "LESSON_TEXT_GENERATION", "OPENAI", "gpt-4o", 1, false, true
            )
        ));

        aiMvc.perform(get("/api/v1/admin/ai/routes"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].id").value(routeId.toString()))
            .andExpect(jsonPath("$[0].capability").value("LESSON_TEXT_GENERATION"))
            .andExpect(jsonPath("$[0].provider").value("OPENAI"))
            .andExpect(jsonPath("$[0].model").value("gpt-4o"))
            .andExpect(jsonPath("$[0].priority").value(1))
            .andExpect(jsonPath("$[0].is_fallback").value(false))
            .andExpect(jsonPath("$[0].enabled").value(true))
            .andExpect(jsonPath("$[0].config_json").doesNotExist());
    }

    @Test
    void learnerCannotPatchProfileBeforeOnboarding() throws Exception {
        UUID learnerId = UUID.randomUUID();
        when(provisioningService.provision(any(), any()))
            .thenReturn(new ProvisionedUser(learnerId, "new-learner", "new@example.test", Instant.now()));
        when(learnerProfileService.patchProfile(eq(learnerId), any()))
            .thenThrow(new StateConflictException("Complete onboarding before editing the profile"));
        learnerMvc.perform(patch("/api/v1/learner/profile")
                .with(SecurityMockMvcRequestPostProcessors.jwt().jwt(MOCK_JWT))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"displayName":"New learner"}
                    """))
            .andExpect(status().isConflict());
    }

    @Test
    void learnerOnboardingRejectsAnInvalidGoalOrNonIntegerDuration() throws Exception {
        for (String body : List.of(
            """
                {"goal":"MISSING","currentLevel":"B2","dailyMinutes":15}
                """,
            """
                {"goal":0,"currentLevel":"B2","dailyMinutes":15}
                """,
            """
                {"goal":"WORK","currentLevel":"B2","dailyMinutes":15.5}
                """
        )) {
            learnerMvc.perform(put("/api/v1/learner/onboarding")
                    .with(SecurityMockMvcRequestPostProcessors.jwt().jwt(MOCK_JWT))
                    .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest());
        }
    }

    @Test
    void learnerProfileAndPreferencesReturnExactWireShape() throws Exception {
        UUID learnerId = UUID.randomUUID();
        when(provisioningService.provision(any(), any()))
            .thenReturn(new ProvisionedUser(learnerId, "keycloak-user-1", "test@lyreo.com", Instant.now()));

        LearnerPreferences prefs = LearnerPreferences.defaults();
        when(learnerProfileService.findByLearnerId(learnerId)).thenReturn(Optional.of(
            new LearnerProfile(learnerId, "Jane Doe", "B1", "Career", 20, "SPEAKING", prefs, Instant.now(), null, null)
        ));
        when(learnerProfileService.findPreferences(learnerId)).thenReturn(prefs);

        learnerMvc.perform(get("/api/v1/learner/profile")
                .with(SecurityMockMvcRequestPostProcessors.jwt().jwt(MOCK_JWT)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.userId").value(learnerId.toString()))
            .andExpect(jsonPath("$.onboarded").value(true))
            .andExpect(jsonPath("$.profile.learnerId").value(learnerId.toString()))
            .andExpect(jsonPath("$.profile.displayName").value("Jane Doe"))
            .andExpect(jsonPath("$.profile.currentLevel").value("B1"))
            .andExpect(jsonPath("$.profile.goal").value("Career"))
            .andExpect(jsonPath("$.profile.dailyMinutes").value(20))
            .andExpect(jsonPath("$.profile.focusArea").value("SPEAKING"))
            .andExpect(jsonPath("$.profile.preferences.preferredAccent").value("US"))
            .andExpect(jsonPath("$.profile.preferences.defaultPlaybackSpeed").value(1.0))
            .andExpect(jsonPath("$.profile.starterSuggestion.difficulty").value("INTERMEDIATE"));

        learnerMvc.perform(get("/api/v1/learner/preferences")
                .with(SecurityMockMvcRequestPostProcessors.jwt().jwt(MOCK_JWT)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.preferredAccent").value("US"))
            .andExpect(jsonPath("$.translation").value("AFTER_ATTEMPT"))
            .andExpect(jsonPath("$.sentenceIpa").value("TAP_TO_SHOW"))
            .andExpect(jsonPath("$.vocabularyNotes").value("AFTER_ATTEMPT"))
            .andExpect(jsonPath("$.grammarNotes").value("AFTER_ATTEMPT"))
            .andExpect(jsonPath("$.thoughtGroups").value(true))
            .andExpect(jsonPath("$.karaokeHighlighting").value(true))
            .andExpect(jsonPath("$.properNounHints").value(true))
            .andExpect(jsonPath("$.defaultPlaybackSpeed").value(1.0));
    }

    @Test
    void lexiconDetailAndSearchReturnExactWireShape() throws Exception {
        UUID entryId = UUID.randomUUID();
        UUID senseId = UUID.randomUUID();
        UUID secondSenseId = UUID.randomUUID();
        UUID headwordId = UUID.randomUUID();
        UUID itemId = UUID.randomUUID();
        UUID secondItemId = UUID.randomUUID();

        LexiconEntry entry = new LexiconEntry(
            entryId,
            headwordId,
            "resilient",
            "resilient",
            LexiconEntry.EntryType.WORD,
            "en",
            "{}",
            "CC BY-SA",
            List.of(
                new LexiconEntry.LexiconItem(itemId, "adjective", "Adjective", null, null, 1),
                new LexiconEntry.LexiconItem(secondItemId, "noun", "Noun", 2, "From Latin", 2)
            ),
            List.of(new LexiconEntry.LexiconForm(
                UUID.randomUUID(), secondItemId, "resiliences", "resiliences", "[\"plural\"]"
            )),
            List.of(
                new LexiconEntry.LexiconSense(
                    senseId,
                    itemId,
                    1,
                    "adjective",
                    "Able to withstand or recover quickly from difficult conditions.",
                    "kiên cường",
                    LexiconEntry.TranslationStatus.AVAILABLE,
                    "[\"able to recover\"]",
                    """
                    [{"text":"A resilient learner keeps practicing.","ref":null,"type":"example",
                      "extra":{"labels":["quoted","Tiếng Việt"],"verified":false}}]
                    """,
                    "[\"figurative\"]",
                    "able to recover quickly"
                ),
                new LexiconEntry.LexiconSense(
                    secondSenseId,
                    secondItemId,
                    1,
                    "noun",
                    "The ability to recover.",
                    null,
                    LexiconEntry.TranslationStatus.MISSING,
                    "[\"ability to recover\"]",
                    "[]",
                    "[]",
                    null
                )
            ),
            List.of(new LexiconEntry.Pronunciation(
                UUID.randomUUID(),
                secondItemId,
                "US",
                "/rɪˈzɪl.jənt/",
                "resilient.mp3",
                null,
                "https://audio.example.com/resilient.mp3",
                "audio/lexicon/resilient_us.mp3",
                "[\"regional\"]"
            )),
            List.of(
                new LexiconEntry.LexiconTranslation(
                    UUID.randomUUID(), itemId, senseId, "kiên cường", "enwiktionary", "item",
                    "able to recover quickly", "QUALIFIER_MATCH", null, "[\"informal\"]", null
                ),
                new LexiconEntry.LexiconTranslation(
                    UUID.randomUUID(), itemId, null, "bền bỉ", "enwiktionary", "item", null,
                    "ITEM_CANDIDATE", "NO_SENSE_QUALIFIER", "[]", null
                ),
                new LexiconEntry.LexiconTranslation(
                    UUID.randomUUID(), null, null, "khả năng phục hồi", "viwiktionary",
                    "viwiktionary_gloss", null, "ENTRY_CANDIDATE",
                    "AUXILIARY_VIWIKTIONARY_GLOSS", "[]", "noun"
                )
            )
        );

        when(lexiconSearchService.findById(entryId)).thenReturn(Optional.of(entry));
        when(lexiconSearchService.search("resilient", 20)).thenReturn(new LexiconSearchResult(
            List.of(new LexiconSearchResult.Hit(entryId, "resilient", LexiconEntry.EntryType.WORD,
                List.of("adjective"), LexiconSearchResult.MatchType.EXACT_HEADWORD, "resilient")),
            false, "{}", "CC BY-SA"));

        lexiconMvc.perform(get("/api/v1/lexicon/" + entryId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(entryId.toString()))
            .andExpect(jsonPath("$.headwordId").value(headwordId.toString()))
            .andExpect(jsonPath("$.canonicalForm").value("resilient"))
            .andExpect(jsonPath("$.normalizedForm").value("resilient"))
            .andExpect(jsonPath("$.type").value("WORD"))
            .andExpect(jsonPath("$.language").value("en"))
            .andExpect(jsonPath("$.licenseText").value("CC BY-SA"))
            .andExpect(jsonPath("$.items[0].id").value(itemId.toString()))
            .andExpect(jsonPath("$.items[1].id").value(secondItemId.toString()))
            .andExpect(jsonPath("$.items[1].orderIndex").value(2))
            .andExpect(jsonPath("$.forms[0].itemId").value(secondItemId.toString()))
            .andExpect(jsonPath("$.forms[0].tags").isArray())
            .andExpect(jsonPath("$.forms[0].tags[0]").value("plural"))
            .andExpect(jsonPath("$.forms[0].tagsJson").doesNotExist())
            .andExpect(jsonPath("$.senses[0].id").value(senseId.toString()))
            .andExpect(jsonPath("$.senses[0].itemId").value(itemId.toString()))
            .andExpect(jsonPath("$.senses[0].partOfSpeech").value("adjective"))
            .andExpect(jsonPath("$.senses[0].definitionEn").value("Able to withstand or recover quickly from difficult conditions."))
            .andExpect(jsonPath("$.senses[0].translationVi").value("kiên cường"))
            .andExpect(jsonPath("$.senses[0].translationStatus").value("AVAILABLE"))
            .andExpect(jsonPath("$.senses[0].rawGlosses").isArray())
            .andExpect(jsonPath("$.senses[0].rawGlosses[0]").value("able to recover"))
            .andExpect(jsonPath("$.senses[0].examples").isArray())
            .andExpect(jsonPath("$.senses[0].examples[0]").isMap())
            .andExpect(jsonPath("$.senses[0].examples[0].text").value("A resilient learner keeps practicing."))
            .andExpect(jsonPath("$.senses[0].examples[0].ref").value(nullValue()))
            .andExpect(jsonPath("$.senses[0].examples[0].type").value("example"))
            .andExpect(jsonPath("$.senses[0].examples[0].extra.labels[1]").value("Tiếng Việt"))
            .andExpect(jsonPath("$.senses[0].examples[0].extra.verified").value(false))
            .andExpect(jsonPath("$.senses[0].tags").isArray())
            .andExpect(jsonPath("$.senses[0].tags[0]").value("figurative"))
            .andExpect(jsonPath("$.senses[0].rawGlossesJson").doesNotExist())
            .andExpect(jsonPath("$.senses[0].examplesJson").doesNotExist())
            .andExpect(jsonPath("$.senses[0].tagsJson").doesNotExist())
            .andExpect(jsonPath("$.senses[0].matchedQualifier").value("able to recover quickly"))
            .andExpect(jsonPath("$.senses[1].itemId").value(secondItemId.toString()))
            .andExpect(jsonPath("$.senses[1].translationVi").value(nullValue()))
            .andExpect(jsonPath("$.senses[1].translationStatus").value("MISSING"))
            .andExpect(jsonPath("$.pronunciations[0].accent").value("US"))
            .andExpect(jsonPath("$.pronunciations[0].ipa").value("/rɪˈzɪl.jənt/"))
            .andExpect(jsonPath("$.pronunciations[0].itemId").value(secondItemId.toString()))
            .andExpect(jsonPath("$.pronunciations[0].tags").isArray())
            .andExpect(jsonPath("$.pronunciations[0].tags[0]").value("regional"))
            .andExpect(jsonPath("$.pronunciations[0].tagsJson").doesNotExist())
            .andExpect(jsonPath("$.pronunciations[0].cachedAudioObjectKey").doesNotExist())
            .andExpect(jsonPath("$.translations[0].tags").isArray())
            .andExpect(jsonPath("$.translations[0].tags[0]").value("informal"))
            .andExpect(jsonPath("$.translations[0].tagsJson").doesNotExist())
            .andExpect(jsonPath("$.translations[1].tags").isEmpty())
            .andExpect(jsonPath("$.senses[1].examples").isEmpty())
            .andExpect(jsonPath("$.senses[1].tags").isEmpty())
            .andExpect(jsonPath("$.sourceMetadataJson").value("{}"))
            .andExpect(jsonPath("$.translations[0].senseId").value(senseId.toString()))
            .andExpect(jsonPath("$.translations[0].itemId").value(itemId.toString()))
            .andExpect(jsonPath("$.translations[0].linkStatus").value("QUALIFIER_MATCH"))
            .andExpect(jsonPath("$.translations[0].source").value("enwiktionary"))
            .andExpect(jsonPath("$.translations[0].sourceScope").value("item"))
            .andExpect(jsonPath("$.translations[0].sourcePos").value(nullValue()))
            .andExpect(jsonPath("$.translations[0].sourceSenseQualifier").value("able to recover quickly"))
            .andExpect(jsonPath("$.translations[1].senseId").value(nullValue()))
            .andExpect(jsonPath("$.translations[1].itemId").value(itemId.toString()))
            .andExpect(jsonPath("$.translations[1].linkStatus").value("ITEM_CANDIDATE"))
            .andExpect(jsonPath("$.translations[2].senseId").value(nullValue()))
            .andExpect(jsonPath("$.translations[2].itemId").value(nullValue()))
            .andExpect(jsonPath("$.translations[2].linkStatus").value("ENTRY_CANDIDATE"))
            .andExpect(jsonPath("$.translations[2].source").value("viwiktionary"))
            .andExpect(jsonPath("$.translations[2].sourceScope").value("viwiktionary_gloss"))
            .andExpect(jsonPath("$.translations[2].sourcePos").value("noun"))
            .andExpect(jsonPath("$.translations[2].sourceContext").doesNotExist())
            .andExpect(jsonPath("$.translations[2].record_line").doesNotExist());

        lexiconMvc.perform(get("/api/v1/lexicon/search").param("q", "resilient"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.results[0].entryId").value(entryId.toString()))
            .andExpect(jsonPath("$.results[0].headword").value("resilient"))
            .andExpect(jsonPath("$.results[0].partsOfSpeech[0]").value("adjective"))
            .andExpect(jsonPath("$.results[0].matchType").value("EXACT_HEADWORD"))
            .andExpect(jsonPath("$.results[0].matchedText").value("resilient"))
            .andExpect(jsonPath("$.results[0].senses").doesNotExist())
            .andExpect(jsonPath("$.results[0].forms").doesNotExist())
            .andExpect(jsonPath("$.results[0].pronunciations").doesNotExist())
            .andExpect(jsonPath("$.results[0].translations").doesNotExist())
            .andExpect(jsonPath("$.results[0].translationVi").doesNotExist())
            .andExpect(jsonPath("$.results[0].pronunciationPreview").doesNotExist())
            .andExpect(jsonPath("$.results[0].translationPreview").doesNotExist())
            .andExpect(jsonPath("$.results[0].sourceMetadataJson").doesNotExist())
            .andExpect(jsonPath("$.results[0].licenseText").doesNotExist())
            .andExpect(jsonPath("$.sourceMetadataJson").value("{}"))
            .andExpect(jsonPath("$.hasMore").value(false))
            .andExpect(jsonPath("$.licenseText").value("CC BY-SA"));
    }

    @Test
    void lexiconDetailSchemaDescribesJsonArraysWithoutParserInternals() {
        var schemas = io.swagger.v3.core.converter.ModelConverters.getInstance()
            .readAll(LexiconController.LexiconEntryResponse.class);
        var openApi = new io.swagger.v3.oas.models.OpenAPI()
            .components(new io.swagger.v3.oas.models.Components().schemas(new java.util.LinkedHashMap<>(schemas)));
        new OpenApiConfiguration().lyreoOpenApiCustomizer().customise(openApi);
        Schema<?> senseSchema = schemas.get("SenseResponse");
        var senseProperties = senseSchema.getProperties();
        var examples = senseProperties.get("examples");
        assertThat(examples.getType()).isEqualTo("array");
        assertThat(examples.getItems().getType()).isEqualTo("object");
        assertThat(examples.getItems().getAdditionalProperties()).isEqualTo(Boolean.TRUE);
        assertThat(schemas).doesNotContainKey("JsonNode");
        assertThat(senseProperties).doesNotContainKeys("examplesJson", "rawGlossesJson", "tagsJson");
        for (String response : List.of("FormResponse", "SenseResponse", "PronunciationResponse", "TranslationResponse")) {
            Schema<?> responseSchema = schemas.get(response);
            var tags = responseSchema.getProperties().get("tags");
            assertThat(tags.getType()).isEqualTo("array");
            assertThat(tags.getItems().getType()).isEqualTo("string");
            assertThat(responseSchema.getProperties()).doesNotContainKey("tagsJson");
        }
        assertThat(senseProperties.get("rawGlosses").getItems().getType()).isEqualTo("string");
        Schema<?> translationSchema = schemas.get("TranslationResponse");
        var translationProperties = translationSchema.getProperties();
        assertThat(translationProperties.get("sourcePos").getType()).isEqualTo("string");
        assertThat(translationProperties.get("sourcePos").getNullable()).isTrue();
        assertThat(translationProperties.keySet()).containsExactlyInAnyOrder("id", "itemId", "senseId",
            "wordVi", "source", "sourceScope", "sourceSenseQualifier", "linkStatus", "unlinkedReason",
            "tags", "sourcePos");
    }

    @Test
    void lexiconMalformedCanonicalJsonReturnsSafeServerError() throws Exception {
        UUID id = UUID.randomUUID();
        var entry = new LexiconEntry(id, UUID.randomUUID(), "bank", "bank",
            LexiconEntry.EntryType.WORD, "en", "{}", "CC BY-SA", List.of(),
            List.of(new LexiconEntry.LexiconForm(UUID.randomUUID(), null, "banks", "banks",
                "[invalid-canonical-data]")), List.of(), List.of(), List.of());
        when(lexiconSearchService.findById(id)).thenReturn(Optional.of(entry));
        lexiconMvc.perform(get("/api/v1/lexicon/" + id))
            .andExpect(status().isInternalServerError())
            .andExpect(header().string("Content-Type", "application/problem+json"))
            .andExpect(jsonPath("$.code").value("INTERNAL_ERROR"))
            .andExpect(jsonPath("$.detail").value("An unexpected server error occurred."))
            .andExpect(jsonPath("$.forms").doesNotExist())
            .andExpect(jsonPath("$.stackTrace").doesNotExist());
    }

    @Test
    void standaloneJobReturnsExactWireShape() throws Exception {
        UUID jobId = UUID.randomUUID();
        when(backgroundJobService.findById(jobId)).thenReturn(Optional.of(new BackgroundJob(
            jobId, "LESSON_BUILD", "lesson", UUID.randomUUID(),
            BackgroundJobStatus.RUNNING, 10, "GENERATE_TEXT", 45,
            1, 3, null, "worker-1", Instant.now().plusSeconds(60), null, null
        , null, java.time.Instant.EPOCH, null, null)));

        jobMvc.perform(get("/api/v1/jobs/" + jobId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(jobId.toString()))
            .andExpect(jsonPath("$.jobType").value("LESSON_BUILD"))
            .andExpect(jsonPath("$.status").value("RUNNING"))
            .andExpect(jsonPath("$.currentStep").value("GENERATE_TEXT"))
            .andExpect(jsonPath("$.progressPercent").value(45))
            .andExpect(jsonPath("$.attemptCount").value(1))
            .andExpect(jsonPath("$.maxAttempts").value(3));
    }
}
