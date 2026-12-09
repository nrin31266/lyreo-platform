package com.lyreo.grammar;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.lyreo.ai.application.execution.AiInvocationService;
import com.lyreo.contracts.errors.IdempotencyConflictException;
import com.lyreo.contracts.errors.RequestValidationException;
import com.lyreo.contracts.errors.ResourceNotFoundException;
import com.lyreo.contracts.errors.StateConflictException;
import com.lyreo.entitlement.api.FeatureEntitlementRequiredException;
import com.lyreo.platform.content.AiDraftRequests;
import com.lyreo.platform.content.EditorialFiles;
import com.lyreo.platform.content.QualityReports;
import com.lyreo.platform.jobs.application.BackgroundJobService;
import com.lyreo.platform.storage.ObjectStoragePort;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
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
import org.springframework.context.annotation.FilterType;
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
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(classes = GrammarSubtopicPracticeIT.TestConfig.class)
class GrammarSubtopicPracticeIT {

    @ServiceConnection
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:18.6-alpine");

    static {
        POSTGRES.start();
    }

    @DynamicPropertySource
    static void flywayLocation(DynamicPropertyRegistry registry) {
        Path migrations = Path.of("../../apps/core-service/src/main/resources/db/migration")
            .toAbsolutePath()
            .normalize();
        String location = "filesystem:" + (Files.exists(migrations)
            ? migrations
            : Path.of("apps/core-service/src/main/resources/db/migration").toAbsolutePath().normalize());
        registry.add("spring.flyway.locations", () -> location);
    }

    @Configuration(proxyBeanMethods = false)
    @EnableAutoConfiguration
    @EnableMethodSecurity
    @EnableJpaRepositories(basePackages = "com.lyreo.identity")
    @EntityScan(basePackages = "com.lyreo.identity")
    @ComponentScan(
        basePackages = {
            "com.lyreo.platform.config",
            "com.lyreo.platform.content",
            "com.lyreo.entitlement",
            "com.lyreo.identity",
            "com.lyreo.assessment",
            "com.lyreo.grammar"
        },
        excludeFilters = @ComponentScan.Filter(
            type = FilterType.ASSIGNABLE_TYPE,
            classes = {
                AiDraftRequests.class,
                EditorialFiles.class,
                QualityReports.class
            }
        )
    )
    static class TestConfig {
        @Bean
        ObjectStoragePort objectStoragePort() {
            return new ObjectStoragePort() {
                @Override public StoredObject put(String key, String contentType, byte[] content) { return new StoredObject(key, content.length, "etag"); }
                @Override public InputStream get(String key) { return new ByteArrayInputStream(new byte[0]); }
                @Override public boolean exists(String key) { return false; }
                @Override public void delete(String key) {}
                @Override public URI createDownloadUrl(String key, Duration ttl) { return URI.create("https://example.test/" + key); }
            };
        }

        @Bean AiInvocationService aiInvocationService() { return mock(AiInvocationService.class); }
        @Bean AiDraftRequests aiDraftRequests() { return mock(AiDraftRequests.class); }
        @Bean QualityReports qualityReports() { return mock(QualityReports.class); }
        @Bean BackgroundJobService backgroundJobService() { return mock(BackgroundJobService.class); }
        @Bean EditorialFiles editorialFiles() { return mock(EditorialFiles.class); }

        @Bean
        SecurityFilterChain testSecurity(HttpSecurity http) throws Exception {
            return http
                .csrf(csrf -> csrf.disable())
                .authorizeHttpRequests(auth -> auth.anyRequest().authenticated())
                .build();
        }

        @RestControllerAdvice
        static class TestErrors {
            @ExceptionHandler(ResourceNotFoundException.class)
            ResponseEntity<Map<String, String>> notFound(ResourceNotFoundException ex) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("detail", ex.getMessage()));
            }

            @ExceptionHandler(RequestValidationException.class)
            ResponseEntity<Map<String, String>> badRequest(RequestValidationException ex) {
                return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("detail", ex.getMessage()));
            }

            @ExceptionHandler(FeatureEntitlementRequiredException.class)
            ResponseEntity<Map<String, String>> forbidden(FeatureEntitlementRequiredException ex) {
                return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("code", "FEATURE_ENTITLEMENT_REQUIRED"));
            }

            @ExceptionHandler(IdempotencyConflictException.class)
            ResponseEntity<Map<String, String>> conflict(IdempotencyConflictException ex) {
                return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("code", "IDEMPOTENCY_CONFLICT"));
            }

            @ExceptionHandler(StateConflictException.class)
            ResponseEntity<Map<String, String>> stateConflict(StateConflictException ex) {
                return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("code", "STATE_CONFLICT", "detail", ex.getMessage()));
            }
        }
    }

    @Autowired private WebApplicationContext context;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper mapper;

    private MockMvc mvc;

    @BeforeEach
    void setupMvc() {
        mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
    }

    @Test
    void filtersBySubtopicIdsPopulatesItemSubtopicIdAndValidatesOwnershipAndEntitlement() throws Exception {
        UUID release = UUID.randomUUID();
        String checksum = UUID.randomUUID().toString().replace("-", "").repeat(2);
        jdbc.update("""
            INSERT INTO dataset_release(id, domain, package_version, schema_version, checksum_sha256, manifest_json)
            VALUES (?, 'grammar-toeic', ?, '1.0.0', ?, '{}'::jsonb)
            """, release, "grammar-" + release.toString().substring(0, 8), checksum);

        UUID item1 = insertQuestion(release, "She ___ daily.");
        UUID item2 = insertQuestion(release, "They ___ yesterday.");
        UUID item3 = insertQuestion(release, "Had I known, I ___ earlier.");

        UUID topic1 = UUID.randomUUID(), topic1Ver = UUID.randomUUID();
        UUID topic2 = UUID.randomUUID(), topic2Ver = UUID.randomUUID();
        UUID sub1 = UUID.randomUUID(), sub1Ver = UUID.randomUUID();
        UUID sub2 = UUID.randomUUID(), sub2Ver = UUID.randomUUID();
        UUID subLocked = UUID.randomUUID(), subLockedVer = UUID.randomUUID();
        UUID subDraft = UUID.randomUUID(), subDraftVer = UUID.randomUUID();
        UUID subForeign = UUID.randomUUID(), subForeignVer = UUID.randomUUID();

        insertTopic(release, topic1, topic1Ver, "Tenses");
        insertTopic(release, topic2, topic2Ver, "Conditionals");

        insertSubtopic(release, sub1, sub1Ver, topic1, topic1Ver, "PUBLISHED", "PUBLIC", null, 1, "Present");
        insertSubtopic(release, sub2, sub2Ver, topic1, topic1Ver, "PUBLISHED", "PUBLIC", null, 2, "Past");
        insertSubtopic(release, subLocked, subLockedVer, topic1, topic1Ver, "PUBLISHED", "FEATURE", "grammar.advanced", 3, "Inversion");
        insertSubtopic(release, subDraft, subDraftVer, topic1, topic1Ver, "DRAFT", "PUBLIC", null, 4, "Draft Sub");
        insertSubtopic(release, subForeign, subForeignVer, topic2, topic2Ver, "PUBLISHED", "PUBLIC", null, 1, "Zero Conditional");

        insertMembership(release, item1, topic1Ver, sub1Ver, 1);
        insertMembership(release, item2, topic1Ver, sub2Ver, 2);
        insertMembership(release, item3, topic1Ver, subLockedVer, 3);

        jdbc.update("""
            INSERT INTO dataset_import_run(id, release_id, run_type, status, completed_at)
            VALUES (?, ?, 'APPLY', 'SUCCEEDED', now())
            """, UUID.randomUUID(), release);
        jdbc.update("""
            INSERT INTO dataset_active_release(domain, release_id, activated_by)
            VALUES ('grammar-toeic', ?, 'test')
            ON CONFLICT (domain) DO UPDATE SET release_id = excluded.release_id, activated_by = 'test'
            """, release);

        var freeLearner = jwt()
            .jwt(t -> t.subject("gram-sub-" + UUID.randomUUID()).claim("email", "gram@example.test"))
            .authorities(new SimpleGrantedAuthority("ROLE_LEARNER"));

        // 1. Valid subtopicIds[] filters topic questions to sub2 and populates Item.subtopicId in snapshot
        String createdJson = mvc.perform(post("/api/v1/grammar/catalogs/topic/{id}/sessions", topic1)
                .with(freeLearner)
                .contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("limit", 10, "subtopicIds", List.of(sub2)))))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.questions.length()").value(1))
            .andExpect(jsonPath("$.questions[0].itemId").value(item2.toString()))
            .andReturn()
            .getResponse()
            .getContentAsString();

        UUID sessionId = UUID.fromString(mapper.readTree(createdJson).get("id").asString());
        String snapshotJson = jdbc.queryForObject(
            "SELECT snapshot::text FROM assessment_session WHERE id = ?",
            String.class,
            sessionId
        );
        JsonNode snapshot = mapper.readTree(snapshotJson);
        assertThat(snapshot.get("items").get(0).get("topicId").asString()).isEqualTo(topic1.toString());
        assertThat(snapshot.get("items").get(0).get("subtopicId").asString()).isEqualTo(sub2.toString());

        // 2. Foreign or unpublished subtopic returns 400
        mvc.perform(post("/api/v1/grammar/catalogs/topic/{id}/sessions", topic1)
                .with(freeLearner)
                .contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("limit", 10, "subtopicIds", List.of(subForeign)))))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.detail").value("Choose subtopics belonging to this topic"));

        mvc.perform(post("/api/v1/grammar/catalogs/topic/{id}/sessions", topic1)
                .with(freeLearner)
                .contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("limit", 10, "subtopicIds", List.of(subDraft)))))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.detail").value("Choose subtopics belonging to this topic"));

        // 3. Feature-locked subtopic returns 403 for FREE learner
        mvc.perform(post("/api/v1/grammar/catalogs/topic/{id}/sessions", topic1)
                .with(freeLearner)
                .contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("limit", 10, "subtopicIds", List.of(subLocked)))))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("FEATURE_ENTITLEMENT_REQUIRED"));
    }

    @Test
    void listsDifficultyLevelsStartsPart5SessionAndExposesQuestionDifficultyLevel() throws Exception {
        UUID release = UUID.randomUUID();
        String checksum = UUID.randomUUID().toString().replace("-", "").repeat(2);
        jdbc.update("""
            INSERT INTO dataset_release(id, domain, package_version, schema_version, checksum_sha256, manifest_json)
            VALUES (?, 'grammar-toeic', ?, '1.0.0', ?, '{}'::jsonb)
            """, release, "grammar-" + release.toString().substring(0, 8), checksum);

        UUID itemL3 = insertQuestionWithDifficulty(release, "The report ___ before noon.", 3);
        UUID itemL1 = insertQuestionWithDifficulty(release, "She ___ to work daily.", 1);

        jdbc.update("""
            INSERT INTO grammar_difficulty_level(level, name_vi, description_vi)
            VALUES (1, 'Dễ', 'Cơ bản'), (3, 'Trung bình', 'Part 5 chuẩn')
            ON CONFLICT (level) DO NOTHING
            """);
        jdbc.update("""
            INSERT INTO grammar_difficulty_level_version(id, release_id, level, package_level_id, name_vi, description_vi)
            VALUES (?, ?, 1, 'lvl-1', 'Dễ', 'Cơ bản'),
                   (?, ?, 3, 'lvl-3', 'Trung bình', 'Part 5 chuẩn')
            """, UUID.randomUUID(), release, UUID.randomUUID(), release);
        jdbc.update("""
            INSERT INTO grammar_membership(id, release_id, package_membership_id, item_id, mode, difficulty_level, order_index, source_url)
            VALUES (?, ?, 'diff-1', ?, 'difficulty', 1, 1, 'https://example.test/p5'),
                   (?, ?, 'diff-3', ?, 'difficulty', 3, 1, 'https://example.test/p5')
            """, UUID.randomUUID(), release, itemL1, UUID.randomUUID(), release, itemL3);

        jdbc.update("""
            INSERT INTO dataset_import_run(id, release_id, run_type, status, completed_at)
            VALUES (?, ?, 'APPLY', 'SUCCEEDED', now())
            """, UUID.randomUUID(), release);
        jdbc.update("""
            INSERT INTO dataset_active_release(domain, release_id, activated_by)
            VALUES ('grammar-toeic', ?, 'test')
            ON CONFLICT (domain) DO UPDATE SET release_id = excluded.release_id, activated_by = 'test'
            """, release);

        var learner = jwt()
            .jwt(t -> t.subject("gram-diff-" + UUID.randomUUID()).claim("email", "diff@example.test"))
            .authorities(new SimpleGrantedAuthority("ROLE_LEARNER"));

        String listJson = mvc.perform(get("/api/v1/grammar/difficulty-levels").with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(2))
            .andExpect(jsonPath("$[1].level").value(3))
            .andExpect(jsonPath("$[1].nameVi").value("Trung bình"))
            .andExpect(jsonPath("$[1].nameEn").value("Intermediate"))
            .andExpect(jsonPath("$[1].questionCount").value(1))
            .andReturn()
            .getResponse()
            .getContentAsString();
        String catalogId3 = mapper.readTree(listJson).get(1).get("catalogId").asString();

        mvc.perform(get("/api/v1/grammar/difficulty-levels/3").with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.catalogId").value(catalogId3));

        mvc.perform(post("/api/v1/grammar/difficulty-levels/3/sessions")
                .with(learner)
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("limit", 10, "subtopicIds", List.of(UUID.randomUUID())))))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.detail").value("Difficulty catalogs do not support subtopicIds"));

        String sessionJson = mvc.perform(post("/api/v1/grammar/difficulty-levels/3/sessions")
                .with(learner)
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("limit", 10))))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.catalogId").value(catalogId3))
            .andExpect(jsonPath("$.questions.length()").value(1))
            .andExpect(jsonPath("$.questions[0].itemId").value(itemL3.toString()))
            .andExpect(jsonPath("$.questions[0].difficultyLevel").value(3))
            .andReturn()
            .getResponse()
            .getContentAsString();
        String sessionId = mapper.readTree(sessionJson).get("id").asString();

        mvc.perform(get("/api/v1/assessment-sessions")
                .param("domain", "grammar")
                .param("catalogId", catalogId3)
                .with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items[0].id").value(sessionId))
            .andExpect(jsonPath("$.items[0].expiresAt").isNotEmpty());

        // Instant check is blocked in PRACTICE mode
        String practiceQId = mapper.readTree(sessionJson).get("questions").get(0).get("id").asString();
        mvc.perform(post("/api/v1/assessment-sessions/{id}/questions/{qid}/check", sessionId, practiceQId)
                .with(learner)
                .contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("revision", 1, "answer", "A"))))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.detail").value("Instant check is only available in STUDY mode"));

        // STUDY mode supports per-question instant check + resumes with checkedFeedback only for checked items
        String studyJson = mvc.perform(post("/api/v1/grammar/difficulty-levels/3/sessions")
                .with(learner)
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("limit", 10, "mode", "STUDY"))))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.mode").value("STUDY"))
            .andExpect(jsonPath("$.checkedFeedback.length()").value(0))
            .andReturn()
            .getResponse()
            .getContentAsString();
        String studySessionId = mapper.readTree(studyJson).get("id").asString();
        String studyQuestionId = mapper.readTree(studyJson).get("questions").get(0).get("id").asString();

        mvc.perform(post("/api/v1/assessment-sessions/{id}/questions/{qid}/check", studySessionId, studyQuestionId)
                .with(learner)
                .contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("revision", 1, "answer", "B"))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.revision").value(2))
            .andExpect(jsonPath("$.feedback.correct").value(false))
            .andExpect(jsonPath("$.feedback.correctAnswer").value("A"));

        // Idempotent repeat of the same option returns the same feedback cleanly
        mvc.perform(post("/api/v1/assessment-sessions/{id}/questions/{qid}/check", studySessionId, studyQuestionId)
                .with(learner)
                .contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("revision", 2, "answer", "B"))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.revision").value(2))
            .andExpect(jsonPath("$.feedback.answer").value("B"));

        // Changing a checked question returns 409 conflict
        mvc.perform(post("/api/v1/assessment-sessions/{id}/questions/{qid}/check", studySessionId, studyQuestionId)
                .with(learner)
                .contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("revision", 2, "answer", "A"))))
            .andExpect(status().isConflict());

        mvc.perform(get("/api/v1/assessment-sessions/{id}", studySessionId).with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.checkedFeedback.length()").value(1))
            .andExpect(jsonPath("$.checkedFeedback[0].id").value(studyQuestionId));

        mvc.perform(post("/api/v1/assessment-sessions/{id}/submit", studySessionId)
                .with(learner)
                .contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("revision", 2))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("SUBMITTED"))
            .andExpect(jsonPath("$.result.total").value(1));
    }

    private UUID insertQuestion(UUID release, String stem) throws Exception {
        return insertQuestionWithDifficulty(release, stem, 1);
    }

    private UUID insertQuestionWithDifficulty(UUID release, String stem, int difficulty) throws Exception {
        UUID itemId = UUID.randomUUID();
        String optionsJson = mapper.writeValueAsString(List.of(
            Map.of("key", "A", "text", "walks"),
            Map.of("key", "B", "text", "walked")
        ));
        jdbc.update("""
            INSERT INTO assessment_item(
                id, release_id, package_item_id, kind, stem_en, options, correct_option, difficulty_level
            ) VALUES (?, ?, ?, 'MCQ_SINGLE', ?, CAST(? AS jsonb), 'A', ?)
            """, itemId, release, UUID.randomUUID(), stem, optionsJson, difficulty);
        return itemId;
    }

    private void insertTopic(UUID release, UUID topicId, UUID versionId, String title) {
        jdbc.update("""
            INSERT INTO grammar_topic_catalog(id, publication_status, access_mode, required_feature_key, reconciliation_status)
            VALUES (?, 'PUBLISHED', 'PUBLIC', NULL, 'CONFIRMED')
            """, topicId);
        jdbc.update("""
            INSERT INTO grammar_topic_version(
                id, release_id, catalog_id, package_topic_id, title_en, title_vi, order_index, source_access_level, source_is_hidden
            ) VALUES (?, ?, ?, ?, ?, ?, 1, 'FREE', false)
            """, versionId, release, topicId, UUID.randomUUID(), title, title);
    }

    private void insertSubtopic(
        UUID release,
        UUID subId,
        UUID subVerId,
        UUID topicId,
        UUID topicVerId,
        String status,
        String accessMode,
        String featureKey,
        int orderIndex,
        String title
    ) {
        jdbc.update("""
            INSERT INTO grammar_subtopic_catalog(id, topic_catalog_id, publication_status, access_mode, required_feature_key, reconciliation_status)
            VALUES (?, ?, ?, ?, ?, 'CONFIRMED')
            """, subId, topicId, status, accessMode, featureKey);
        jdbc.update("""
            INSERT INTO grammar_subtopic_version(
                id, release_id, catalog_id, topic_catalog_id, package_subtopic_id, package_topic_id, topic_version_id,
                title_en, title_vi, order_index, source_access_level, source_is_hidden
            ) VALUES (?, ?, ?, ?, ?, (SELECT package_topic_id FROM grammar_topic_version WHERE id = ?), ?, ?, ?, ?, 'FREE', false)
            """, subVerId, release, subId, topicId, UUID.randomUUID(), topicVerId, topicVerId, title, title, orderIndex);
    }

    private void insertMembership(UUID release, UUID itemId, UUID topicVerId, UUID subVerId, int orderIndex) {
        jdbc.update("""
            INSERT INTO grammar_membership(
                id, release_id, package_membership_id, item_id, mode, topic_version_id, subtopic_version_id, order_index, source_url
            ) VALUES (?, ?, ?, ?, 'topic', ?, ?, ?, 'https://example.test/g')
            """, UUID.randomUUID(), release, "m-" + itemId + "-" + subVerId, itemId, topicVerId, subVerId, orderIndex);
    }
}
