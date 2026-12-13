package com.lyreo.curriculum;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.lyreo.contracts.errors.RequestValidationException;
import com.lyreo.contracts.errors.ResourceNotFoundException;
import com.lyreo.contracts.errors.StateConflictException;
import com.lyreo.contracts.grammar.GrammarSessionCompletedEvent;
import com.lyreo.contracts.lesson.CurriculumWatchReplayedEvent;
import com.lyreo.contracts.lesson.LessonActivityCompletedEvent;
import com.lyreo.contracts.lesson.LessonCompletedEvent;
import com.lyreo.contracts.lesson.LessonSentenceProgressEvent;
import com.lyreo.contracts.toeic.ToeicAttemptCompletedEvent;
import com.lyreo.contracts.vocabulary.VocabularyUnitCompletedEvent;
import com.lyreo.curriculum.application.CurriculumCompletionListener;
import com.lyreo.curriculum.domain.CurriculumItem.ContentType;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.persistence.autoconfigure.EntityScan;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.WebApplicationContext;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(classes = CurriculumUnlockIT.TestConfig.class)
class CurriculumUnlockIT {

    @ServiceConnection
    static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:18.6-alpine");

    static {
        postgres.start();
    }

    @DynamicPropertySource
    static void flywayLocation(DynamicPropertyRegistry registry) {
        Path migrations = Path.of("../../apps/core-service/src/main/resources/db/migration")
            .toAbsolutePath()
            .normalize();
        registry.add("spring.flyway.locations", () -> "filesystem:" + migrations);
    }

    @Configuration(proxyBeanMethods = false)
    @EnableAutoConfiguration
    @EnableMethodSecurity
    @EnableJpaRepositories(basePackages = "com.lyreo.identity")
    @EntityScan(basePackages = "com.lyreo.identity")
    @ComponentScan(basePackages = {
        "com.lyreo.curriculum",
        "com.lyreo.identity",
        "com.lyreo.platform.config"
    })
    static class TestConfig {
        @Bean
        SecurityFilterChain testSecurity(HttpSecurity http) throws Exception {
            return http
                .csrf(csrf -> csrf.disable())
                .authorizeHttpRequests(auth -> auth
                    .requestMatchers("/api/v1/admin/**").hasRole("ADMIN")
                    .anyRequest().authenticated()
                )
                .build();
        }

        @RestControllerAdvice
        static class TestErrors {
            @ExceptionHandler(ResourceNotFoundException.class)
            ResponseEntity<Map<String, String>> notFound(ResourceNotFoundException ex) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("detail", ex.getMessage()));
            }

            @ExceptionHandler(StateConflictException.class)
            ResponseEntity<Map<String, String>> conflict(StateConflictException ex) {
                return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("detail", ex.getMessage()));
            }

            @ExceptionHandler(RequestValidationException.class)
            ResponseEntity<Map<String, String>> badRequest(RequestValidationException ex) {
                return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("detail", ex.getMessage()));
            }
        }
    }

    @Autowired
    private WebApplicationContext context;

    @Autowired
    private CurriculumCompletionListener listener;

    @Autowired
    private ApplicationEventPublisher events;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private ObjectMapper mapper;

    private MockMvc mvc;

    @BeforeEach
    void setupMvc() {
        mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
    }

    @Test
    void advancesAllFiveItemTypesOnlyWithMatchingEvidenceAfterUnlock() throws Exception {
        UUID lessonId = UUID.randomUUID();
        UUID sentenceId = UUID.randomUUID();
        UUID unitId = UUID.randomUUID();
        UUID wordId = UUID.randomUUID();
        UUID grammarId = UUID.randomUUID();
        UUID subtopicId = UUID.randomUUID();
        UUID toeicId = UUID.randomUUID();
        var admin = auth("cur-loop-admin-" + UUID.randomUUID(), "ADMIN");
        String learnerSubject = "cur-loop-learner-" + UUID.randomUUID();
        var learner = auth(learnerSubject, "LEARNER");
        var sections = List.of(Map.of("title", "Study", "position", 1, "items", List.of(
            loopItem(1, "VOCABULARY_REVIEW", unitId, Map.of("entryIds", List.of(wordId))),
            loopItem(2, "LESSON", lessonId, Map.of("activityType", "WATCH", "sentenceIds", List.of(sentenceId))),
            loopItem(3, "GRAMMAR_PRACTICE", grammarId, Map.of("subtopicIds", List.of(subtopicId), "questionCount", 5)),
            loopItem(4, "TOEIC_DRILL", toeicId, Map.of("parts", List.of(3), "questionCount", 5)),
            loopItem(5, "TOEIC_TEST", toeicId, Map.of("parts", List.of(3), "questionCount", 5))
        )));
        var created = mvc.perform(post("/api/v1/admin/curriculum/paths").with(admin)
                .contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("code", "loop-" + UUID.randomUUID(),
                    "name", "Five types", "level", "B1", "status", "PUBLISHED", "sections", sections))))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        UUID pathId = UUID.fromString(mapper.readTree(created).path("id").asString());
        var enrolled = mvc.perform(post("/api/v1/curriculum/paths/{id}/enroll", pathId).with(learner))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        UUID watchItem = UUID.fromString(mapper.readTree(enrolled).path("sections").get(0).path("items").get(1).path("id").asString());
        UUID learnerId = jdbc.queryForObject("SELECT id FROM app_user WHERE keycloak_subject = ?", UUID.class, learnerSubject);
        var earlyWatch = new LessonActivityCompletedEvent(
            UUID.randomUUID(), learnerId, lessonId, UUID.randomUUID(), "WATCH", 100, Instant.now(), List.of(sentenceId)
        );
        listener.onLessonActivityCompleted(earlyWatch);
        events.publishEvent(new CurriculumWatchReplayedEvent(learnerId, lessonId, watchItem, List.of(sentenceId)));
        expectNext(learner, "VOCABULARY_REVIEW");

        listener.onVocabularyUnitCompleted(new VocabularyUnitCompletedEvent(
            UUID.randomUUID(), learnerId, UUID.randomUUID(), null, 1, 1, Instant.now(), List.of(wordId)
        ));
        expectNext(learner, "VOCABULARY_REVIEW");
        listener.onVocabularyUnitCompleted(new VocabularyUnitCompletedEvent(
            UUID.randomUUID(), learnerId, UUID.randomUUID(), unitId, 1, 1, Instant.now(), List.of(wordId)
        ));
        listener.onLessonActivityCompleted(earlyWatch);
        events.publishEvent(new CurriculumWatchReplayedEvent(learnerId, lessonId, watchItem, List.of()));
        expectNext(learner, "LESSON");
        events.publishEvent(new CurriculumWatchReplayedEvent(learnerId, lessonId, watchItem, List.of(sentenceId)));
        events.publishEvent(new CurriculumWatchReplayedEvent(learnerId, lessonId, watchItem, List.of(sentenceId)));
        expectNext(learner, "GRAMMAR_PRACTICE");

        listener.onGrammarSessionCompleted(new GrammarSessionCompletedEvent(
            UUID.randomUUID(), learnerId, grammarId, "TOPIC", 4, 4, Instant.now(), grammarId, List.of(subtopicId)
        ));
        expectNext(learner, "GRAMMAR_PRACTICE");
        listener.onGrammarSessionCompleted(new GrammarSessionCompletedEvent(
            UUID.randomUUID(), learnerId, grammarId, "TOPIC", 5, 5, Instant.now(), grammarId, List.of(subtopicId)
        ));
        expectNext(learner, "TOEIC_DRILL");

        var earlyFullTest = toeicFact(learnerId, toeicId, "FULL_TEST", 3);
        listener.onToeicCompleted(earlyFullTest);
        listener.onToeicCompleted(toeicFact(learnerId, toeicId, "DRILL", 4));
        expectNext(learner, "TOEIC_DRILL");
        listener.onToeicCompleted(toeicFact(learnerId, toeicId, "DRILL", 3));
        listener.onToeicCompleted(earlyFullTest);
        expectNext(learner, "TOEIC_TEST");
        listener.onToeicCompleted(toeicFact(learnerId, toeicId, "FULL_TEST", 3));
        mvc.perform(get("/api/v1/curriculum/paths/{id}", pathId).with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.enrollmentStatus").value("COMPLETED"))
            .andExpect(jsonPath("$.completedRequiredItems").value(5));
    }

    private static Map<String, Object> loopItem(int position, String type, UUID reference, Map<String, Object> config) {
        return Map.of("position", position, "contentType", type, "contentReferenceId", reference,
            "required", true, "config", config);
    }

    private void expectNext(RequestPostProcessor learner, String type) throws Exception {
        mvc.perform(get("/api/v1/curriculum/continue").with(learner))
            .andExpect(status().isOk()).andExpect(jsonPath("$.contentType").value(type));
    }

    private static ToeicAttemptCompletedEvent toeicFact(UUID learner, UUID catalog, String mode, int part) {
        return new ToeicAttemptCompletedEvent(learner, UUID.randomUUID(), catalog, mode, 5, 5, 0, 0,
            null, null, Instant.now(), List.of(new ToeicAttemptCompletedEvent.PartResult(part, 5, 5)));
    }

    @Test
    void enforcesEnrollmentPublishedStatusSequentialAndOptionalUnlockAndDeduplication() throws Exception {
        UUID lessonId = UUID.randomUUID();
        UUID optionalVocabUnitId = UUID.randomUUID();
        UUID grammarCatalogId = UUID.randomUUID();
        UUID toeicDrillCatalogId = UUID.randomUUID();

        var admin = auth("cur-admin-" + UUID.randomUUID(), "ADMIN");
        var learner = auth("cur-learner-" + UUID.randomUUID(), "LEARNER");

        String createPath1 = mapper.writeValueAsString(Map.of(
            "code", "path-1-" + UUID.randomUUID(),
            "name", "Foundation Path",
            "level", "B1",
            "description", "Core English path",
            "status", "DRAFT",
            "sections", List.of(
                Map.of(
                    "title", "Section 1",
                    "position", 1,
                    "items", List.of(
                        Map.of("position", 1, "contentType", "LESSON", "contentReferenceId", lessonId, "required", true),
                        Map.of("position", 2, "contentType", "VOCABULARY_REVIEW", "contentReferenceId", optionalVocabUnitId, "required", false),
                        Map.of("position", 3, "contentType", "GRAMMAR_PRACTICE", "contentReferenceId", grammarCatalogId, "required", true)
                    )
                ),
                Map.of(
                    "title", "Section 2",
                    "position", 2,
                    "items", List.of(
                        Map.of("position", 1, "contentType", "TOEIC_DRILL", "contentReferenceId", toeicDrillCatalogId, "required", true)
                    )
                )
            )
        ));

        String path1Json = mvc.perform(post("/api/v1/admin/curriculum/paths")
                .with(admin)
                .contentType(MediaType.APPLICATION_JSON)
                .content(createPath1))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.status").value("DRAFT"))
            .andReturn()
            .getResponse()
            .getContentAsString();
        UUID path1Id = UUID.fromString(mapper.readTree(path1Json).get("id").asString());

        // Second published path referencing the same lessonId, but learner never enrolls in it
        String createPath2 = mapper.writeValueAsString(Map.of(
            "code", "path-2-" + UUID.randomUUID(),
            "name", "Unenrolled Path",
            "level", "B2",
            "status", "PUBLISHED",
            "sections", List.of(Map.of(
                "title", "Only Section",
                "position", 1,
                "items", List.of(
                    Map.of("position", 1, "contentType", "LESSON", "contentReferenceId", lessonId, "required", true)
                )
            ))
        ));
        String path2Json = mvc.perform(post("/api/v1/admin/curriculum/paths")
                .with(admin)
                .contentType(MediaType.APPLICATION_JSON)
                .content(createPath2))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
        UUID path2Id = UUID.fromString(mapper.readTree(path2Json).get("id").asString());

        // Learner cannot enroll in DRAFT path1
        mvc.perform(post("/api/v1/curriculum/paths/{id}/enroll", path1Id).with(learner))
            .andExpect(status().isConflict());

        // Publish path1
        mvc.perform(put("/api/v1/admin/curriculum/paths/{id}/status", path1Id)
                .with(admin)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\":\"PUBLISHED\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("PUBLISHED"));

        // Learner provisions and has no active enrollment yet -> empty continueLearning
        mvc.perform(get("/api/v1/curriculum/continue").with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.hasNext").value(false));

        UUID learnerId = jdbc.queryForObject(
            "SELECT id FROM app_user WHERE keycloak_subject LIKE 'cur-learner-%' ORDER BY created_at DESC LIMIT 1",
            UUID.class
        );

        // Before enrollment: completion event must NOT advance any item
        listener.onLessonCompleted(new LessonCompletedEvent(UUID.randomUUID(), learnerId, lessonId, Instant.now()));
        Integer progressCountBeforeEnroll = jdbc.queryForObject(
            "SELECT count(*) FROM curriculum_item_progress WHERE learner_id = ?",
            Integer.class,
            learnerId
        );
        assertThat(progressCountBeforeEnroll).isZero();

        // Enroll in path1
        mvc.perform(post("/api/v1/curriculum/paths/{id}/enroll", path1Id).with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.enrollmentStatus").value("ACTIVE"))
            .andExpect(jsonPath("$.sections[0].items[0].progressStatus").value("UNLOCKED"))
            .andExpect(jsonPath("$.sections[0].items[1].progressStatus").value("LOCKED"))
            .andExpect(jsonPath("$.sections[0].items[2].progressStatus").value("LOCKED"))
            .andExpect(jsonPath("$.sections[1].items[0].progressStatus").value("LOCKED"));

        // Continue learning points to item 1 (lesson)
        mvc.perform(get("/api/v1/curriculum/continue").with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.hasNext").value(true))
            .andExpect(jsonPath("$.contentReferenceId").value(lessonId.toString()))
            .andExpect(jsonPath("$.contentType").value(ContentType.LESSON.name()));

        // Complete lesson1 -> unlocks BOTH optional vocab item AND required grammar item!
        LessonCompletedEvent lessonEvent = new LessonCompletedEvent(UUID.randomUUID(), learnerId, lessonId, Instant.now());
        listener.onLessonCompleted(lessonEvent);
        // Replay same factId -> deduplicated
        listener.onLessonCompleted(lessonEvent);

        mvc.perform(get("/api/v1/curriculum/paths/{id}", path1Id).with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.sections[0].items[0].progressStatus").value("COMPLETED"))
            .andExpect(jsonPath("$.sections[0].items[1].progressStatus").value("UNLOCKED"))
            .andExpect(jsonPath("$.sections[0].items[2].progressStatus").value("UNLOCKED"))
            .andExpect(jsonPath("$.sections[1].items[0].progressStatus").value("LOCKED"))
            .andExpect(jsonPath("$.completedRequiredItems").value(1))
            .andExpect(jsonPath("$.totalRequiredItems").value(3));

        // Unenrolled path2 must NOT have any progress!
        Integer path2Progress = jdbc.queryForObject(
            """
            SELECT count(*) FROM curriculum_item_progress cip
            JOIN curriculum_item ci ON ci.id = cip.item_id
            JOIN curriculum_section cs ON cs.id = ci.section_id
            WHERE cip.learner_id = ? AND cs.path_id = ?
            """,
            Integer.class,
            learnerId,
            path2Id
        );
        assertThat(path2Progress).isZero();

        // Continue learning skips optional vocab item and points to required grammar item
        mvc.perform(get("/api/v1/curriculum/continue").with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.contentReferenceId").value(grammarCatalogId.toString()))
            .andExpect(jsonPath("$.contentType").value(ContentType.GRAMMAR_PRACTICE.name()));

        // Complete grammar session -> unlocks section 2 TOEIC drill
        listener.onGrammarSessionCompleted(new GrammarSessionCompletedEvent(
            UUID.randomUUID(), learnerId, grammarCatalogId, "TOPIC", 5, 5, Instant.now()
        ));

        mvc.perform(get("/api/v1/curriculum/paths/{id}", path1Id).with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.sections[0].items[2].progressStatus").value("COMPLETED"))
            .andExpect(jsonPath("$.sections[1].items[0].progressStatus").value("UNLOCKED"));

        // Complete TOEIC drill (optional vocab item still uncompleted) -> completes entire enrollment!
        listener.onToeicCompleted(new ToeicAttemptCompletedEvent(
            learnerId, UUID.randomUUID(), toeicDrillCatalogId, "DRILL",
            5, 5, 0, 0, null, null, Instant.now()
        ));

        mvc.perform(get("/api/v1/curriculum/paths/{id}", path1Id).with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.enrollmentStatus").value("COMPLETED"))
            .andExpect(jsonPath("$.completedRequiredItems").value(3))
            .andExpect(jsonPath("$.sections[0].items[1].progressStatus").value("UNLOCKED"))
            .andExpect(jsonPath("$.sections[1].items[0].progressStatus").value("COMPLETED"));

        // Path enrollment is COMPLETED, so continueLearning has no active path left
        mvc.perform(get("/api/v1/curriculum/continue").with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.hasNext").value(false));

        // Completing optional vocab unit AFTER enrollment became COMPLETED does NOT advance COMPLETED enrollment
        listener.onVocabularyUnitCompleted(new VocabularyUnitCompletedEvent(
            UUID.randomUUID(), learnerId, UUID.randomUUID(), optionalVocabUnitId, 5, 5, Instant.now()
        ));
        mvc.perform(get("/api/v1/curriculum/paths/{id}", path1Id).with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.sections[0].items[1].progressStatus").value("UNLOCKED"));
    }

    @Test
    void adminSavePreservesProgressAndCompletionMatchesConfiguredSlices() throws Exception {
        UUID unitId = UUID.randomUUID();
        UUID entry1 = UUID.randomUUID();
        UUID entry2 = UUID.randomUUID();
        UUID lessonId = UUID.randomUUID();
        UUID toeicId = UUID.randomUUID();

        var admin = auth("cur-slice-admin-" + UUID.randomUUID(), "ADMIN");
        var learner = auth("cur-slice-learner-" + UUID.randomUUID(), "LEARNER");

        String createPayload = mapper.writeValueAsString(Map.of(
            "name", "Slice Path",
            "level", "B1",
            "status", "PUBLISHED",
            "sections", List.of(Map.of(
                "title", "Ch 1",
                "position", 1,
                "items", List.of(
                    Map.of("position", 1, "contentType", "VOCABULARY_REVIEW", "contentReferenceId", unitId,
                        "required", true, "unlockRule", "NONE", "config", Map.of("entryIds", List.of(entry1))),
                    Map.of("position", 2, "contentType", "VOCABULARY_REVIEW", "contentReferenceId", unitId,
                        "required", true, "unlockRule", "PREVIOUS_REQUIRED", "config", Map.of("entryIds", List.of(entry2))),
                    Map.of("position", 3, "contentType", "LESSON", "contentReferenceId", lessonId,
                        "required", true, "unlockRule", "PREVIOUS_REQUIRED", "config", Map.of("activityType", "DICTATION")),
                    Map.of("position", 4, "contentType", "LESSON", "contentReferenceId", lessonId,
                        "required", true, "unlockRule", "PREVIOUS_REQUIRED", "config", Map.of("activityType", "SHADOWING")),
                    Map.of("position", 5, "contentType", "TOEIC_DRILL", "contentReferenceId", toeicId,
                        "required", true, "unlockRule", "PREVIOUS_REQUIRED", "config", Map.of("parts", List.of(1, 2), "questionCount", 10)),
                    Map.of("position", 6, "contentType", "TOEIC_DRILL", "contentReferenceId", toeicId,
                        "required", true, "unlockRule", "PREVIOUS_REQUIRED", "config", Map.of("parts", List.of(6, 7), "questionCount", 12))
                )
            ))
        ));

        String createdJson = mvc.perform(post("/api/v1/admin/curriculum/paths")
                .with(admin)
                .contentType(MediaType.APPLICATION_JSON)
                .content(createPayload))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        var createdTree = mapper.readTree(createdJson);
        UUID pathId = UUID.fromString(createdTree.get("id").asString());
        UUID secId = UUID.fromString(createdTree.get("sections").get(0).get("id").asString());
        UUID item1Id = UUID.fromString(createdTree.get("sections").get(0).get("items").get(0).get("id").asString());
        UUID item2Id = UUID.fromString(createdTree.get("sections").get(0).get("items").get(1).get("id").asString());
        UUID item3Id = UUID.fromString(createdTree.get("sections").get(0).get("items").get(2).get("id").asString());
        UUID item4Id = UUID.fromString(createdTree.get("sections").get(0).get("items").get(3).get("id").asString());
        UUID item5Id = UUID.fromString(createdTree.get("sections").get(0).get("items").get(4).get("id").asString());
        UUID item6Id = UUID.fromString(createdTree.get("sections").get(0).get("items").get(5).get("id").asString());

        mvc.perform(post("/api/v1/curriculum/paths/{id}/enroll", pathId).with(learner))
            .andExpect(status().isOk());
        UUID learnerId = jdbc.queryForObject(
            "SELECT id FROM app_user WHERE keycloak_subject LIKE 'cur-slice-learner-%' ORDER BY created_at DESC LIMIT 1",
            UUID.class
        );

        // Completing entry1 completes ONLY item 1 (slice 1), NOT item 2 (locked slice 2 of same unit)
        listener.onVocabularyUnitCompleted(new VocabularyUnitCompletedEvent(
            UUID.randomUUID(), learnerId, UUID.randomUUID(), unitId, 1, 1, Instant.now(), List.of(entry1)
        ));
        mvc.perform(get("/api/v1/curriculum/paths/{id}", pathId).with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.sections[0].items[0].progressStatus").value("COMPLETED"))
            .andExpect(jsonPath("$.sections[0].items[1].progressStatus").value("UNLOCKED"))
            .andExpect(jsonPath("$.sections[0].items[2].progressStatus").value("LOCKED"));

        // Completing wrong slice does NOT complete item 2; completing entry2 DOES
        listener.onVocabularyUnitCompleted(new VocabularyUnitCompletedEvent(
            UUID.randomUUID(), learnerId, UUID.randomUUID(), unitId, 1, 1, Instant.now(), List.of(entry1)
        ));
        mvc.perform(get("/api/v1/curriculum/paths/{id}", pathId).with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.sections[0].items[1].progressStatus").value("UNLOCKED"));

        listener.onVocabularyUnitCompleted(new VocabularyUnitCompletedEvent(
            UUID.randomUUID(), learnerId, UUID.randomUUID(), unitId, 1, 1, Instant.now(), List.of(entry2)
        ));
        mvc.perform(get("/api/v1/curriculum/paths/{id}", pathId).with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.sections[0].items[1].progressStatus").value("COMPLETED"))
            .andExpect(jsonPath("$.sections[0].items[2].progressStatus").value("UNLOCKED"))
            .andExpect(jsonPath("$.sections[0].items[3].progressStatus").value("LOCKED"));

        // Wrong activityType (SHADOWING) does not complete unlocked DICTATION item 3
        listener.onLessonActivityCompleted(new LessonActivityCompletedEvent(
            UUID.randomUUID(), learnerId, lessonId, UUID.randomUUID(), "SHADOWING", 90, Instant.now(), List.of()
        ));
        mvc.perform(get("/api/v1/curriculum/paths/{id}", pathId).with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.sections[0].items[2].progressStatus").value("UNLOCKED"));

        listener.onLessonActivityCompleted(new LessonActivityCompletedEvent(
            UUID.randomUUID(), learnerId, lessonId, UUID.randomUUID(), "DICTATION", 90, Instant.now(), List.of()
        ));
        mvc.perform(get("/api/v1/curriculum/paths/{id}", pathId).with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.sections[0].items[2].progressStatus").value("COMPLETED"))
            .andExpect(jsonPath("$.sections[0].items[3].progressStatus").value("UNLOCKED"));

        // Complete SHADOWING -> unlocks TOEIC_DRILL parts [1,2]
        listener.onLessonActivityCompleted(new LessonActivityCompletedEvent(
            UUID.randomUUID(), learnerId, lessonId, UUID.randomUUID(), "SHADOWING", 90, Instant.now(), List.of()
        ));
        mvc.perform(get("/api/v1/curriculum/paths/{id}", pathId).with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.sections[0].items[4].progressStatus").value("UNLOCKED"))
            .andExpect(jsonPath("$.sections[0].items[5].progressStatus").value("LOCKED"));

        // Completing parts [1,2] completes ONLY item 5, NOT item 6 (parts [6,7])
        listener.onToeicCompleted(new ToeicAttemptCompletedEvent(
            learnerId, UUID.randomUUID(), toeicId, "DRILL", 8, 10, 0, 0, null, null, Instant.now(),
            List.of(new ToeicAttemptCompletedEvent.PartResult(1, 4, 5), new ToeicAttemptCompletedEvent.PartResult(2, 4, 5))
        ));
        mvc.perform(get("/api/v1/curriculum/paths/{id}", pathId).with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.sections[0].items[4].progressStatus").value("COMPLETED"))
            .andExpect(jsonPath("$.sections[0].items[5].progressStatus").value("UNLOCKED"));

        // 1) Admin metadata-only save (sections omitted) preserves all learner progress
        mvc.perform(put("/api/v1/admin/curriculum/paths/{id}", pathId)
                .with(admin)
                .contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of(
                    "name", "Slice Path Renamed",
                    "level", "B1",
                    "status", "PUBLISHED"
                ))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.name").value("Slice Path Renamed"));

        // 2) Admin structural save with existing section/item IDs (preserving items) preserves completed progress!
        mvc.perform(put("/api/v1/admin/curriculum/paths/{id}", pathId)
                .with(admin)
                .contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of(
                    "name", "Slice Path Renamed",
                    "level", "B1",
                    "status", "PUBLISHED",
                    "sections", List.of(Map.of(
                        "id", secId,
                        "title", "Ch 1 Updated",
                        "position", 1,
                        "items", List.of(
                            Map.of("id", item1Id, "position", 1, "contentType", "VOCABULARY_REVIEW", "contentReferenceId", unitId,
                                "required", true, "unlockRule", "NONE", "config", Map.of("entryIds", List.of(entry1))),
                            Map.of("id", item2Id, "position", 2, "contentType", "VOCABULARY_REVIEW", "contentReferenceId", unitId,
                                "required", true, "unlockRule", "PREVIOUS_REQUIRED", "config", Map.of("entryIds", List.of(entry2))),
                            Map.of("id", item3Id, "position", 3, "contentType", "LESSON", "contentReferenceId", lessonId,
                                "required", true, "unlockRule", "PREVIOUS_REQUIRED", "config", Map.of("activityType", "DICTATION")),
                            Map.of("id", item4Id, "position", 4, "contentType", "LESSON", "contentReferenceId", lessonId,
                                "required", true, "unlockRule", "PREVIOUS_REQUIRED", "config", Map.of("activityType", "SHADOWING")),
                            Map.of("id", item5Id, "position", 5, "contentType", "TOEIC_DRILL", "contentReferenceId", toeicId,
                                "required", true, "unlockRule", "PREVIOUS_REQUIRED", "config", Map.of("parts", List.of(1, 2), "questionCount", 10)),
                            Map.of("id", item6Id, "position", 6, "contentType", "TOEIC_DRILL", "contentReferenceId", toeicId,
                                "required", true, "unlockRule", "PREVIOUS_REQUIRED", "config", Map.of("parts", List.of(6, 7), "questionCount", 12))
                        )
                    ))
                ))))
            .andExpect(status().isOk());

        mvc.perform(get("/api/v1/curriculum/paths/{id}", pathId).with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.completedRequiredItems").value(5))
            .andExpect(jsonPath("$.sections[0].items[0].progressStatus").value("COMPLETED"))
            .andExpect(jsonPath("$.sections[0].items[4].progressStatus").value("COMPLETED"))
            .andExpect(jsonPath("$.sections[0].items[5].progressStatus").value("UNLOCKED"));

        listener.onToeicCompleted(new ToeicAttemptCompletedEvent(
            learnerId, UUID.randomUUID(), toeicId, "DRILL", 6, 6, 6, 6, null, null, Instant.now(),
            List.of(new ToeicAttemptCompletedEvent.PartResult(6, 6, 6),
                new ToeicAttemptCompletedEvent.PartResult(7, 6, 6))
        ));
        mvc.perform(get("/api/v1/curriculum/paths/{id}", pathId).with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.enrollmentStatus").value("COMPLETED"));

        // 3) Admin replaces content of item 1 while still sending old item1Id -> server assigns a new item ID,
        // clears stale completion for replaced content, and recomputes unlock status while preserving unchanged item 2.
        UUID replacedUnitId = UUID.randomUUID();
        mvc.perform(put("/api/v1/admin/curriculum/paths/{id}", pathId)
                .with(admin)
                .contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of(
                    "name", "Slice Path Renamed",
                    "level", "B1",
                    "status", "PUBLISHED",
                    "sections", List.of(Map.of(
                        "id", secId,
                        "title", "Ch 1 Updated",
                        "position", 1,
                        "items", List.of(
                            Map.of("id", item1Id, "position", 1, "contentType", "VOCABULARY_REVIEW", "contentReferenceId", replacedUnitId,
                                "required", true, "unlockRule", "NONE", "config", Map.of("entryIds", List.of(entry1))),
                            Map.of("id", item2Id, "position", 2, "contentType", "VOCABULARY_REVIEW", "contentReferenceId", unitId,
                                "required", true, "unlockRule", "PREVIOUS_REQUIRED", "config", Map.of("entryIds", List.of(entry2)))
                        )
                    ))
                ))))
            .andExpect(status().isOk());

        String afterReplaceJson = mvc.perform(get("/api/v1/curriculum/paths/{id}", pathId).with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.enrollmentStatus").value("ACTIVE"))
            .andExpect(jsonPath("$.sections[0].items[0].progressStatus").value("UNLOCKED"))
            .andExpect(jsonPath("$.sections[0].items[1].id").value(item2Id.toString()))
            .andExpect(jsonPath("$.sections[0].items[1].progressStatus").value("COMPLETED"))
            .andReturn().getResponse().getContentAsString();
        var afterReplaceTree = mapper.readTree(afterReplaceJson);
        assertThat(afterReplaceTree.get("sections").get(0).get("items").get(0).get("id").asString())
            .isNotEqualTo(item1Id.toString());

        listener.onVocabularyUnitCompleted(new VocabularyUnitCompletedEvent(
            UUID.randomUUID(), learnerId, UUID.randomUUID(), replacedUnitId, 1, 1, Instant.now(), List.of(entry1)
        ));
        mvc.perform(get("/api/v1/curriculum/paths/{id}", pathId).with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.enrollmentStatus").value("COMPLETED"));
    }

    @Test
    void lessonSentenceProgressCompletesConfiguredSliceWithoutPrematurelyCompletingFullActivityItem() throws Exception {
        var admin = auth("cur-lesson-slice-admin-" + UUID.randomUUID(), "ADMIN");
        var learner = auth("cur-lesson-slice-learner-" + UUID.randomUUID(), "LEARNER");
        UUID lessonId = UUID.randomUUID();
        UUID activityId = UUID.randomUUID();
        UUID s1 = UUID.randomUUID();
        UUID s2 = UUID.randomUUID();
        UUID s3 = UUID.randomUUID();

        String createPayload = mapper.writeValueAsString(Map.of(
            "code", "LESSON_SLICE_" + UUID.randomUUID().toString().substring(0, 8),
            "name", "Lesson Slice Path",
            "level", "A2",
            "status", "PUBLISHED",
            "sections", List.of(Map.of(
                "title", "Ch 1",
                "position", 1,
                "items", List.of(
                    Map.of("position", 1, "contentType", "LESSON", "contentReferenceId", lessonId,
                        "required", true, "unlockRule", "NONE",
                        "config", Map.of("activityType", "DICTATION", "sentenceIds", List.of(s1, s2))),
                    Map.of("position", 2, "contentType", "LESSON", "contentReferenceId", lessonId,
                        "required", true, "unlockRule", "PREVIOUS_REQUIRED",
                        "config", Map.of("activityType", "DICTATION"))
                )
            ))
        ));

        String createdJson = mvc.perform(post("/api/v1/admin/curriculum/paths")
                .with(admin)
                .contentType(MediaType.APPLICATION_JSON)
                .content(createPayload))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        UUID pathId = UUID.fromString(mapper.readTree(createdJson).get("id").asString());

        mvc.perform(post("/api/v1/curriculum/paths/{id}/enroll", pathId).with(learner))
            .andExpect(status().isOk());
        UUID learnerId = jdbc.queryForObject(
            "SELECT id FROM app_user WHERE keycloak_subject LIKE 'cur-lesson-slice-learner-%' ORDER BY created_at DESC LIMIT 1",
            UUID.class
        );

        // Passing only s1 does NOT complete [s1, s2] slice
        listener.onLessonSentenceProgress(new LessonSentenceProgressEvent(
            UUID.randomUUID(), learnerId, lessonId, activityId, "DICTATION", s1, 100, List.of(s1), Instant.now()
        ));
        mvc.perform(get("/api/v1/curriculum/paths/{id}", pathId).with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.sections[0].items[0].progressStatus").value("UNLOCKED"))
            .andExpect(jsonPath("$.sections[0].items[1].progressStatus").value("LOCKED"));

        // Passing s2 completes ONLY item 1 (the [s1, s2] slice) without requiring full activity (s3 not passed)
        listener.onLessonSentenceProgress(new LessonSentenceProgressEvent(
            UUID.randomUUID(), learnerId, lessonId, activityId, "DICTATION", s2, 95, List.of(s1, s2), Instant.now()
        ));
        mvc.perform(get("/api/v1/curriculum/paths/{id}", pathId).with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.sections[0].items[0].progressStatus").value("COMPLETED"))
            .andExpect(jsonPath("$.sections[0].items[1].progressStatus").value("UNLOCKED"));

        // Partial sentence progress MUST NOT prematurely complete item 2 (which requires full DICTATION activity)
        listener.onLessonSentenceProgress(new LessonSentenceProgressEvent(
            UUID.randomUUID(), learnerId, lessonId, activityId, "DICTATION", s2, 95, List.of(s1, s2), Instant.now()
        ));
        mvc.perform(get("/api/v1/curriculum/paths/{id}", pathId).with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.sections[0].items[1].progressStatus").value("UNLOCKED"));

        // Full activity completion completes item 2
        listener.onLessonActivityCompleted(new LessonActivityCompletedEvent(
            UUID.randomUUID(), learnerId, lessonId, activityId, "DICTATION", 95, Instant.now(), List.of(s1, s2, s3)
        ));
        mvc.perform(get("/api/v1/curriculum/paths/{id}", pathId).with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.sections[0].items[1].progressStatus").value("COMPLETED"));
    }

    private static RequestPostProcessor auth(String subject, String role) {
        return jwt()
            .jwt(token -> token.subject(subject).claim("email", subject + "@example.test"))
            .authorities(new SimpleGrantedAuthority("ROLE_" + role));
    }
}
