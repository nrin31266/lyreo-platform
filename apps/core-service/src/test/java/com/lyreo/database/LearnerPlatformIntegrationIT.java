package com.lyreo.database;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasItems;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.lyreo.LyreoApplication;
import com.lyreo.contracts.jobs.JobProgressChangedEvent;
import com.lyreo.entitlement.api.EntitlementService;
import com.lyreo.entitlement.api.FeatureKey;
import com.lyreo.lesson.application.port.AuthoringSourcePort;
import com.lyreo.lesson.application.port.CommunityLessons;
import com.sun.net.httpserver.HttpServer;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.zip.CRC32;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Full-stack integration test booting {@link LyreoApplication} against PostgreSQL 18.6,
 * seeding deterministic demo fixtures twice, and verifying Admin + Plus/Free/New Learner flows.
 */
@SpringBootTest(
    classes = LyreoApplication.class,
    webEnvironment = SpringBootTest.WebEnvironment.MOCK,
    properties = {
        "spring.profiles.active=dev",
        "spring.scheduling.enabled=false",
        "springdoc.api-docs.enabled=true",
        "lyreo.storage.mode=local",
        "lyreo.security.master-encryption-key=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
        "lyreo.ai-service.internal-token=integration-test-token",
        "lyreo.ai-service.dev-mock-routes-enabled=true",
        "lyreo.ai-service.confirmed-free-providers=DEV_MOCK"
    }
)
class LearnerPlatformIntegrationIT {
    private static final String WAV_SHA = "2976da01e205a110c9fa41d47659e238a5c6d3c3f3137582f2949853faa201dd";
    private static final String PNG_SHA = "a4c92f6340eb8e16caff9b6ba2e726d1b5cf080be70639aa696e6423f309903f";

    @ServiceConnection
    static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:18.6-alpine");

    @TempDir
    static Path storageRoot;

    static HttpServer fakeAi;

    static {
        postgres.start();
    }

    @DynamicPropertySource
    static void storageProperties(DynamicPropertyRegistry registry) throws IOException {
        fakeAi = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        fakeAi.createContext("/v1/llm/generate", exchange -> {
            byte[] response = """
                {"output":{"text":"Use 'would have' for third conditional."},"usage":{"input_tokens":12,"output_tokens":18},"metadata":{"finish_reason":"stop"}}
                """.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, response.length);
            try (var output = exchange.getResponseBody()) {
                output.write(response);
            }
        });
        fakeAi.createContext("/v1/speech/pronunciation-assessment", exchange -> {
            byte[] response = """
                {"schemaVersion":1,"outcome":"NO_SPEECH","words":[],"durationMs":1000}
                """.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, response.length);
            try (var output = exchange.getResponseBody()) {
                output.write(response);
            }
        });
        fakeAi.start();
        registry.add("lyreo.storage.local-root", () -> storageRoot.toAbsolutePath().toString());
        registry.add("lyreo.ai-service.base-url", () -> "http://127.0.0.1:" + fakeAi.getAddress().getPort());
    }

    @MockitoBean
    JwtDecoder jwtDecoder;

    @Autowired WebApplicationContext context;
    @Autowired DataSource dataSource;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper json;
    @Autowired EntitlementService entitlements;
    @Autowired CommunityLessons communityLessons;

    MockMvc mvc;

    static final RequestPostProcessor PLUS_LEARNER =
        auth("offline-demo-minh-anh", "minh-anh@example.test", "LEARNER");
    static final RequestPostProcessor FREE_LEARNER =
        auth("offline-demo-gia-huy", "gia-huy@example.test", "LEARNER");
    static final RequestPostProcessor NEW_LEARNER =
        auth("offline-demo-new", "learner-moi@example.test", "LEARNER");
    static final RequestPostProcessor ADMIN =
        auth("platform-admin-subject", "admin@example.test", "ADMIN");

    @Test
    void donationPublishesOnlyApprovedSettingsAndRejectsStaleWrites() throws Exception {
        String admin = "/api/v1/admin/donation";
        String publication = "/api/v1/public/donation";
        String body = """
            {"revision":0,"enabled":true,"purpose":"Test only","url":"https://example.invalid/test"}
            """;
        mvc.perform(get(publication)).andExpect(status().isOk()).andExpect(jsonPath("$.enabled").value(false));
        mvc.perform(get(admin).with(FREE_LEARNER)).andExpect(status().isForbidden());
        mvc.perform(put(admin).with(FREE_LEARNER).contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isForbidden());
        for (String invalid : List.of("http://example.invalid", "javascript:alert(1)", "https://user@example.invalid")) {
            mvc.perform(put(admin).with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                .content(body.replace("https://example.invalid/test", invalid))).andExpect(status().isBadRequest());
        }
        mvc.perform(put(admin).with(ADMIN).contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isOk()).andExpect(jsonPath("$.revision").value(1));
        mvc.perform(get(publication)).andExpect(jsonPath("$.url").value("https://example.invalid/test"))
            .andExpect(jsonPath("$.revision").doesNotExist());
        mvc.perform(put(admin).with(ADMIN).contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isConflict());
        mvc.perform(put(admin).with(ADMIN).contentType(MediaType.APPLICATION_JSON)
            .content(body.replace(":0", ":1").replace("true", "false"))).andExpect(status().isOk());
        mvc.perform(get(publication)).andExpect(jsonPath("$.enabled").value(false))
            .andExpect(jsonPath("$.url").value("")).andExpect(jsonPath("$.purpose").value(""));
        mvc.perform(get(admin).with(ADMIN)).andExpect(jsonPath("$.purpose").value("Test only"));
    }

    @Test
    void feedbackIsPrivateEditableAuditedAndNotifiesOnlyTheOwner() throws Exception {
        String path = "/api/v1/learner/feedback";
        String admin = "/api/v1/admin/feedback";
        String key = UUID.randomUUID().toString();
        String body = """
            {"category":"RATING","message":"Test only","stars":4,"difficulty":"RIGHT","sourceType":"LESSON",
             "sourceId":"81000000-0000-4000-8000-000000000007","sourceRevision":2}
            """;
        mvc.perform(get(path)).andExpect(status().isUnauthorized());
        mvc.perform(get(admin).with(FREE_LEARNER)).andExpect(status().isForbidden());
        mvc.perform(post(path).with(FREE_LEARNER).contentType(MediaType.APPLICATION_JSON)
            .header("Idempotency-Key", key).content(body.replace(":4", ":7"))).andExpect(status().isBadRequest());
        String id = json.readTree(mvc.perform(post(path).with(FREE_LEARNER).contentType(MediaType.APPLICATION_JSON)
            .header("Idempotency-Key", key).content(body)).andExpect(status().isOk()).andExpect(jsonPath("$.stars").value(4))
            .andReturn().getResponse().getContentAsString()).path("id").asText();
        mvc.perform(post(path).with(FREE_LEARNER).contentType(MediaType.APPLICATION_JSON)
            .header("Idempotency-Key", key).content(body)).andExpect(jsonPath("$.id").value(id));
        mvc.perform(post(path).with(FREE_LEARNER).contentType(MediaType.APPLICATION_JSON)
            .header("Idempotency-Key", key).content(body.replace("RIGHT","HARD"))).andExpect(status().isConflict());
        String detail = path + "/" + id;
        String edit = """
            {"revision":0,"message":"Edited","stars":3,"difficulty":"HARD"}
            """;
        mvc.perform(get(detail).with(PLUS_LEARNER)).andExpect(status().isNotFound());
        mvc.perform(put(detail).with(PLUS_LEARNER).contentType(MediaType.APPLICATION_JSON).content(edit))
            .andExpect(status().isNotFound());
        mvc.perform(put(detail).with(FREE_LEARNER).contentType(MediaType.APPLICATION_JSON).content(edit))
            .andExpect(jsonPath("$.revision").value(1)).andExpect(jsonPath("$.stars").value(3));
        mvc.perform(get(admin).with(ADMIN).param("category","RATING")).andExpect(status().isOk())
            .andExpect(jsonPath("$[*].id", hasItems(id))).andExpect(jsonPath("$[0].learnerId").doesNotExist());
        String resolution = """
            {"revision":1,"reply":"<b>Resolved</b>"}
            """;
        String close = admin + "/" + id + "/close";
        mvc.perform(post(close).with(ADMIN).contentType(MediaType.APPLICATION_JSON).content(resolution.replace(":1",":0")))
            .andExpect(status().isConflict());
        mvc.perform(post(close).with(ADMIN).contentType(MediaType.APPLICATION_JSON).content(resolution))
            .andExpect(status().isOk());
        mvc.perform(post(close).with(ADMIN).contentType(MediaType.APPLICATION_JSON).content(resolution))
            .andExpect(status().isConflict());
        mvc.perform(get(detail).with(FREE_LEARNER)).andExpect(jsonPath("$.reply").value("<b>Resolved</b>"));
        mvc.perform(get(path).with(PLUS_LEARNER)).andExpect(jsonPath("$[*].id", not(hasItems(id))));
        assertThat(jdbc.queryForList("SELECT action FROM learner_feedback_audit WHERE ticket_id=? ORDER BY revision",
            String.class, UUID.fromString(id))).containsExactly("SUBMITTED", "EDITED", "CLOSED");
        for (int i = 0; i < 100; i++) {
            if (jdbc.queryForObject("SELECT count(*) FROM learner_notification WHERE id=?", Integer.class, UUID.fromString(id)) > 0) break;
            Thread.sleep(50);
        }
        assertThat(jdbc.queryForList("""
            SELECT u.keycloak_subject FROM learner_notification n
            JOIN learner_notification_recipient r ON r.notification_id=n.id
            JOIN app_user u ON r.learner_id=u.id WHERE n.action_route=?
            """, String.class, "/feedback/" + id)).containsExactly("offline-demo-gia-huy");
    }

    @BeforeAll
    static void writeDemoMediaBlobs() throws Exception {
        byte[] wav = silentWavBytes();
        byte[] png = samplePngBytes();
        assertThat(sha256(wav)).isEqualTo(WAV_SHA);
        assertThat(sha256(png)).isEqualTo(PNG_SHA);
        writeBlob(WAV_SHA, wav);
        writeBlob(PNG_SHA, png);

        Path assetsDir = Path.of("../../infra/postgres/seed/assets");
        if (Files.isDirectory(assetsDir)) {
            try (var stream = Files.list(assetsDir)) {
                for (Path file : stream.filter(Files::isRegularFile).toList()) {
                    String name = file.getFileName().toString().toLowerCase(java.util.Locale.ROOT);
                    if (name.endsWith(".webp") || name.endsWith(".wav") || name.endsWith(".png") || name.endsWith(".jpg")) {
                        byte[] payload = Files.readAllBytes(file);
                        writeBlob(sha256(payload), payload);
                    }
                }
            }
        }
    }

    @AfterAll
    static void stopFakeAi() {
        if (fakeAi != null) {
            fakeAi.stop(0);
        }
    }

    @BeforeEach
    void setupMvcAndSeedTwice() throws Exception {
        mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        var demoSeed = new ResourceDatabasePopulator(new org.springframework.core.io.ClassPathResource("seed/it-demo.sql"));
        demoSeed.execute(dataSource);
        demoSeed.execute(dataSource);
    }

    @Test
    void personalLessonApiSeparatesLearnerQuotasAndAdminModeration() throws Exception {
        var path="/api/v1/lessons/mine";
        var limits="/api/v1/admin/community-lessons/limits";
        mvc.perform(get(path).with(NEW_LEARNER).param("link","https://youtu.be/Abc_123-xYz?t=20"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.items").isEmpty())
            .andExpect(jsonPath("$.dailyLimit").value(2));
        mvc.perform(get(path).with(PLUS_LEARNER))
            .andExpect(status().isOk()).andExpect(jsonPath("$.dailyLimit").value(6));
        mvc.perform(get(path).with(NEW_LEARNER).param("link","missing-scheme"))
            .andExpect(status().isBadRequest());
        mvc.perform(get(limits).with(NEW_LEARNER)).andExpect(status().isForbidden());
        mvc.perform(get(limits).with(ADMIN)).andExpect(status().isOk())
            .andExpect(jsonPath("$.free").value(2)).andExpect(jsonPath("$.plus").value(6));
        mvc.perform(get("/api/v1/admin/community-lessons").with(ADMIN))
            .andExpect(status().isOk()).andExpect(jsonPath("$").isArray());
    }

    @Test
    void bookmarkOrganizationIsAtomicAndClearedWhenUnsaved() throws Exception {
        String subject = "shelf-" + UUID.randomUUID();
        var learner = auth(subject, subject + "@example.test", "LEARNER");
        var path = "/api/v1/lessons/mine/organization";
        mvc.perform(get(path).with(learner)).andExpect(status().isOk());
        UUID user = jdbc.queryForObject("SELECT id FROM app_user WHERE keycloak_subject=?", UUID.class, subject);
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO lesson(id, title, source_type, status) VALUES (?, 'Saved', 'YOUTUBE', 'PUBLISHED')", id);
        jdbc.update("INSERT INTO lesson_shelf(learner_id, lesson_id, charged) VALUES (?, ?, FALSE)", user, id);
        String item = """
            {"lessonId":"%s","folder":"Practice","tags":[],"playlists":[]}
            """.formatted(id);
        String request = """
            {"revision":%d,"items":[%s]}
            """;
        mvc.perform(put(path).with(learner).contentType(MediaType.APPLICATION_JSON).content(request.formatted(0, item)))
            .andExpect(status().isOk());
        String foreign = item.replace(id.toString(), UUID.randomUUID().toString());
        mvc.perform(put(path).with(learner).contentType(MediaType.APPLICATION_JSON).content(request.formatted(1, foreign)))
            .andExpect(status().isNotFound());
        mvc.perform(get(path).with(learner)).andExpect(jsonPath("$.revision").value(1))
            .andExpect(jsonPath("$.items[0].folder").value("Practice"));
        mvc.perform(delete("/api/v1/lessons/mine/" + id + "/save").with(learner)).andExpect(status().isOk());
        mvc.perform(get(path).with(learner))
            .andExpect(jsonPath("$.revision").value(2)).andExpect(jsonPath("$.items").isEmpty());
        mvc.perform(put(path).with(learner).contentType(MediaType.APPLICATION_JSON).content(request.formatted(2, item)))
            .andExpect(status().isNotFound());
    }

    @Test
    void personalLessonRemovalSupportsFailedAndReadyWithoutRefundingQuota() throws Exception {
        String subject = "shelf-rm-" + UUID.randomUUID();
        var learner = auth(subject, subject + "@example.test", "LEARNER");
        mvc.perform(get("/api/v1/me").with(learner)).andExpect(status().isOk());
        UUID learnerId = jdbc.queryForObject("SELECT id FROM app_user WHERE keycloak_subject=?", UUID.class, subject);

        UUID readyId = UUID.randomUUID();
        UUID failedId = UUID.randomUUID();
        UUID runningId = UUID.randomUUID();
        UUID failedJobId = UUID.randomUUID();
        UUID runningJobId = UUID.randomUUID();

        jdbc.update("INSERT INTO lesson(id, title, source_type, status) VALUES (?, 'Ready YouTube', 'YOUTUBE', 'PUBLISHED')", readyId);
        jdbc.update("UPDATE lesson_metadata SET visible = TRUE WHERE lesson_id = ?", readyId);
        jdbc.update("""
            INSERT INTO lesson_authoring(lesson_id, video_id, source_start_ms, source_end_ms, published_at)
            VALUES (?, 'Abc_123-xYz', 0, 60000, now())
            """, readyId);
        jdbc.update("INSERT INTO lesson_community(lesson_id) VALUES (?)", readyId);
        jdbc.update("INSERT INTO lesson_shelf(learner_id, lesson_id, charged) VALUES (?, ?, TRUE)", learnerId, readyId);

        jdbc.update("""
            INSERT INTO background_job(id, job_type, owner_module, owner_reference_id, status, current_step, error_code)
            VALUES (?, 'LESSON_AUTHORING', 'lesson', ?, 'FAILED', 'GENERATING_CONTENT', 'AUTHORING_VALIDATION_FAILED')
            """, failedJobId, failedId);
        jdbc.update("INSERT INTO lesson(id, title, source_type, status) VALUES (?, 'Failed YouTube', 'YOUTUBE', 'DRAFT')", failedId);
        jdbc.update("UPDATE lesson_metadata SET visible = TRUE WHERE lesson_id = ?", failedId);
        jdbc.update("""
            INSERT INTO lesson_authoring(lesson_id, video_id, source_start_ms, source_end_ms, active_job_id)
            VALUES (?, 'Def_456-xYz', 0, 45000, ?)
            """, failedId, failedJobId);
        jdbc.update("INSERT INTO lesson_authoring_job(job_id, lesson_id, operation, transcript_revision) VALUES (?, ?, 'CONTENT', 1)", failedJobId, failedId);
        jdbc.update("INSERT INTO lesson_community(lesson_id) VALUES (?)", failedId);
        jdbc.update("INSERT INTO lesson_shelf(learner_id, lesson_id, charged) VALUES (?, ?, TRUE)", learnerId, failedId);

        jdbc.update("""
            INSERT INTO background_job(id, job_type, owner_module, owner_reference_id, status, current_step)
            VALUES (?, 'LESSON_AUTHORING', 'lesson', ?, 'RUNNING', 'SOURCE_PREPARE')
            """, runningJobId, runningId);
        jdbc.update("INSERT INTO lesson(id, title, source_type, status) VALUES (?, 'Running YouTube', 'YOUTUBE', 'DRAFT')", runningId);
        jdbc.update("UPDATE lesson_metadata SET visible = TRUE WHERE lesson_id = ?", runningId);
        jdbc.update("""
            INSERT INTO lesson_authoring(lesson_id, video_id, source_start_ms, source_end_ms, active_job_id)
            VALUES (?, 'Ghi_789-xYz', 0, 45000, ?)
            """, runningId, runningJobId);
        jdbc.update("INSERT INTO lesson_authoring_job(job_id, lesson_id, operation, transcript_revision) VALUES (?, ?, 'PREPARE', 0)", runningJobId, runningId);
        jdbc.update("INSERT INTO lesson_community(lesson_id) VALUES (?)", runningId);
        jdbc.update("INSERT INTO lesson_shelf(learner_id, lesson_id, charged) VALUES (?, ?, TRUE)", learnerId, runningId);

        mvc.perform(get("/api/v1/lessons/mine").with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items.length()").value(3))
            .andExpect(jsonPath("$.remaining").value(0))
            .andExpect(jsonPath("$.dailyLimit").value(2));

        var zone = java.time.ZoneId.of("Asia/Ho_Chi_Minh");
        var midnight = java.time.LocalDate.now(zone).plusDays(1).atStartOfDay(zone).toInstant();
        mvc.perform(get("/api/v1/lessons/mine").with(learner))
            .andExpect(jsonPath("$.resetAt").value(midnight.toString()));

        String organizer = "/api/v1/lessons/mine/organization";
        String organization = """
            {"revision":0,"items":[
                {"lessonId":"%s","folder":"Nghe","tags":["B1","Travel"],"playlists":["Morning","Trip"]},
                {"lessonId":"%s","folder":"","tags":[],"playlists":["Morning"]},
                {"lessonId":"%s","folder":"","tags":["Pending"],"playlists":[]}
            ]}
            """.formatted(failedId, readyId, runningId);
        mvc.perform(get(organizer).with(learner))
            .andExpect(status().isOk()).andExpect(jsonPath("$.revision").value(0))
            .andExpect(jsonPath("$.items").isEmpty());
        mvc.perform(put(organizer).with(learner).contentType(MediaType.APPLICATION_JSON)
            .content(organization.replace("Travel", "B1"))).andExpect(status().isBadRequest());
        mvc.perform(put(organizer).with(learner).contentType(MediaType.APPLICATION_JSON)
            .content(organization.replace(readyId.toString(), failedId.toString()))).andExpect(status().isBadRequest());
        mvc.perform(put(organizer).with(learner).contentType(MediaType.APPLICATION_JSON).content(organization))
            .andExpect(status().isOk()).andExpect(jsonPath("$.revision").value(1));
        mvc.perform(put(organizer).with(learner).contentType(MediaType.APPLICATION_JSON).content(organization))
            .andExpect(status().isConflict());
        mvc.perform(put(organizer).with(NEW_LEARNER).contentType(MediaType.APPLICATION_JSON).content(organization))
            .andExpect(status().isNotFound());
        mvc.perform(get(organizer).with(NEW_LEARNER))
            .andExpect(jsonPath("$.revision").value(0)).andExpect(jsonPath("$.items").isEmpty());
        mvc.perform(get(organizer).with(learner))
            .andExpect(jsonPath("$.items[*].lessonId", contains(failedId.toString(), readyId.toString(), runningId.toString())))
            .andExpect(jsonPath("$.items[0].folder").value("Nghe"))
            .andExpect(jsonPath("$.items[0].tags", contains("B1", "Travel")))
            .andExpect(jsonPath("$.items[0].playlists", contains("Morning", "Trip")));

        // Active builds must be cancelled rather than removed.
        mvc.perform(delete("/api/v1/lessons/mine/" + runningId).with(learner))
            .andExpect(status().isConflict());
        String streamPath = "/api/v1/lessons/mine/" + runningId + "/stream";
        var stream = mvc.perform(get(streamPath).with(learner))
            .andExpect(request().asyncStarted()).andReturn();
        String initial = stream.getResponse().getContentAsString();
        assertThat(initial).contains("event:lesson-progress", runningId.toString());
        mvc.perform(post("/api/v1/lessons/mine/" + runningId + "/cancel").with(learner))
            .andExpect(status().isOk());

        context.publishEvent(new JobProgressChangedEvent(
            runningJobId, "LESSON_AUTHORING", "CANCELLED", "SOURCE_PREPARE", 0, java.time.Instant.now()));
        assertThat(stream.getAsyncResult(2000)).isNull();
        assertThat(stream.getResponse().getContentAsString()).isEqualTo(initial);
        mvc.perform(get(streamPath).with(learner)).andExpect(status().isNotFound());

        mvc.perform(get(organizer).with(learner))
            .andExpect(jsonPath("$.revision").value(2))
            .andExpect(jsonPath("$.items[*].lessonId", contains(failedId.toString(), readyId.toString())));

        // Removing a FAILED personal lesson clears it from the shelf cleanly.
        mvc.perform(delete("/api/v1/lessons/mine/" + failedId).with(learner))
            .andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/lessons/mine/" + failedId).with(learner))
            .andExpect(status().isNotFound());

        // Removing a READY personal lesson hides it without refunding daily creation quota.
        mvc.perform(delete("/api/v1/lessons/mine/" + readyId).with(learner))
            .andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/lessons/mine/" + readyId).with(learner))
            .andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/lessons/mine").with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items").isEmpty())
            .andExpect(jsonPath("$.remaining").value(1))
            .andExpect(jsonPath("$.dailyLimit").value(2));

        // Re-submitting the exact clip restores the existing READY snapshot without spending quota.
        UUID restoredId = communityLessons.submit(
            learnerId,
            new AuthoringSourcePort.SourceInfo("Abc_123-xYz", "Ready YouTube", 120_000, true),
            0,
            60_000
        );
        assertThat(restoredId).isEqualTo(readyId);
        mvc.perform(get(organizer).with(learner))
            .andExpect(jsonPath("$.revision").value(4)).andExpect(jsonPath("$.items").isEmpty());
        mvc.perform(get("/api/v1/lessons/mine").with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items.length()").value(1))
            .andExpect(jsonPath("$.items[0].id").value(readyId.toString()))
            .andExpect(jsonPath("$.remaining").value(1));
    }

    @Test
    void adminCommunityReviewsFilterSortAndReturnEnrichedMetadata() throws Exception {
        UUID pendingReportedId = UUID.randomUUID();
        UUID pendingId = UUID.randomUUID();
        UUID publishedId = UUID.randomUUID();
        UUID rejectedId = UUID.randomUUID();
        UUID editingReviewId = UUID.randomUUID();
        UUID editingId = UUID.randomUUID();
        String videoId = "Vid_Sort-99";
        String subA = "sort-a-" + UUID.randomUUID();
        String subB = "sort-b-" + UUID.randomUUID();
        mvc.perform(get("/api/v1/me").with(auth(subA, subA + "@example.test", "LEARNER"))).andExpect(status().isOk());
        mvc.perform(get("/api/v1/me").with(auth(subB, subB + "@example.test", "LEARNER"))).andExpect(status().isOk());
        UUID learnerA = jdbc.queryForObject("SELECT id FROM app_user WHERE keycloak_subject=?", UUID.class, subA);
        UUID learnerB = jdbc.queryForObject("SELECT id FROM app_user WHERE keycloak_subject=?", UUID.class, subB);

        jdbc.update("""
            INSERT INTO lesson_youtube_channel(channel_id, title, visible)
            VALUES ('UC_sort_channel', 'Sort Test Channel', TRUE)
            ON CONFLICT(channel_id) DO UPDATE SET title = EXCLUDED.title, visible = TRUE
            """);
        jdbc.update("""
            INSERT INTO lesson_youtube_source(video_id, title, duration_ms, embed_allowed, channel_id, channel_title, thumbnail_url)
            VALUES (?, 'Shared Sort Video', 300000, TRUE, 'UC_sort_channel', 'Sort Test Channel', 'https://i.ytimg.com/vi/Vid_Sort-99/hqdefault.jpg')
            ON CONFLICT(video_id) DO NOTHING
            """, videoId);

        UUID pubReviewId = UUID.randomUUID();
        jdbc.update("INSERT INTO lesson(id, title, source_type, status) VALUES (?, 'Editorial Live', 'YOUTUBE', 'PUBLISHED')", pubReviewId);
        jdbc.update("INSERT INTO lesson(id, title, source_type, status) VALUES (?, 'Editorial Editing', 'YOUTUBE', 'DRAFT')", editingReviewId);

        UUID reportedSentence = UUID.randomUUID();
        for (Object[] spec : new Object[][]{
            {publishedId, "Published Community Clip", 0L, 40000L, "B2"},
            {rejectedId, "Rejected Community Clip", 40000L, 80000L, "A2"},
            {editingId, "Editing Community Clip", 80000L, 120000L, "B1"},
            {pendingId, "Pending Popular Clip", 120000L, 160000L, "A1"},
            {pendingReportedId, "Pending Reported Clip", 160000L, 200000L, "C1"}
        }) {
            UUID id = (UUID) spec[0];
            jdbc.update("INSERT INTO lesson(id, title, source_type, status, canonical_audio_object_key) VALUES (?, ?, 'YOUTUBE', 'DRAFT', 'lessons/sample.wav')", id, spec[1]);
            if (id.equals(pendingReportedId)) {
                jdbc.update("""
                    INSERT INTO lesson_sentence(id, lesson_id, position, text, audio_start_ms, audio_end_ms)
                    VALUES (?, ?, 0, 'Sample sentence.', 0, 1000)
                    """, reportedSentence, pendingReportedId);
            }
            jdbc.update("UPDATE lesson SET status = 'PUBLISHED' WHERE id = ?", id);
            jdbc.update("UPDATE lesson_metadata SET visible = TRUE WHERE lesson_id = ?", id);
            jdbc.update("""
                INSERT INTO lesson_authoring(lesson_id, video_id, source_start_ms, source_end_ms, published_at, content_profile, timing_status, document, generation_options)
                VALUES (?, ?, ?, ?, now(), CAST(? AS jsonb), 'VALID', CAST(? AS jsonb), CAST(? AS jsonb))
                """, id, videoId, spec[2], spec[3], "{\"cefr\":\"" + spec[4] + "\"}",
                "[{\"id\":\"" + UUID.randomUUID() + "\",\"text\":\"Hello world.\",\"words\":[{\"text\":\"Hello\",\"startMs\":0,\"endMs\":400,\"charStart\":0,\"charEnd\":5,\"tokenStart\":0,\"tokenEnd\":1},{\"text\":\"world\",\"startMs\":450,\"endMs\":900,\"charStart\":6,\"charEnd\":11,\"tokenStart\":1,\"tokenEnd\":2}],\"dictationEligible\":true,\"dictationSelected\":true,\"shadowingEligible\":true,\"shadowingSelected\":true}]",
                "{\"activities\":[],\"annotations\":[],\"locale\":\"vi-VN\",\"density\":\"AUTO\",\"vocabularyLimit\":20,\"grammarLimit\":8,\"pronunciationStrategy\":\"DISABLED\",\"accent\":\"US\",\"pronunciationProvider\":\"LOCAL\"}");
        }
        jdbc.update("INSERT INTO lesson_community(lesson_id, review_id, rejected, created_at) VALUES (?, ?, FALSE, now() - interval '5 hours')", publishedId, pubReviewId);
        jdbc.update("INSERT INTO lesson_community(lesson_id, review_id, rejected, created_at) VALUES (?, NULL, TRUE, now() - interval '4 hours')", rejectedId);
        jdbc.update("INSERT INTO lesson_community(lesson_id, review_id, rejected, created_at) VALUES (?, ?, FALSE, now() - interval '3 hours')", editingId, editingReviewId);
        jdbc.update("INSERT INTO lesson_community(lesson_id, review_id, rejected, created_at) VALUES (?, NULL, FALSE, now() - interval '2 hours')", pendingId);
        jdbc.update("INSERT INTO lesson_community(lesson_id, review_id, rejected, created_at) VALUES (?, NULL, FALSE, now() - interval '1 hour')", pendingReportedId);

        jdbc.update("INSERT INTO lesson_shelf(learner_id, lesson_id, charged) VALUES (?, ?, TRUE), (?, ?, TRUE)", learnerA, pendingId, learnerB, pendingId);
        jdbc.update("INSERT INTO lesson_shelf(learner_id, lesson_id, charged) VALUES (?, ?, TRUE)", learnerA, pendingReportedId);
        jdbc.update("INSERT INTO lesson_sentence_report(sentence_id, learner_id) VALUES (?, ?)", reportedSentence, learnerA);

        // Default PRIORITY sort puts PENDING (reported first, then higher owners) before EDITING before PUBLISHED before REJECTED.
        mvc.perform(get("/api/v1/admin/community-lessons").with(ADMIN).param("video", videoId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(5))
            .andExpect(jsonPath("$[0].id").value(pendingReportedId.toString()))
            .andExpect(jsonPath("$[0].channelTitle").value("Sort Test Channel"))
            .andExpect(jsonPath("$[0].cefr").value("C1"))
            .andExpect(jsonPath("$[0].imageUrl").isNotEmpty())
            .andExpect(jsonPath("$[0].submittedAt").isNotEmpty())
            .andExpect(jsonPath("$[1].id").value(pendingId.toString()))
            .andExpect(jsonPath("$[2].id").value(editingId.toString()))
            .andExpect(jsonPath("$[3].id").value(publishedId.toString()))
            .andExpect(jsonPath("$[4].id").value(rejectedId.toString()));

        mvc.perform(get("/api/v1/admin/community-lessons").with(ADMIN).param("video", videoId).param("filter", "NEEDS_REVIEW"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(3))
            .andExpect(jsonPath("$[*].state", contains("PENDING", "PENDING", "EDITING")));

        mvc.perform(get("/api/v1/admin/community-lessons").with(ADMIN).param("video", videoId).param("filter", "PUBLIC"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].id").value(publishedId.toString()));

        mvc.perform(get("/api/v1/admin/community-lessons").with(ADMIN).param("video", videoId).param("filter", "REJECTED"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].id").value(rejectedId.toString()));

        mvc.perform(get("/api/v1/admin/community-lessons").with(ADMIN).param("video", "Pending Popular").param("sort", "OWNERS"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].id").value(pendingId.toString()));

        // Inline publish approves and creates a clean PUBLISHED editorial copy immediately.
        JsonNode approved = json.readTree(mvc.perform(
                post("/api/v1/admin/community-lessons/" + pendingId + "/review").with(ADMIN).param("publish", "true"))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString());
        UUID approvedCopyId = UUID.fromString(approved.path("id").asText());
        assertThat(approvedCopyId).isNotEqualTo(pendingId);
        var copyRow = jdbc.queryForMap("""
            SELECT l.status, m.title, m.visible
            FROM lesson l JOIN lesson_metadata m ON m.lesson_id = l.id
            WHERE l.id = ?
            """, approvedCopyId);
        assertThat(copyRow.get("status")).isEqualTo("PUBLISHED");
        assertThat(copyRow.get("title")).isEqualTo("Pending Popular Clip");
        assertThat(copyRow.get("visible")).isEqualTo(true);
        mvc.perform(get("/api/v1/admin/community-lessons").with(ADMIN).param("video", videoId).param("filter", "PUBLIC"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(2));
    }

    @Test
    void guessSubmissionUsesRealCurriculumProjectionWithoutRetroactiveOrDuplicateCompletionOrSrsChanges() throws Exception {
        String subject = "mob12-curriculum-" + UUID.randomUUID();
        var learner = auth(subject, "mob12@example.test", "LEARNER");
        mvc.perform(get("/api/v1/me").with(learner)).andExpect(status().isOk());
        UUID learnerId = jdbc.queryForObject("SELECT id FROM app_user WHERE keycloak_subject=?", UUID.class, subject);
        String unitId = "50000000-0000-0000-0000-000000000221";
        String packId = "50000000-0000-0000-0000-000000000211";
        String entry1 = "50000000-0000-0000-0000-000000000231";
        String entry2 = "50000000-0000-0000-0000-000000000232";
        JsonNode created = json.readTree(mvc.perform(post("/api/v1/admin/curriculum/paths").with(ADMIN)
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of(
                    "name", "MOB12 isolated path " + UUID.randomUUID(), "level", "A2", "status", "PUBLISHED",
                    "sections", List.of(Map.of("title", "Guess", "position", 1, "items", List.of(
                        Map.of("position", 1, "contentType", "VOCABULARY_REVIEW", "contentReferenceId", unitId,
                            "required", true, "unlockRule", "NONE", "config", Map.of("entryIds", List.of(entry1, entry2))),
                        Map.of("position", 2, "contentType", "VOCABULARY_REVIEW", "contentReferenceId", unitId,
                            "required", true, "unlockRule", "PREVIOUS_REQUIRED", "config", Map.of("entryIds", List.of(entry1, entry2)))
                    )))
                )))).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        String pathUrl = "/api/v1/curriculum/paths/" + created.path("id").asText();
        mvc.perform(post(pathUrl + "/enroll").with(learner)).andExpect(status().isOk());

        // Curated SRS is an independent learning rail, not Curriculum practice completion.
        mvc.perform(post("/api/v1/vocabulary/entries/" + entry1 + "/flashcard-review").with(learner)
                .header("Idempotency-Key", UUID.randomUUID().toString()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"rating\":\"GOOD\",\"expectedReviewCount\":0}"))
            .andExpect(status().isOk());
        assertGuessPathState(pathUrl, learner, "UNLOCKED", "LOCKED");
        var srsBefore = jdbc.queryForMap("SELECT srs_review_count,srs_stability,srs_difficulty,srs_next_review_at FROM vocabulary_entry_progress WHERE learner_id=? AND entry_id=?", learnerId, UUID.fromString(entry1));

        JsonNode packSession = createGuessFixture("packs", packId, List.of(entry1, entry2), learner);
        submitGuessFixture(packSession, "pack-" + UUID.randomUUID(), learner);
        awaitGuessCurriculumListener(packSession.path("id").asText());
        assertGuessPathState(pathUrl, learner, "UNLOCKED", "LOCKED");

        JsonNode partial = createGuessFixture("units", unitId, List.of(entry1), learner);
        submitGuessFixture(partial, "partial-" + UUID.randomUUID(), learner);
        awaitGuessCurriculumListener(partial.path("id").asText());
        assertGuessPathState(pathUrl, learner, "UNLOCKED", "LOCKED");

        JsonNode complete = createGuessFixture("units", unitId, List.of(entry1, entry2), learner);
        String checkUrl = "/api/v1/vocabulary/sessions/" + complete.path("id").asText()
            + "/questions/" + complete.path("questions").get(0).path("id").asText() + "/check";
        String wrongKey = UUID.randomUUID().toString();
        String wrongBody = json.writeValueAsString(Map.of("revision", 1, "answer", "wrong"));
        for (int replay = 0; replay < 2; replay++) {
            mvc.perform(post(checkUrl).with(learner).header("Idempotency-Key", wrongKey)
                    .contentType(MediaType.APPLICATION_JSON).content(wrongBody))
                .andExpect(status().isOk()).andExpect(jsonPath("$.retryAllowed").value(true))
                .andExpect(jsonPath("$.attemptCount").value(1))
                .andExpect(jsonPath("$.correctAnswer").doesNotExist()).andExpect(jsonPath("$.baseTerm").doesNotExist());
        }
        assertGuessPathState(pathUrl, learner, "UNLOCKED", "LOCKED");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM consumer_event_receipt WHERE consumer='curriculum.completion' AND fact_id=?", Integer.class,
            UUID.fromString(complete.path("id").asText()))).isZero();
        complete = json.readTree(mvc.perform(get("/api/v1/vocabulary/sessions/" + complete.path("id").asText()).with(learner))
            .andExpect(status().isOk()).andExpect(jsonPath("$.questions[0].checked").value(false))
            .andExpect(jsonPath("$.checkedFeedback").isEmpty()).andReturn().getResponse().getContentAsString());
        String key = "complete-" + UUID.randomUUID();
        submitGuessFixture(complete, key, learner);
        awaitGuessCurriculumListener(complete.path("id").asText());
        // A formerly locked item is now actionable, but the old completion cannot apply retroactively.
        assertGuessPathState(pathUrl, learner, "COMPLETED", "UNLOCKED");
        var progressBeforeReplay = jdbc.queryForList("SELECT * FROM vocabulary_entry_progress WHERE learner_id=? ORDER BY entry_id", learnerId);
        submitGuessFixture(complete, key, learner);
        assertGuessPathState(pathUrl, learner, "COMPLETED", "UNLOCKED");
        assertThat(jdbc.queryForList("SELECT * FROM vocabulary_entry_progress WHERE learner_id=? ORDER BY entry_id", learnerId)).isEqualTo(progressBeforeReplay);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM consumer_event_receipt WHERE consumer='curriculum.completion' AND fact_id=?", Integer.class,
            UUID.fromString(complete.path("id").asText()))).isEqualTo(1);
        assertThat(jdbc.queryForMap("SELECT srs_review_count,srs_stability,srs_difficulty,srs_next_review_at FROM vocabulary_entry_progress WHERE learner_id=? AND entry_id=?", learnerId, UUID.fromString(entry1))).isEqualTo(srsBefore);
    }

    private JsonNode createGuessFixture(String scope, String sourceId, List<String> entries, RequestPostProcessor learner) throws Exception {
        return json.readTree(mvc.perform(post("/api/v1/vocabulary/" + scope + "/" + sourceId + "/sessions").with(learner)
                .header("Idempotency-Key", UUID.randomUUID().toString()).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("mode", "GUESS_WORD", "interactionVersion", 2, "limit", entries.size(), "entryIds", entries))))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
    }

    private void submitGuessFixture(JsonNode session, String key, RequestPostProcessor learner) throws Exception {
        mvc.perform(post("/api/v1/vocabulary/sessions/" + session.path("id").asText() + "/submit").with(learner)
                .header("Idempotency-Key", key).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("revision", session.path("revision").asLong()))))
            .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("SUBMITTED"));
    }

    private void assertGuessPathState(String pathUrl, RequestPostProcessor learner, String first, String second) throws Exception {
        mvc.perform(get(pathUrl).with(learner)).andExpect(status().isOk())
            .andExpect(jsonPath("$.sections[0].items[0].progressStatus").value(first))
            .andExpect(jsonPath("$.sections[0].items[1].progressStatus").value(second));
    }

    private void awaitGuessCurriculumListener(String sessionId) throws Exception {
        long deadline = System.nanoTime() + java.util.concurrent.TimeUnit.SECONDS.toNanos(10);
        while (System.nanoTime() < deadline) {
            Integer completed = jdbc.queryForObject("SELECT count(*) FROM event_publication WHERE listener_id LIKE '%CurriculumCompletionListener%' AND serialized_event LIKE ? AND completion_date IS NOT NULL", Integer.class, "%" + sessionId + "%");
            if (completed != null && completed > 0) return;
            Thread.sleep(50);
        }
        throw new AssertionError("Curriculum listener did not complete for isolated Guess fixture");
    }

    @Test
    void studyBreakdownUsesSubmittedSessionsAndDoesNotTreatDrillAccuracyAsAScaledScore() throws Exception {
        UUID learner = UUID.randomUUID();
        jdbc.update("INSERT INTO app_user(id, keycloak_subject) VALUES (?, ?)", learner, "practice-" + learner);
        jdbc.update("""
            INSERT INTO assessment_session(id, learner_id, domain, mode, snapshot, result, submitted_at)
            VALUES
                (gen_random_uuid(), ?, 'grammar', 'TOPIC', '{}', '{"correct":3,"total":4}', now()),
                (gen_random_uuid(), ?, 'grammar', 'TOPIC', '{}', NULL, NULL),
                (gen_random_uuid(), ?, 'toeic', 'DRILL', '{}', '{"correct":8,"total":10}', now())
            """, learner, learner, learner);

        mvc.perform(get("/api/v1/admin/analytics/learners/" + learner + "/study-profile").with(ADMIN))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.breakdown.grammarAttempts").value(4))
            .andExpect(jsonPath("$.breakdown.grammarAccuracyPct").value(75))
            .andExpect(jsonPath("$.breakdown.toeicAttempts").value(1))
            .andExpect(jsonPath("$.breakdown.bestToeicScore").value(nullValue()));
    }

    @Test
    void publishesAnnouncementsOnlyForTheCurrentAudienceAndTimeWindow() throws Exception {
        String all = createAnnouncement("For everyone", "ALL", "PUBLISHED", null, null);
        createAnnouncement("For Free", "FREE", "PUBLISHED", null, null);
        createAnnouncement("For Plus", "PLUS", "PUBLISHED", null, null);
        createAnnouncement("Draft only", "ALL", "DRAFT", null, null);
        createAnnouncement("Scheduled", "ALL", "PUBLISHED", "2100-01-01T00:00:00Z", null);
        createAnnouncement("Expired", "ALL", "PUBLISHED", "2020-01-01T00:00:00Z", "2021-01-01T00:00:00Z");

        var published = json.readTree(all);
        mvc.perform(put("/api/v1/admin/notifications/{id}", published.path("id").asText()).with(ADMIN)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"Updated for everyone\",\"body\":\"Details\",\"status\":\"PUBLISHED\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.publishedAt").value(published.path("publishedAt").asText()));

        MvcResult feedBefore = mvc.perform(get("/api/v1/notifications").with(FREE_LEARNER))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items[*].title").value(hasItems("Updated for everyone", "For Free")))
            .andExpect(jsonPath("$.items[?(@.title=='For Plus' || @.title=='Draft only' || @.title=='Scheduled' || @.title=='Expired')]").isEmpty())
            .andExpect(jsonPath("$.items[*].createdBy").isEmpty())
            .andReturn();
        int initialUnread = json.readTree(feedBefore.getResponse().getContentAsString()).path("unreadCount").asInt();
        assertThat(initialUnread).isGreaterThanOrEqualTo(2);

        String notifId = published.path("id").asText();
        mvc.perform(post("/api/v1/notifications/{id}/read", notifId).with(FREE_LEARNER))
            .andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/notifications").param("unreadOnly", "true").with(FREE_LEARNER))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.unreadCount").value(initialUnread - 1))
            .andExpect(jsonPath("$.items[*].title").value(not(hasItems("Updated for everyone"))));
        mvc.perform(post("/api/v1/notifications/read-all").with(FREE_LEARNER))
            .andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/notifications").with(FREE_LEARNER))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.unreadCount").value(0));

        mvc.perform(get("/api/v1/notifications").with(PLUS_LEARNER))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items[*].title").value(hasItems("Updated for everyone", "For Plus")))
            .andExpect(jsonPath("$.items[*].title").value(not(hasItems("For Free"))));
        mvc.perform(get("/api/v1/notifications").with(ADMIN)).andExpect(status().isForbidden());
    }

    private String createAnnouncement(String title, String audience, String status, String publishedAt, String expiresAt) throws Exception {
        var body = new LinkedHashMap<String, Object>();
        body.put("title", title);
        body.put("body", "Details");
        body.put("targetAudience", audience);
        body.put("status", status);
        body.put("publishedAt", publishedAt);
        body.put("expiresAt", expiresAt);
        return mvc.perform(post("/api/v1/admin/notifications").with(ADMIN)
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body)))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
    }

    @Test
    void requiresAnExplicitAudienceForPublicationAndLocksLegacyRecipients() throws Exception {
        String url = "/api/v1/admin/notifications";
        String content = "{\"title\":\"Review draft\",\"body\":\"Review feedback\"}";
        var draft = mvc.perform(post(url).with(ADMIN).contentType(MediaType.APPLICATION_JSON).content(content))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("DRAFT"))
            .andReturn();
        var draftId = json.readTree(draft.getResponse().getContentAsString()).path("id").asText();
        String publication = "{\"title\":\"Review draft\",\"body\":\"Review feedback\",\"status\":\"PUBLISHED\"}";
        mvc.perform(post(url).with(ADMIN).contentType(MediaType.APPLICATION_JSON).content(publication))
            .andExpect(status().isBadRequest());
        mvc.perform(put(url + "/{id}", draftId).with(ADMIN).contentType(MediaType.APPLICATION_JSON).content(publication))
            .andExpect(status().isBadRequest());

        UUID legacyId = UUID.randomUUID();
        jdbc.update("""
            INSERT INTO learner_notification(id,title,body,target_audience,status,created_by)
            VALUES (?,'Legacy private','Feedback','FREE','PUBLISHED','fixture')
            """, legacyId);
        mvc.perform(put(url + "/{id}", legacyId).with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"Legacy private\",\"body\":\"Feedback\",\"targetAudience\":\"ALL\"}"))
            .andExpect(status().isConflict());
        mvc.perform(put(url + "/{id}", legacyId).with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"Legacy revised\",\"body\":\"Feedback\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("PUBLISHED"))
            .andExpect(jsonPath("$.publishedAt").isNotEmpty());
    }

    @Test
    void recordsScheduledPublicationWithItsExpectedTime() throws Exception {
        String planned = "2100-11-27T18:00:00Z";
        createAnnouncement("Review scheduled notification", "ALL", "PUBLISHED", planned, null);
        mvc.perform(get("/api/v1/admin/notifications/activity").param("category", "NOTIFICATION").with(ADMIN))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items[?(@.detail=='Review scheduled notification')].action").value(hasItems("NOTIFICATION_SCHEDULED")))
            .andExpect(jsonPath("$.items[?(@.detail=='Review scheduled notification')].scheduledFor").value(hasItems(planned)));
    }

    @Test
    void deliversSelectedNotificationsPrivatelyAndLogsOnlyAdminActivity() throws Exception {
        UUID free = jdbc.queryForObject("SELECT id FROM app_user WHERE keycloak_subject = 'offline-demo-gia-huy'", UUID.class);
        UUID plus = jdbc.queryForObject("SELECT id FROM app_user WHERE keycloak_subject = 'offline-demo-minh-anh'", UUID.class);
        String message = "Private review reminder";
        var adminUrl = "/api/v1/admin/notifications";
        String draft = json.writeValueAsString(Map.of("title", message, "body", "Review your recent practice",
            "category", "STUDY_REMINDER", "targetAudience", "SELECTED", "recipientIds", List.of(free), "status", "DRAFT"));
        String id = json.readTree(mvc.perform(post(adminUrl).with(ADMIN).contentType(MediaType.APPLICATION_JSON).content(draft))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.recipientIds[0]").value(free.toString()))
            .andReturn().getResponse().getContentAsString()).path("id").asText();

        mvc.perform(get("/api/v1/notifications").with(FREE_LEARNER)).andExpect(status().isOk())
            .andExpect(jsonPath("$.items[*].title").value(not(hasItems(message))));
        mvc.perform(put(adminUrl + "/{id}", id).with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                .content(draft.replace("DRAFT", "PUBLISHED")))
            .andExpect(status().isOk());
        mvc.perform(get("/api/v1/notifications").with(FREE_LEARNER)).andExpect(status().isOk())
            .andExpect(jsonPath("$.items[*].title").value(hasItems(message)))
            .andExpect(jsonPath("$.items[*].recipientIds").isEmpty());
        mvc.perform(get("/api/v1/notifications").with(PLUS_LEARNER)).andExpect(status().isOk())
            .andExpect(jsonPath("$.items[*].title").value(not(hasItems(message))));

        String group = "Review group reminder";
        mvc.perform(post(adminUrl).with(ADMIN).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(
                Map.of("title", group, "body", "Review your recent practice", "category", "STUDY_REMINDER",
                    "targetAudience", "SELECTED", "recipientIds", List.of(free, plus), "status", "PUBLISHED"))))
            .andExpect(status().isCreated());
        mvc.perform(get("/api/v1/notifications").with(FREE_LEARNER)).andExpect(status().isOk())
            .andExpect(jsonPath("$.items[*].title").value(hasItems(group)));
        mvc.perform(get("/api/v1/notifications").with(PLUS_LEARNER)).andExpect(status().isOk())
            .andExpect(jsonPath("$.items[*].title").value(hasItems(group)));
        mvc.perform(get("/api/v1/notifications").with(NEW_LEARNER)).andExpect(status().isOk())
            .andExpect(jsonPath("$.items[?(@.title=='Private review reminder' || @.title=='Review group reminder')]").isEmpty());

        mvc.perform(put(adminUrl + "/{id}", id).with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                .content(draft.replace("DRAFT", "PUBLISHED").replace(free.toString(), plus.toString())))
            .andExpect(status().isConflict());
        mvc.perform(post(adminUrl).with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                .content(draft.replace(free.toString(), UUID.randomUUID().toString())))
            .andExpect(status().isBadRequest());
        mvc.perform(post(adminUrl).with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"title":"Broad reminder","body":"Practice","category":"STUDY_REMINDER","status":"PUBLISHED","targetAudience":"ALL"}
                    """))
            .andExpect(status().isBadRequest());
        mvc.perform(delete(adminUrl + "/{id}", id).with(ADMIN)).andExpect(status().isNoContent());
        mvc.perform(get(adminUrl + "/activity").param("category", "NOTIFICATION").with(ADMIN))
            .andExpect(status().isOk()).andExpect(jsonPath("$.items[*].action")
                .value(hasItems("NOTIFICATION_CREATED", "NOTIFICATION_PUBLISHED", "NOTIFICATION_DELETED")));
        mvc.perform(get(adminUrl + "/activity").param("category", "MEMBERSHIP").with(ADMIN))
            .andExpect(status().isOk()).andExpect(jsonPath("$.items[*].action").value(hasItems("PLUS_STARTED")));
        mvc.perform(get(adminUrl + "/activity").with(FREE_LEARNER)).andExpect(status().isForbidden());
    }

    @Test
    void exercisesFullAdminAndLearnerJourneysAcrossAllModules() throws Exception {
        // 1. Seed idempotency + role boundary + Analytics honest empty state
        assertThat(jdbc.queryForObject("SELECT count(*) FROM vocabulary_card", Integer.class)).isEqualTo(41);

        mvc.perform(get("/api/v1/admin/learners").with(FREE_LEARNER))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("ACCESS_DENIED"));

        mvc.perform(get("/api/v1/analytics/overview").with(NEW_LEARNER))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.hasHistory").value(false));

        String onboardingBody = """
            {"goal":"WORK","currentLevel":"A2","dailyMinutes":15}
            """;
        mvc.perform(put("/api/v1/learner/onboarding").with(NEW_LEARNER)
                .contentType(MediaType.APPLICATION_JSON).content(onboardingBody))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.goal").value("WORK"));
        mvc.perform(put("/api/v1/learner/onboarding").with(NEW_LEARNER)
                .contentType(MediaType.APPLICATION_JSON).content(onboardingBody))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.dailyMinutes").value(15));

        // 2. Entitlement matrix + Plus pack gate + Admin grant & revoke + concurrency quota race
        mvc.perform(get("/api/v1/entitlements").with(PLUS_LEARNER))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.entitlements[?(@.featureKey=='vocabulary.plus-packs')].granted", contains(true)))
            .andExpect(jsonPath("$.entitlements[?(@.featureKey=='lesson.youtube.create')].limit", contains(6)))
            .andExpect(jsonPath("$.entitlements[?(@.featureKey=='lesson.youtube.create')].used", contains(0)))
            .andExpect(jsonPath("$.entitlements[?(@.featureKey=='lesson.youtube.create')].remaining", contains(6)))
            .andExpect(jsonPath("$.entitlements[?(@.featureKey=='lesson.youtube.create')].granted", contains(true)))
            .andExpect(jsonPath("$.entitlements[?(@.featureKey=='lesson.youtube.create')].resetAt", contains(not(nullValue()))));

        mvc.perform(get("/api/v1/entitlements").with(ADMIN))
            .andExpect(status().isForbidden());

        mvc.perform(get("/api/v1/learner/entitlements").with(PLUS_LEARNER))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.entitlements[?(@.featureKey=='vocabulary.plus-packs')].granted", contains(true)));

        mvc.perform(get("/api/v1/learner/entitlements").with(FREE_LEARNER))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.entitlements[?(@.featureKey=='toeic.full-access')].granted", contains(false)))
            .andExpect(jsonPath("$.entitlements[?(@.featureKey=='lesson.youtube.create')].limit", contains(2)))
            .andExpect(jsonPath("$.entitlements[?(@.featureKey=='lesson.youtube.create')].used", contains(0)))
            .andExpect(jsonPath("$.entitlements[?(@.featureKey=='lesson.youtube.create')].remaining", contains(2)))
            .andExpect(jsonPath("$.entitlements[?(@.featureKey=='lesson.youtube.create')].granted", contains(true)));

        String plusPackId = "50000000-0000-0000-0000-000000000212";
        mvc.perform(get("/api/v1/vocabulary/packs/" + plusPackId + "/units").with(FREE_LEARNER))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("FEATURE_ENTITLEMENT_REQUIRED"))
            .andExpect(jsonPath("$.featureKey").value("vocabulary.plus-packs"));
        UUID plusUnitId = jdbc.queryForObject(
            "SELECT id FROM vocabulary_unit WHERE pack_id = ? ORDER BY position LIMIT 1", UUID.class, UUID.fromString(plusPackId));
        mvc.perform(get("/api/v1/vocabulary/units/" + plusUnitId).with(FREE_LEARNER))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("FEATURE_ENTITLEMENT_REQUIRED"))
            .andExpect(jsonPath("$.featureKey").value("vocabulary.plus-packs"))
            .andExpect(jsonPath("$.entries").doesNotExist())
            .andExpect(jsonPath("$.modeAvailability").doesNotExist());

        // Plus learner streams gated entry audio
        mvc.perform(get("/api/v1/vocabulary/entries/50000000-0000-0000-0000-000000000239/media/50000000-0000-0000-0000-000000000101")
                .with(PLUS_LEARNER))
            .andExpect(status().isOk());

        UUID freeLearnerId = UUID.fromString("30000000-0000-0000-0000-000000000002");
        String planUrl = "/api/v1/admin/entitlements/learners/" + freeLearnerId + "/plan";
        mvc.perform(get(planUrl).with(FREE_LEARNER)).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/entitlements/learners/" + UUID.randomUUID() + "/plan").with(ADMIN))
            .andExpect(status().isNotFound());
        mvc.perform(put(planUrl).with(ADMIN)
                .contentType(MediaType.APPLICATION_JSON).content("""
                    {"tier":"PLUS","durationDays":3}
                    """))
            .andExpect(status().isBadRequest());
        mvc.perform(put(planUrl).with(ADMIN)
                .contentType(MediaType.APPLICATION_JSON).content("""
                    {"tier":"PLUS","durationDays":30}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.tier").value("PLUS"))
            .andExpect(jsonPath("$.history[0].tier").value("PLUS"))
            .andExpect(jsonPath("$.history.length()").value(3));

        mvc.perform(get("/api/v1/vocabulary/packs/" + plusPackId + "/units").with(FREE_LEARNER))
            .andExpect(status().isOk());
        mvc.perform(get("/api/v1/vocabulary/units/" + plusUnitId).with(FREE_LEARNER))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(plusUnitId.toString()))
            .andExpect(jsonPath("$.accessMode").value("FEATURE"))
            .andExpect(jsonPath("$.requiredFeatureKey").value("vocabulary.plus-packs"))
            .andExpect(jsonPath("$.level").isNotEmpty())
            .andExpect(jsonPath("$.entries").isNotEmpty())
            .andExpect(jsonPath("$.modeAvailability.LISTEN_WRITE").isNumber());

        mvc.perform(put(planUrl).with(ADMIN)
                .contentType(MediaType.APPLICATION_JSON).content("""
                    {"tier":"FREE"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.tier").value("FREE"))
            .andExpect(jsonPath("$.history[0].tier").value("FREE"))
            .andExpect(jsonPath("$.history[1].tier").value("PLUS"))
            .andExpect(jsonPath("$.history.length()").value(4));

        mvc.perform(get("/api/v1/vocabulary/packs/" + plusPackId + "/units").with(FREE_LEARNER))
            .andExpect(status().isForbidden());

        // Concurrent quota race on chat.tutor (set free remaining=1 -> 4 already used out of 5? Actually FREE max=10 -> consume 9 first)
        for (int i = 0; i < 9; i++) {
            entitlements.consumeQuota(freeLearnerId, FeatureKey.of("chat.tutor"), "warmup-" + i);
        }
        try (var pool = Executors.newFixedThreadPool(2)) {
            CountDownLatch ready = new CountDownLatch(2);
            CountDownLatch start = new CountDownLatch(1);
            var call1 = pool.submit(() -> {
                ready.countDown();
                start.await();
                return mvc.perform(post("/api/v1/chat/ask").with(FREE_LEARNER)
                        .header("Idempotency-Key", "race-op-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                            {"learnerLevel":"B1","question":"Explain present simple"}
                            """))
                    .andReturn().getResponse().getStatus();
            });
            var call2 = pool.submit(() -> {
                ready.countDown();
                start.await();
                return mvc.perform(post("/api/v1/chat/ask").with(FREE_LEARNER)
                        .header("Idempotency-Key", "race-op-2")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                            {"learnerLevel":"B1","question":"Explain past simple"}
                            """))
                    .andReturn().getResponse().getStatus();
            });
            ready.await();
            start.countDown();
            List<Integer> statuses = List.of(call1.get(), call2.get());
            assertThat(statuses).containsExactlyInAnyOrder(200, 403);
        }

        // 3. Vocabulary 6-mode study session (revision conflict + idempotent submit) & Personal Collections + SRS
        String startKey = UUID.randomUUID().toString();
        MvcResult startVocab = mvc.perform(post("/api/v1/vocabulary/units/50000000-0000-0000-0000-000000000221/sessions")
                .with(PLUS_LEARNER)
                .header("Idempotency-Key", startKey)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"mode":"CHOOSE_MEANING","limit":3}
                    """))
            .andExpect(status().isCreated())
            .andReturn();
        JsonNode vocabSession = json.readTree(startVocab.getResponse().getContentAsString());
        String vocabSessionId = vocabSession.path("id").asText();
        long vocabRevision = vocabSession.path("revision").asLong();

        // Build valid answers for CHOOSE_MEANING
        Map<String, String> vocabAnswers = new LinkedHashMap<>();
        for (JsonNode q : vocabSession.path("questions")) {
            vocabAnswers.put(q.path("id").asText(), q.path("options").get(0).path("key").asText());
        }
        String saveAnswersJson = json.writeValueAsString(Map.of("revision", 999L, "answers", vocabAnswers));
        mvc.perform(put("/api/v1/vocabulary/sessions/" + vocabSessionId + "/answers")
                .with(PLUS_LEARNER).contentType(MediaType.APPLICATION_JSON).content(saveAnswersJson))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("STALE_REVISION"));

        MvcResult savedVocab = mvc.perform(put("/api/v1/vocabulary/sessions/" + vocabSessionId + "/answers")
                .with(PLUS_LEARNER).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("revision", vocabRevision, "answers", vocabAnswers))))
            .andExpect(status().isOk())
            .andReturn();
        long nextVocabRev = json.readTree(savedVocab.getResponse().getContentAsString()).path("revision").asLong();

        String submitVocabKey = UUID.randomUUID().toString();
        mvc.perform(post("/api/v1/vocabulary/sessions/" + vocabSessionId + "/submit")
                .with(PLUS_LEARNER).header("Idempotency-Key", submitVocabKey)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("revision", nextVocabRev))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("SUBMITTED"));

        // GUESS_WORD wire contract: replayed hint consumes once, checked feedback survives GET.
        JsonNode guess = json.readTree(mvc.perform(post("/api/v1/vocabulary/units/50000000-0000-0000-0000-000000000221/sessions")
                .with(PLUS_LEARNER).header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON).content("{\"mode\":\"GUESS_WORD\",\"limit\":2}"))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.checkedFeedback").isEmpty())
            .andExpect(jsonPath("$.questions[0].unitId").value("50000000-0000-0000-0000-000000000221"))
            .andExpect(jsonPath("$.questions[0].ipaUk").value(nullValue()))
            .andExpect(jsonPath("$.questions[0].audioId").value(nullValue()))
            .andReturn().getResponse().getContentAsString());
        String guessUrl = "/api/v1/vocabulary/sessions/" + guess.path("id").asText();
        String guessQuestionId = guess.path("questions").get(0).path("id").asText();
        String hintKey = UUID.randomUUID().toString();
        for (int attempt = 0; attempt < 2; attempt++) {
            mvc.perform(post(guessUrl + "/questions/" + guessQuestionId + "/hint")
                    .with(PLUS_LEARNER).header("Idempotency-Key", hintKey))
                .andExpect(status().isOk()).andExpect(jsonPath("$.hintsUsed").value(1));
        }
        mvc.perform(get(guessUrl).with(PLUS_LEARNER))
            .andExpect(status().isOk()).andExpect(jsonPath("$.revision").value(guess.path("revision").asLong()))
            .andExpect(jsonPath("$.questions[0].hintsUsed").value(1));
        mvc.perform(get(guessUrl).with(NEW_LEARNER)).andExpect(status().isNotFound());
        mvc.perform(post(guessUrl + "/questions/" + guessQuestionId + "/check").with(PLUS_LEARNER)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("revision", guess.path("revision").asLong(), "giveUp", true))))
            .andExpect(status().isOk()).andExpect(jsonPath("$.gaveUp").value(true))
            .andExpect(jsonPath("$.unitId").value("50000000-0000-0000-0000-000000000221"));
        mvc.perform(get(guessUrl).with(PLUS_LEARNER))
            .andExpect(status().isOk()).andExpect(jsonPath("$.result").value(nullValue()))
            .andExpect(jsonPath("$.checkedFeedback.length()").value(1))
            .andExpect(jsonPath("$.checkedFeedback[0].questionId").value(guessQuestionId))
            .andExpect(jsonPath("$.checkedFeedback[0].gaveUp").value(true))
            .andExpect(jsonPath("$.checkedFeedback[0].correct").value(false))
            .andExpect(jsonPath("$.checkedFeedback[0].correctAnswer").isNotEmpty());

        // Save two distinct senses of "bank" & manage custom collection without deleting orphaned cards
        MvcResult colRes = mvc.perform(post("/api/v1/vocabulary/collections").with(FREE_LEARNER)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"name":"Senses of Bank","coverPreset":"BLUE_BOOK"}
                    """))
            .andExpect(status().isCreated())
            .andReturn();
        String customColId = json.readTree(colRes.getResponse().getContentAsString()).path("id").asText();

        mvc.perform(post("/api/v1/vocabulary/saved-items").with(FREE_LEARNER)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"term":"bank","partOfSpeech":"n","meaningVi":"ngân hàng","definitionEn":"financial institution","sourceContextType":"VOCABULARY_ENTRY","sourceEntryId":"50000000-0000-0000-0000-000000000237","senseIndex":0,"collectionIds":["%s"]}
                    """.formatted(customColId)))
            .andExpect(status().isOk());

        mvc.perform(post("/api/v1/vocabulary/saved-items").with(FREE_LEARNER)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"term":"bank","partOfSpeech":"n","meaningVi":"bờ sông","definitionEn":"river bank","sourceContextType":"VOCABULARY_ENTRY","sourceEntryId":"50000000-0000-0000-0000-000000000237","senseIndex":1,"collectionIds":["%s"]}
                    """.formatted(customColId)))
            .andExpect(status().isOk());

        mvc.perform(get("/api/v1/vocabulary/collections/" + customColId + "/items").with(FREE_LEARNER))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.total").value(2));

        mvc.perform(delete("/api/v1/vocabulary/collections/" + customColId).with(FREE_LEARNER))
            .andExpect(status().isNoContent());

        // Cross-learner read on PLUS learner's collection returns 404
        mvc.perform(get("/api/v1/vocabulary/collections/50000000-0000-0000-0000-000000000252/items").with(FREE_LEARNER))
            .andExpect(status().isNotFound());

        // SRS Review idempotency + payload mismatch conflict
        String reviewKey = UUID.randomUUID().toString();
        String reviewCardId = "50000000-0000-0004-0000-00000000000b";
        mvc.perform(post("/api/v1/vocabulary/cards/" + reviewCardId + "/review").with(PLUS_LEARNER)
                .header("Idempotency-Key", reviewKey)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"rating":"GOOD","expectedReviewCount":0}
                    """))
            .andExpect(status().isOk());

        mvc.perform(post("/api/v1/vocabulary/cards/" + reviewCardId + "/review").with(PLUS_LEARNER)
                .header("Idempotency-Key", reviewKey)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"rating":"AGAIN","expectedReviewCount":0}
                    """))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("IDEMPOTENCY_CONFLICT"));

        // 3b. Flashcard deck & review + GUESS_WORD hint/check + pack-wide multi-mode session
        String vocabUnitId = "50000000-0000-0000-0000-000000000221";
        MvcResult flashDeckRes = mvc.perform(get("/api/v1/vocabulary/flashcards")
                .param("unitId", vocabUnitId)
                .with(PLUS_LEARNER))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items[0].term").isNotEmpty())
            .andExpect(jsonPath("$.items[0].srsState").value("NEW"))
            .andReturn();
        String firstFlashEntryId = json.readTree(flashDeckRes.getResponse().getContentAsString())
            .path("items").get(0).path("entryId").asText();

        mvc.perform(post("/api/v1/vocabulary/entries/" + firstFlashEntryId + "/flashcard-review")
                .with(PLUS_LEARNER)
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"rating\":\"GOOD\",\"expectedReviewCount\":0}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.reviewCount").value(1))
            .andExpect(jsonPath("$.srsState").value("LEARNING"));

        MvcResult guessRes = mvc.perform(post("/api/v1/vocabulary/units/" + vocabUnitId + "/sessions")
                .with(PLUS_LEARNER)
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"mode\":\"GUESS_WORD\",\"limit\":2}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.questions[0].maskedTerm").isNotEmpty())
            .andReturn();
        JsonNode guessNode = json.readTree(guessRes.getResponse().getContentAsString());
        String guessSessionId = guessNode.path("id").asText();
        String guessQid = guessNode.path("questions").get(0).path("id").asText();
        long guessRev = guessNode.path("revision").asLong();

        mvc.perform(post("/api/v1/vocabulary/sessions/" + guessSessionId + "/questions/" + guessQid + "/hint")
                .with(PLUS_LEARNER))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.hintsUsed").value(1));

        MvcResult checkRes = mvc.perform(post("/api/v1/vocabulary/sessions/" + guessSessionId + "/questions/" + guessQid + "/check")
                .with(PLUS_LEARNER)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("revision", guessRev, "giveUp", true))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.correct").value(false))
            .andExpect(jsonPath("$.gaveUp").value(true))
            .andReturn();
        long afterCheckRev = json.readTree(checkRes.getResponse().getContentAsString()).path("revision").asLong();

        mvc.perform(post("/api/v1/vocabulary/sessions/" + guessSessionId + "/submit")
                .with(PLUS_LEARNER)
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("revision", afterCheckRev))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("SUBMITTED"));

        // Pack-wide MIXED session (ensures CurriculumCompletionListener handles unitId == null)
        MvcResult packSessRes = mvc.perform(post("/api/v1/vocabulary/packs/" + plusPackId + "/sessions")
                .with(PLUS_LEARNER)
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"mode\":\"MIXED\",\"modes\":[\"CHOOSE_MEANING\",\"GUESS_WORD\"],\"limit\":5}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.unitId").value(nullValue()))
            .andReturn();
        JsonNode packSessNode = json.readTree(packSessRes.getResponse().getContentAsString());
        mvc.perform(post("/api/v1/vocabulary/sessions/" + packSessNode.path("id").asText() + "/submit")
                .with(PLUS_LEARNER)
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("revision", packSessNode.path("revision").asLong()))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("SUBMITTED"));

        // 4. Lesson published catalog + dictation masking + completion + shadowing constraints & silent submission
        mvc.perform(get("/api/v1/lessons").with(FREE_LEARNER))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items[?(@.id=='50000000-0000-0000-0000-000000000402')]").isEmpty());

        mvc.perform(get("/api/v1/lessons/50000000-0000-0000-0000-000000000401/activities/50000000-0000-0000-0000-000000000412")
                .with(FREE_LEARNER))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.sentences[0].expectedText").value(nullValue()));

        mvc.perform(post("/api/v1/lessons/50000000-0000-0000-0000-000000000401/activities/50000000-0000-0000-0000-000000000412/dictation/attempts")
                .with(FREE_LEARNER).header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"sentenceId":"50000000-0000-0000-0000-000000000421","answer":"Welcome to Lyreo."}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.serverScore").value(100));

        mvc.perform(post("/api/v1/lessons/50000000-0000-0000-0000-000000000401/activities/50000000-0000-0000-0000-000000000412/dictation/attempts")
                .with(FREE_LEARNER).header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"sentenceId":"50000000-0000-0000-0000-000000000422","answer":"Let us practice listening every day."}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.activityCompleted").value(true));

        mvc.perform(get("/api/v1/lessons/50000000-0000-0000-0000-000000000401/activities/50000000-0000-0000-0000-000000000413/shadowing/sentences/50000000-0000-0000-0000-000000000421/constraints")
                .param("revision", "1").with(PLUS_LEARNER))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.maxDurationSeconds").isNumber());

        var silentFile = new MockMultipartFile("audio", "silent.wav", "audio/wav", silentWavBytes());
        mvc.perform(multipart("/api/v1/lessons/50000000-0000-0000-0000-000000000401/activities/50000000-0000-0000-0000-000000000413/shadowing/sentences/50000000-0000-0000-0000-000000000421/attempts")
                .file(silentFile)
                .param("revision", "1")
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .with(PLUS_LEARNER))
            .andExpect(status().isAccepted())
            .andExpect(jsonPath("$.attemptId").isNotEmpty());

        // 5. TOEIC Part drill + session discovery + raw score null scaled fields
        MvcResult toeicStart = mvc.perform(post("/api/v1/toeic/catalog/60000000-0000-0000-0000-000000000201/sessions")
                .with(PLUS_LEARNER).header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"mode":"DRILL","parts":[5]}
                    """))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.questions.length()").value(30))
            .andReturn();
        JsonNode toeicSession = json.readTree(toeicStart.getResponse().getContentAsString());
        String toeicSessionId = toeicSession.path("id").asText();
        long toeicRevision = toeicSession.path("revision").asLong();

        mvc.perform(get("/api/v1/assessment-sessions").param("domain", "toeic").param("status", "OPEN")
                .with(PLUS_LEARNER))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items[?(@.id=='" + toeicSessionId + "')]").isNotEmpty());

        mvc.perform(post("/api/v1/assessment-sessions/" + toeicSessionId + "/submit").with(PLUS_LEARNER)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("revision", toeicRevision))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.result.listeningScaledScore").value(nullValue()))
            .andExpect(jsonPath("$.result.readingScaledScore").value(nullValue()));

        // 6. Admin Curriculum CRUD + Admin Gamification read & adjustment
        MvcResult adminPathRes = mvc.perform(post("/api/v1/admin/curriculum/paths").with(ADMIN)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"code":"SECOND_PATH","name":"Secondary Listening","level":"B1","description":"Shares lesson 401","status":"PUBLISHED","sections":[{"title":"Step 1","position":1,"items":[{"position":1,"contentType":"LESSON","contentReferenceId":"50000000-0000-0000-0000-000000000401","required":true,"unlockRule":"NONE"}]}]}
                    """))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.status").value("PUBLISHED"))
            .andReturn();
        String secondPathId = json.readTree(adminPathRes.getResponse().getContentAsString()).path("id").asText();

        // Free learner (not enrolled in SECOND_PATH) completed lesson 401 above; enrollment check still shows NOT_ENROLLED / 0 completed
        mvc.perform(get("/api/v1/curriculum/paths/" + secondPathId).with(FREE_LEARNER))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.enrollmentStatus").value(nullValue()));

        MvcResult beforeGamRes = mvc.perform(get("/api/v1/admin/gamification/learners/30000000-0000-0000-0000-000000000001").with(ADMIN))
                .andExpect(status().isOk())
                .andReturn();
        int beforeDiamonds = json.readTree(beforeGamRes.getResponse().getContentAsString()).path("diamondBalance").asInt();

        mvc.perform(post("/api/v1/admin/gamification/learners/30000000-0000-0000-0000-000000000001/diamonds").with(ADMIN)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount":25,"reason":"E2E QA bonus","idempotencyKey":"e2e-admin-bonus-1"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.balance").value(beforeDiamonds + 25));

        mvc.perform(get("/api/v1/admin/gamification/learners/30000000-0000-0000-0000-000000000001").with(ADMIN))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.diamondBalance").value(beforeDiamonds + 25))
            .andExpect(jsonPath("$.transactions[0].reason").value("E2E QA bonus"));

        mvc.perform(get("/api/v1/analytics/overview").with(FREE_LEARNER))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.hasHistory").value(true));

        // 7. Admin Gamification, Entitlements, Analytics, Chat Telemetry & Content Media
        mvc.perform(get("/api/v1/admin/gamification/missions").with(ADMIN))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[?(@.code=='DAILY_SHADOWING_3')]").isNotEmpty());
        mvc.perform(get("/api/v1/admin/gamification/achievements").with(ADMIN))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[?(@.code=='TEN_LESSONS')]").isNotEmpty());
        mvc.perform(get("/api/v1/admin/gamification/reward-policy").with(ADMIN))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.ruleVersion").isNotEmpty());
        mvc.perform(put("/api/v1/admin/gamification/reward-policy").with(ADMIN)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"directLessonActivityDiamondsEnabled":true,"xpPerLevel":120,"xpGrowthPerLevel":20,"maxLevel":99,"xpLevelMultiplier":1.03,"milestoneInterval":5,"milestoneDiamondBase":15,"milestoneDiamondGrowth":10}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.xpPerLevel").value(120))
            .andExpect(jsonPath("$.ruleVersion").isNotEmpty());
        mvc.perform(get("/api/v1/admin/notifications/activity").param("category", "REWARD").with(ADMIN))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items[*].action").value(hasItems("REWARD_POLICY_UPDATED")));

        // ADMIN cannot access learner-only routes, while /api/v1/lexicon/** allows both ADMIN and LEARNER
        mvc.perform(get("/api/v1/lessons").with(ADMIN)).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/gamification/summary").with(ADMIN)).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/lexicon/search").param("q", "work").with(ADMIN)).andExpect(status().isOk());
        mvc.perform(get("/api/v1/admin/entitlements/features").with(ADMIN))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(8));
        mvc.perform(get("/api/v1/admin/entitlements/quotas").with(ADMIN))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[?(@.featureKey=='chat.tutor')]").isNotEmpty());
        mvc.perform(get("/api/v1/admin/entitlements/audit").with(ADMIN))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$").isArray());
        mvc.perform(get("/api/v1/admin/analytics/summary").with(ADMIN))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.activeLearners7d").isNumber());
        // Lesson practice routes enforce FEATURE access on Plus lessons (B3)
        UUID plusLessonId = UUID.fromString("50000000-0000-0000-0000-000000000405");
        jdbc.update(
            "UPDATE lesson_metadata SET access_mode = 'FEATURE', required_feature_key = 'lesson.plus-lessons' WHERE lesson_id = ?",
            plusLessonId
        );
        UUID plusSentenceId = jdbc.queryForObject(
            "SELECT id FROM lesson_sentence WHERE lesson_id = ? ORDER BY position LIMIT 1",
            UUID.class,
            plusLessonId
        );
        UUID plusWatchId = jdbc.queryForObject(
            "SELECT id FROM lesson_activity WHERE lesson_id = ? AND activity_type = 'WATCH' LIMIT 1",
            UUID.class,
            plusLessonId
        );
        UUID plusDictId = jdbc.queryForObject(
            "SELECT id FROM lesson_activity WHERE lesson_id = ? AND activity_type = 'DICTATION' LIMIT 1",
            UUID.class,
            plusLessonId
        );
        mvc.perform(get("/api/v1/lessons/" + plusLessonId + "/attempts").with(FREE_LEARNER))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("FEATURE_ENTITLEMENT_REQUIRED"));
        mvc.perform(post("/api/v1/lessons/" + plusLessonId + "/activities/" + plusWatchId + "/complete").with(FREE_LEARNER))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("FEATURE_ENTITLEMENT_REQUIRED"));
        mvc.perform(post("/api/v1/lessons/" + plusLessonId + "/activities/" + plusDictId + "/dictation/attempts")
                .with(FREE_LEARNER)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"sentenceId\":\"" + plusSentenceId + "\",\"answer\":\"test\"}"))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("FEATURE_ENTITLEMENT_REQUIRED"));
        jdbc.update(
            "UPDATE lesson_metadata SET access_mode = 'PUBLIC', required_feature_key = NULL WHERE lesson_id = ?",
            plusLessonId
        );

        mvc.perform(put("/api/v1/admin/entitlements/quotas").with(ADMIN)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"featureKey":"chat.tutor","tier":"FREE","limitType":"PERIOD_USAGE","periodUnit":"DAY","maxAmount":10,"policyVersion":"v2"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.policyVersion").value("v2"));
        mvc.perform(get("/api/v1/admin/notifications/activity").param("category", "OTHER").with(ADMIN))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items[*].action").value(hasItems("QUOTA_UPDATED")));

        jdbc.update("""
            INSERT INTO ai_provider (id, code, display_name, enabled, encrypted_api_key)
            VALUES (?, 'DEEPSEEK', 'DeepSeek', true, 'test-key')
            ON CONFLICT (code) DO UPDATE SET enabled = true, encrypted_api_key = 'test-key'
            """, UUID.randomUUID());
        jdbc.update("""
            INSERT INTO ai_invocation(id, capability, provider_code, model, status, request_hash, started_at)
            VALUES (?, 'GENERAL_LLM', 'DEEPSEEK', 'deepseek-chat', 'FAILED', 'dash-health-test', now())
            """, UUID.randomUUID());

        mvc.perform(get("/api/v1/admin/analytics/dashboard").param("days", "14").with(ADMIN))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.period.days").value(14))
            .andExpect(jsonPath("$.dailySeries.length()").value(14))
            .andExpect(jsonPath("$.kpis.totalLearners").isNumber())
            .andExpect(jsonPath("$.kpis.activePlusLearners").isNumber())
            .andExpect(jsonPath("$.operations.aiProvidersUnhealthy").value(org.hamcrest.Matchers.greaterThanOrEqualTo(1)))
            .andExpect(jsonPath("$.contentInventory.curriculumPathsPublished").isNumber())
            .andExpect(jsonPath("$.topCurriculumPaths").isArray());
        mvc.perform(get("/api/v1/admin/analytics/dashboard").with(FREE_LEARNER))
            .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/chat/summary").with(ADMIN))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.totalConversations").isNumber());
        mvc.perform(get("/api/v1/admin/content-media").with(ADMIN))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items[?(@.filename=='vocab-coffee-ordering.webp')]").isNotEmpty());
    }

    private static RequestPostProcessor auth(String subject, String email, String role) {
        return jwt()
            .jwt(token -> token.subject(subject).claim("email", email))
            .authorities(new SimpleGrantedAuthority("ROLE_" + role));
    }

    private static void writeBlob(String sha, byte[] payload) throws IOException {
        Path target = storageRoot.resolve("media").resolve("sha256").resolve(sha.substring(0, 2)).resolve(sha);
        Files.createDirectories(target.getParent());
        Files.write(target, payload);
    }

    private static byte[] silentWavBytes() {
        byte[] samples = new byte[3200];
        ByteBuffer buf = ByteBuffer.allocate(44 + samples.length).order(ByteOrder.LITTLE_ENDIAN);
        buf.put(new byte[]{'R', 'I', 'F', 'F'});
        buf.putInt(36 + samples.length);
        buf.put(new byte[]{'W', 'A', 'V', 'E', 'f', 'm', 't', ' '});
        buf.putInt(16);
        buf.putShort((short) 1);
        buf.putShort((short) 1);
        buf.putInt(16000);
        buf.putInt(32000);
        buf.putShort((short) 2);
        buf.putShort((short) 16);
        buf.put(new byte[]{'d', 'a', 't', 'a'});
        buf.putInt(samples.length);
        buf.put(samples);
        return buf.array();
    }

    private static byte[] samplePngBytes() throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.write(new byte[]{(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'});
        ByteBuffer ihdr = ByteBuffer.allocate(13);
        ihdr.putInt(16);
        ihdr.putInt(16);
        ihdr.put((byte) 8);
        ihdr.put((byte) 2);
        ihdr.put((byte) 0);
        ihdr.put((byte) 0);
        ihdr.put((byte) 0);
        writePngChunk(out, new byte[]{'I', 'H', 'D', 'R'}, ihdr.array());

        byte[] row = new byte[1 + 16 * 3];
        row[0] = 0;
        for (int x = 0; x < 16; x++) {
            row[1 + x * 3] = 0x0f;
            row[1 + x * 3 + 1] = 0x76;
            row[1 + x * 3 + 2] = 0x6e;
        }
        ByteArrayOutputStream raw = new ByteArrayOutputStream();
        for (int y = 0; y < 16; y++) {
            raw.write(row);
        }
        var deflater = new java.util.zip.Deflater(java.util.zip.Deflater.BEST_COMPRESSION);
        deflater.setInput(raw.toByteArray());
        deflater.finish();
        ByteArrayOutputStream compressed = new ByteArrayOutputStream();
        byte[] tmp = new byte[256];
        while (!deflater.finished()) {
            int n = deflater.deflate(tmp);
            compressed.write(tmp, 0, n);
        }
        deflater.end();
        writePngChunk(out, new byte[]{'I', 'D', 'A', 'T'}, compressed.toByteArray());
        writePngChunk(out, new byte[]{'I', 'E', 'N', 'D'}, new byte[0]);
        return out.toByteArray();
    }

    private static void writePngChunk(ByteArrayOutputStream out, byte[] kind, byte[] data) throws IOException {
        out.write(ByteBuffer.allocate(4).putInt(data.length).array());
        out.write(kind);
        out.write(data);
        CRC32 crc = new CRC32();
        crc.update(kind);
        crc.update(data);
        out.write(ByteBuffer.allocate(4).putInt((int) crc.getValue()).array());
    }

    private static String sha256(byte[] data) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(data));
    }
}
