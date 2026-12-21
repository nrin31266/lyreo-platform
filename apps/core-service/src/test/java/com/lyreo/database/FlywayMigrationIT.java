package com.lyreo.database;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.UUID;
import com.lyreo.ai.infrastructure.persistence.JdbcAiAdminRepository;
import com.lyreo.analytics.infrastructure.persistence.JdbcAnalyticsProjectionRepository;
import com.lyreo.lexicon.infrastructure.persistence.JdbcLexiconRepository;
import com.lyreo.lexicon.api.LexiconController;
import com.lyreo.lexicon.application.LexiconSearchService;
import com.lyreo.lexicon.domain.LexiconSearchResult.MatchType;
import com.lyreo.grammar.infrastructure.persistence.JdbcGrammarCatalogSource;
import com.lyreo.toeic.infrastructure.persistence.JdbcToeicEditorSource;
import com.lyreo.assessment.infrastructure.persistence.JdbcQuestionSource;
import com.lyreo.entitlement.api.FeatureKey;
import com.lyreo.entitlement.application.internal.DefaultEntitlementService;
import com.lyreo.entitlement.infrastructure.persistence.JdbcFeatureRepository;
import com.lyreo.entitlement.infrastructure.persistence.JdbcLearnerPlanRepository;
import com.lyreo.contracts.toeic.ToeicAttemptCompletedEvent;
import com.lyreo.gamification.application.MissionEventListener;
import com.lyreo.gamification.application.MissionProgressService;
import com.lyreo.gamification.infrastructure.persistence.JdbcDiamondLedger;
import com.lyreo.gamification.infrastructure.persistence.JdbcMissionProgressRepository;
import com.lyreo.gamification.infrastructure.GamificationConfiguration;
import com.lyreo.vocabulary.application.port.SpacedRepetitionScheduler;
import com.lyreo.vocabulary.infrastructure.persistence.JdbcVocabularyRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Map;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationInfo;
import org.flywaydb.core.api.MigrationState;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.ObjectMapper;

/**
 * Proves the database and testing foundation on fresh PostgreSQL:
 * 1. Testcontainers provisions real PostgreSQL 18 (alpine).
 * 2. Spring Boot Flyway applies the schema baseline and reference data.
 * 3. Asserts migration status, essential schema objects, indexes, constraints, and reference data.
 */
@SpringBootTest(classes = FlywayMigrationIT.TestConfig.class)
class FlywayMigrationIT {

    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:18.6-alpine");

    static {
        postgres.start();
    }

    @Configuration(proxyBeanMethods = false)
    @EnableAutoConfiguration
    @Import({GamificationConfiguration.class, MissionEventListener.class})
    static class TestConfig {
    }

    @Autowired
    private Flyway flyway;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private ApplicationEventPublisher events;

    @Autowired
    private PlatformTransactionManager transactions;

    @Autowired
    private MissionProgressService missionProgressService;

    @Test
    void removingProviderErasesCredentialAndDisablesOnlyItsRoutes() {
        var repository = new com.lyreo.ai.infrastructure.persistence.JdbcAiAdminRepository(
            new NamedParameterJdbcTemplate(jdbcTemplate));
        String code = "REMOVE_" + UUID.randomUUID().toString().replace("-", "");
        UUID provider = repository.saveProvider(code, "Disposable", null, "encrypted", "1234", true);
        repository.saveRoute("GENERAL_LLM", code, "test-model", 1, false, true);
        String other = "KEEP_" + UUID.randomUUID().toString().replace("-", "");
        repository.saveProvider(other, "Keep", null, "keep-secret", "5678", true);
        UUID otherRoute = repository.saveRoute("GENERAL_LLM", other, "other-model", 1, false, true);
        repository.removeProvider(code);
        var removed = repository.providers().stream().filter(p -> p.id().equals(provider)).findFirst().orElseThrow();
        assertThat(removed.enabled()).isFalse();
        assertThat(removed.configured()).isFalse();
        assertThat(removed.keyLast4()).isNull();
        assertThat(jdbcTemplate.queryForObject("SELECT encrypted_api_key FROM ai_provider WHERE id=?", String.class, provider)).isNull();
        assertThat(repository.routes().stream().filter(r -> r.provider().equals(code))).allMatch(r -> !r.enabled());
        assertThat(repository.routes().stream().filter(r -> r.id().equals(otherRoute))).allMatch(r -> r.enabled());
        assertThatThrownBy(() -> repository.removeProvider("MISSING_PROVIDER"))
            .isInstanceOf(com.lyreo.contracts.errors.ResourceNotFoundException.class);
    }

    @Test
    void verifiesConsolidatedBaselineMigrationsSucceeded() {
        MigrationInfo[] applied = flyway.info().applied();

        assertThat(applied).hasSize(41)
            .allSatisfy(migration -> assertThat(migration.getState()).isEqualTo(MigrationState.SUCCESS));

        assertThat(applied[0].getVersion().getVersion()).isEqualTo("001");
        assertThat(applied[0].getDescription()).isEqualTo("baseline schema");

        assertThat(applied[1].getVersion().getVersion()).isEqualTo("002");
        assertThat(applied[1].getDescription()).isEqualTo("reference data");
        assertThat(applied[2].getDescription()).isEqualTo("youtube caption inspection");
        assertThat(applied[3].getDescription()).isEqualTo("learner directory");
        assertThat(applied[4].getDescription()).isEqualTo("learner avatars");
        assertThat(applied[5].getDescription()).isEqualTo("learner avatar portraits");
        assertThat(applied[6].getDescription()).isEqualTo("learner avatar catalog");
        assertThat(applied[7].getDescription()).isEqualTo("admin pronunciation attempt");
        assertThat(applied[8].getDescription()).isEqualTo("admin vocabulary catalog");
        assertThat(applied[9].getDescription()).isEqualTo("learner platform core");
        assertThat(applied[10].getVersion().getVersion()).isEqualTo("011");
        assertThat(applied[10].getDescription()).isEqualTo("platform experience upgrade");
        assertThat(applied[11].getDescription()).isEqualTo("learner membership plan");
        assertThat(applied[12].getDescription()).isEqualTo("learner toeic target");
        assertThat(applied[13].getDescription()).isEqualTo("learner account access");
        assertThat(applied[14].getDescription()).isEqualTo("targeted notifications and admin activity");
        assertThat(applied[15].getDescription()).isEqualTo("notification recipient directory");
        assertThat(applied[16].getDescription()).isEqualTo("notification publication safety");
        assertThat(applied[17].getDescription()).isEqualTo("learner notification read and policy audit");
        assertThat(applied[18].getDescription()).isEqualTo("vocabulary flashcards and guess mode");
        assertThat(applied[19].getDescription()).isEqualTo("pr47 integrity hardening");
        assertThat(applied[19].getChecksum()).isEqualTo(-1291842960);
        assertThat(applied[20].getDescription()).isEqualTo("reconcile wallets and seed lesson audio");
        assertThat(applied[21].getVersion().getVersion()).isEqualTo("022");
        assertThat(applied[21].getDescription()).isEqualTo("lexicon pronunciation audio cache");
        assertThat(applied[22].getVersion().getVersion()).isEqualTo("023");
        assertThat(applied[22].getDescription()).isEqualTo("toeic full listening audio");
        assertThat(applied[23].getVersion().getVersion()).isEqualTo("024");
        assertThat(applied[23].getDescription()).isEqualTo("toeic shared directions");
        assertThat(applied[24].getVersion().getVersion()).isEqualTo("025");
        assertThat(applied[24].getDescription()).isEqualTo("analytics weakness rollup and study time index");
        assertThat(applied[25].getVersion().getVersion()).isEqualTo("026");
        assertThat(applied[25].getDescription()).isEqualTo("tutor llm provider seeds");
        assertThat(applied[26].getVersion().getVersion()).isEqualTo("027");
        assertThat(applied[27].getDescription()).isEqualTo("personal processing limits and reports");
        assertThat(applied[28].getVersion().getVersion()).isEqualTo("029");
        assertThat(applied[28].getDescription()).isEqualTo("notification action route");
        assertThat(applied[29].getVersion().getVersion()).isEqualTo("030");
        assertThat(applied[29].getDescription()).isEqualTo("lesson shelf removed at");
        assertThat(applied[30].getVersion().getVersion()).isEqualTo("031");
        assertThat(applied[30].getDescription()).isEqualTo("unlock catalog public");
        assertThat(applied[31].getDescription()).isEqualTo("lesson shelf organization");
        assertThat(applied[32].getDescription()).isEqualTo("shop catalog inventory");
        assertThat(applied[33].getDescription()).isEqualTo("learner cosmetics and study room");
        assertThat(applied[34].getDescription()).isEqualTo("learner notebook");
        assertThat(applied[35].getDescription()).isEqualTo("learner feedback");
        assertThat(applied[36].getDescription()).isEqualTo("donation settings");
        assertThat(applied[37].getDescription()).isEqualTo("feedback workflow");
        assertThat(applied[38].getDescription()).isEqualTo("learner cosmetic presets");
        assertThat(applied[39].getDescription()).isEqualTo("feedback attachment");
        assertThat(flyway.info().current().getVersion().getVersion()).isEqualTo("041");

        Integer tutorProvidersCount = jdbcTemplate.queryForObject("""
            SELECT COUNT(*) FROM ai_provider
             WHERE code IN ('TUTOR_DEEPSEEK', 'TUTOR_GROQ', 'TUTOR_GEMINI')
               AND enabled = FALSE
               AND encrypted_api_key IS NULL
            """, Integer.class);
        assertThat(tutorProvidersCount).isEqualTo(3);

        Integer studyTimeIndexCount = jdbcTemplate.queryForObject("""
            SELECT COUNT(*) FROM pg_indexes
             WHERE schemaname = 'public'
               AND tablename = 'learner_daily_activity'
               AND indexname = 'idx_learner_daily_activity_date_study_seconds'
            """, Integer.class);
        assertThat(studyTimeIndexCount).isEqualTo(1);

        String userIdNullable = jdbcTemplate.queryForObject("""
            SELECT is_nullable FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'entitlement_audit_log' AND column_name = 'user_id'
            """, String.class);
        assertThat(userIdNullable).isEqualTo("YES");

        Integer walletConstraintCount = jdbcTemplate.queryForObject("""
            SELECT count(*) FROM pg_constraint
             WHERE conname = 'diamond_wallet_non_negative_check'
            """, Integer.class);
        assertThat(walletConstraintCount).isEqualTo(1);
    }

    @Test
    void v021ReconcilesDiamondLedgerAfterTheOriginalV020() {
        String dbName = "v021_reconcile_" + UUID.randomUUID().toString().replace("-", "").substring(0, 8);
        jdbcTemplate.execute("CREATE DATABASE " + dbName);
        String isolatedUrl = postgres.getJdbcUrl().replaceFirst("/[^/?]+(\\?.*)?$", "/" + dbName + "$1");
        var isolatedDs = new org.springframework.jdbc.datasource.DriverManagerDataSource(
            isolatedUrl,
            postgres.getUsername(),
            postgres.getPassword()
        );
        var isolatedJdbc = new JdbcTemplate(isolatedDs);
        try {
            Flyway.configure()
                .dataSource(isolatedDs)
                .target("019")
                .validateMigrationNaming(true)
                .load()
                .migrate();

            UUID learnerId = UUID.randomUUID();
            isolatedJdbc.update(
                "INSERT INTO app_user(id, keycloak_subject) VALUES (?, ?)",
                learnerId, "v020-neg-" + learnerId
            );
            isolatedJdbc.update(
                "INSERT INTO diamond_wallet(learner_id, cached_balance) VALUES (?, -4)",
                learnerId
            );
            isolatedJdbc.update("""
                INSERT INTO diamond_transaction(
                    id, learner_id, transaction_type, amount, idempotency_key, reference_type, created_at
                ) VALUES (?, ?, 'ADMIN_ADJUSTMENT', -4, ?, 'ADMIN_ADJUSTMENT', now())
                """,
                UUID.randomUUID(), learnerId, "neg-debit-" + learnerId
            );

            Flyway.configure()
                .dataSource(isolatedDs)
                .target("020")
                .load()
                .migrate();
            assertThat(isolatedJdbc.queryForObject("""
                SELECT checksum FROM flyway_schema_history WHERE version = '020'
                """, Integer.class)).isEqualTo(-1291842960);

            Flyway.configure()
                .dataSource(isolatedDs)
                .validateMigrationNaming(true)
                .load()
                .migrate();

            Integer walletBalance = isolatedJdbc.queryForObject(
                "SELECT cached_balance FROM diamond_wallet WHERE learner_id = ?",
                Integer.class, learnerId
            );
            Integer ledgerSum = isolatedJdbc.queryForObject(
                "SELECT COALESCE(SUM(amount), 0)::int FROM diamond_transaction WHERE learner_id = ?",
                Integer.class, learnerId
            );
            assertThat(walletBalance).isEqualTo(0);
            assertThat(ledgerSum).isEqualTo(0);
        } finally {
            jdbcTemplate.execute("DROP DATABASE IF EXISTS " + dbName + " WITH (FORCE)");
        }
    }

    @Test
    void inFlightRunningAiInvocationDoesNotMarkProviderUnhealthyOrCountAsError() {
        var named = new NamedParameterJdbcTemplate(jdbcTemplate.getDataSource());
        var analytics = new JdbcAnalyticsProjectionRepository(named);
        var aiAdmin = new JdbcAiAdminRepository(named);

        UUID providerId = UUID.randomUUID();
        String code = "LOCAL_TEST_HEALTH_" + UUID.randomUUID().toString().substring(0, 6).toUpperCase();
        jdbcTemplate.update("""
            INSERT INTO ai_provider(id, code, display_name, base_url, enabled, connection_status)
            VALUES (?, ?, 'Local Health Test', 'http://localhost:8001', true, 'UNKNOWN')
            """, providerId, code);
        // Prior SUCCEEDED invocation followed by a newer RUNNING invocation
        jdbcTemplate.update("""
            INSERT INTO ai_invocation(id, capability, provider_code, model, status, started_at, finished_at, latency_ms)
            VALUES (?, 'CHAT', ?, 'test-model', 'SUCCEEDED', now() - interval '2 minutes', now() - interval '1 minute', 120),
                   (?, 'CHAT', ?, 'test-model', 'RUNNING', now(), NULL, NULL)
            """, UUID.randomUUID(), code, UUID.randomUUID(), code);

        try {
            var provider = aiAdmin.providers().stream()
                .filter(p -> code.equals(p.code()))
                .findFirst()
                .orElseThrow();
            assertThat(provider.connectionStatus()).isEqualTo("HEALTHY");

            var summary = analytics.loadAdminDashboard(java.time.LocalDate.now(ZoneOffset.UTC), 7);
            assertThat(summary.operations().aiErrors24h()).isZero();
            assertThat(summary.operations().aiProvidersUnhealthy()).isZero();
            assertThat(summary.operations().aiProvidersHealthy()).isGreaterThanOrEqualTo(1);
        } finally {
            jdbcTemplate.update("DELETE FROM ai_invocation WHERE provider_code = ?", code);
            jdbcTemplate.update("DELETE FROM ai_provider WHERE id = ?", providerId);
        }
    }

    @Test
    void verifiesEssentialTablesAndHistoricalAdditionsExist() {
        List<String> tables = jdbcTemplate.queryForList(
            """
            SELECT table_name FROM information_schema.tables
            WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
            """,
            String.class
        );

        // Core infrastructure & platform
        assertThat(tables).contains(
            "event_publication",
            "app_user",
            "learner_profile",
            "background_job",
            "data_license",
            "data_source",
            "dataset_release",
            "dataset_import_run",
            "dataset_active_release",
            "entitlement_feature",
            "user_entitlement_grant",
            "learner_plus_period",
            "module_runtime_config",
            "learner_notification_read",
            "reward_policy_audit"
        );

        // AI & Lesson
        assertThat(tables).contains(
            "ai_provider",
            "ai_capability_route",
            "ai_invocation",
            "lesson",
            "lesson_sentence",
            "lesson_word_timestamp",
            "lesson_annotation",
            "lesson_activity",
            "lesson_build_job",
            "lesson_build_job_step",
            "lesson_progress",
            "lesson_practice_attempt",
            "sentence_pronunciation",
            "lesson_activity_progress"
        );

        // Single-generation production content, learner state, and untouched modules.
        assertThat(tables).contains(
            "lexicon_headword",
            "lexicon_entry",
            "lexicon_item",
            "lexicon_form",
            "lexicon_sense",
            "lexicon_pronunciation",
            "lexicon_translation",
            "vocabulary_pack",
            "vocabulary_unit",
            "vocabulary_unit_entry",
            "vocabulary_card",
            "vocabulary_review",
            "media_blob",
            "release_media_asset",
            "media_asset_use",
            "assessment_item",
            "grammar_topic_catalog",
            "grammar_topic_version",
            "grammar_subtopic_catalog",
            "grammar_subtopic_version",
            "grammar_difficulty_level",
            "grammar_difficulty_level_version",
            "grammar_bank_catalog",
            "grammar_bank_version",
            "grammar_membership",
            "grammar_practice_attempt",
            "toeic_test_catalog",
            "toeic_test_version",
            "toeic_stimulus_group",
            "toeic_document",
            "toeic_placement",
            "toeic_attempt",
            "toeic_attempt_answer",
            "speech_attempt",
            "admin_pronunciation_attempt",
            "curriculum_path",
            "curriculum_section",
            "curriculum_item",
            "curriculum_enrollment",
            "curriculum_item_progress",
            "learner_level",
            "diamond_wallet",
            "diamond_transaction",
            "mission_definition",
            "mission_progress",
            "learner_daily_activity",
            "learner_skill_summary",
            "learner_weakness",
            "chat_conversation",
            "chat_message",
            "operation_idempotency_record",
            "consumer_event_receipt",
            "entitlement_quota_policy",
            "entitlement_usage_counter",
            "entitlement_usage_reservation",
            "entitlement_audit_log",
            "vocabulary_release_lineage",
            "vocabulary_entry_progress",
            "vocabulary_entry_review",
            "vocabulary_study_session",
            "vocabulary_collection",
            "vocabulary_collection_item",
            "learner_pronunciation_attempt",
            "xp_transaction",
            "achievement_definition",
            "learner_achievement",
            "learner_achievement_item",
            "learner_streak_day",
            "learner_streak"
        );
        assertThat(tables).doesNotContain(
            "dataset_import", "grammar_topic", "grammar_subtopic", "grammar_bank_set",
            "grammar_question", "grammar_question_membership", "toeic_mock_test",
            "toeic_passage", "toeic_question"
        );
        List<String> retiredColumns = jdbcTemplate.queryForList("""
            SELECT table_name || '.' || column_name FROM information_schema.columns
             WHERE table_schema='public' AND (
                 (table_name='lexicon_entry' AND column_name='normalized_form') OR
                 (table_name='vocabulary_card' AND column_name='lexicon_entry_id') OR
                 (table_name='grammar_practice_attempt' AND column_name='question_id') OR
                 (table_name='toeic_attempt' AND column_name='test_id') OR
                 (table_name='toeic_attempt_answer' AND column_name='question_id'))
            """, String.class);
        assertThat(retiredColumns).isEmpty();
        Integer immutableTruncateGuards = jdbcTemplate.queryForObject("""
            SELECT count(*) FROM pg_trigger
             WHERE tgname LIKE '%_snapshot_no_truncate' AND NOT tgisinternal
            """, Integer.class);
        assertThat(immutableTruncateGuards).isEqualTo(21);
    }

    @Test
    void verifiesRepresentativeIndexesExist() {
        List<String> indexes = jdbcTemplate.queryForList(
            "SELECT indexname FROM pg_indexes WHERE schemaname = 'public'",
            String.class
        );

        // Spring Modulith hash index
        assertThat(indexes).contains("event_publication_serialized_event_hash_idx");

        // Background job indexes
        assertThat(indexes).contains(
            "background_job_claim_idx",
            "background_job_owner_idx",
            "background_job_lease_idx"
        );

        // Historical lesson addition and production content indexes
        assertThat(indexes).contains(
            "lesson_activity_progress_activity_idx",
            "lexicon_entry_lookup_idx",
            "lexicon_form_lookup_idx",
            "lexicon_sense_entry_idx",
            "lexicon_form_entry_idx",
            "lexicon_pronunciation_entry_idx",
            "grammar_membership_topic_idx",
            "toeic_placement_test_idx"
        );
        for (String index : List.of(
            "lexicon_sense_entry_idx",
            "lexicon_form_entry_idx",
            "lexicon_pronunciation_entry_idx"
        )) {
            String definition = jdbcTemplate.queryForObject(
                "SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = ?",
                String.class,
                index
            );
            assertThat(definition).contains("(release_id, entry_id)");
        }
    }

    @Test
    void verifiesReferenceAndRuntimeDefaultDataSeeded() {
        // Grammar difficulty reference catalog (V002)
        Integer grammarDifficultyCount = jdbcTemplate.queryForObject(
            "SELECT COUNT(*) FROM grammar_difficulty_level",
            Integer.class
        );
        assertThat(grammarDifficultyCount).isEqualTo(5);

        // Mission definitions (V002)
        List<String> missionCodes = jdbcTemplate.queryForList(
            "SELECT code FROM mission_definition ORDER BY code",
            String.class
        );
        assertThat(missionCodes).containsExactly(
            "DAILY_GRAMMAR_5",
            "DAILY_LESSON",
            "DAILY_TOEIC",
            "DAILY_VOCAB_10"
        );

        // Lesson processing policy runtime config
        Integer runtimeConfigCount = jdbcTemplate.queryForObject(
            "SELECT COUNT(*) FROM module_runtime_config WHERE owner_module = 'lesson' AND config_key = 'processing-policy'",
            Integer.class
        );
        assertThat(runtimeConfigCount).isEqualTo(1);
    }

    @Test
    void rejectsCrossDomainActivationAndCrossReleaseLexiconChild() {
        UUID lexiconRelease = UUID.randomUUID();
        UUID otherRelease = UUID.randomUUID();
        insertRelease(lexiconRelease, "lexicon", "1.0.0-test", "a".repeat(64));
        insertRelease(otherRelease, "grammar-toeic", "1.0.1-test", "b".repeat(64));
        UUID headword = UUID.randomUUID();
        UUID entry = UUID.randomUUID();
        jdbcTemplate.update("INSERT INTO lexicon_headword(id,language,identity_form) VALUES(?,'en',?)",
            headword, "test-" + headword);
        jdbcTemplate.update("""
            INSERT INTO lexicon_entry(id,release_id,headword_id,package_entry_id,display_form,lookup_form,entry_type)
            VALUES(?,?,?,?,'test','test','WORD')
            """, entry, lexiconRelease, headword, UUID.randomUUID());
        assertThatThrownBy(() -> jdbcTemplate.update("""
            INSERT INTO lexicon_item(id,release_id,entry_id,package_item_id,part_of_speech,pos_title,order_index)
            VALUES(?,?,?,?, 'noun','Noun',1)
            """, UUID.randomUUID(), otherRelease, entry, UUID.randomUUID()))
            .isInstanceOf(Exception.class);
        jdbcTemplate.update("""
            INSERT INTO dataset_import_run(id,release_id,run_type,status,completed_at)
            VALUES(?,?,'APPLY','SUCCEEDED',now())
            """, UUID.randomUUID(), lexiconRelease);

        assertThatThrownBy(() -> jdbcTemplate.update("""
            INSERT INTO dataset_active_release(domain,release_id,activated_by)
            VALUES('grammar-toeic',?,'test')
            """, lexiconRelease)).isInstanceOf(Exception.class);

        jdbcTemplate.update("""
            INSERT INTO dataset_active_release(domain,release_id,activated_by)
            VALUES('lexicon',?,'test')
            ON CONFLICT(domain) DO UPDATE SET release_id=excluded.release_id, activated_by='test'
            """, lexiconRelease);
        assertThatThrownBy(() -> jdbcTemplate.update("""
            INSERT INTO lexicon_item(id,release_id,entry_id,package_item_id,part_of_speech,pos_title,order_index)
            VALUES(?,?,?,?, 'noun','Noun',1)
            """, UUID.randomUUID(), lexiconRelease, entry, UUID.randomUUID()))
            .isInstanceOf(Exception.class);
        assertThatThrownBy(() -> jdbcTemplate.update(
            "UPDATE lexicon_entry SET display_form='changed' WHERE id=?", entry))
            .isInstanceOf(Exception.class);
    }

    @Test
    void translationProvenanceRetainsLegacyNullsAndEnforcesCandidateScopes() {
        UUID release = UUID.randomUUID();
        UUID otherRelease = UUID.randomUUID();
        insertRelease(release, "lexicon", "provenance-" + release.toString().substring(0, 8), "d".repeat(64));
        insertRelease(otherRelease, "lexicon", "provenance-" + otherRelease.toString().substring(0, 8), "e".repeat(64));
        var entry = insertLexiconSearchEntry(release, "provenance", "provenance", "noun");
        var otherEntry = insertLexiconSearchEntry(otherRelease, "other", "other", "noun");
        UUID legacyTranslation = insertCandidateTranslation(release, entry.id(), entry.itemId(),
            null, "ITEM_CANDIDATE", null, null);
        assertThat(jdbcTemplate.queryForMap(
            "SELECT source_pos,source_context FROM lexicon_translation WHERE id=?", legacyTranslation))
            .containsEntry("source_pos", null).containsEntry("source_context", null);
        UUID ambiguous = insertCandidateTranslation(release, entry.id(), null, null,
            "ENTRY_CANDIDATE", "noun", "{\"record_line\":7}");
        assertThat(jdbcTemplate.queryForObject(
            "SELECT source_context->>'record_line' FROM lexicon_translation WHERE id=?", String.class, ambiguous))
            .isEqualTo("7");
        assertThatThrownBy(() -> insertCandidateTranslation(release, entry.id(), null, null,
            "ITEM_CANDIDATE", "noun", "{}"))
            .hasMessageContaining("lexicon_translation_item_candidate_scope");
        assertThatThrownBy(() -> insertCandidateTranslation(release, entry.id(), entry.itemId(), null,
            "ENTRY_CANDIDATE", "noun", "{}"))
            .hasMessageContaining("lexicon_translation_entry_candidate_scope");
        UUID sense = UUID.randomUUID();
        jdbcTemplate.update("""
            INSERT INTO lexicon_sense(id,release_id,entry_id,item_id,package_sense_id,position,
                definition_en,translation_status)
            VALUES(?,?,?,?,?,1,'candidate','MISSING')
            """, sense, release, entry.id(), entry.itemId(), UUID.randomUUID());
        assertThatThrownBy(() -> insertCandidateTranslation(release, entry.id(), entry.itemId(), sense,
            "ITEM_CANDIDATE", "noun", "{}"))
            .hasMessageContaining("lexicon_translation_item_candidate_scope");
        assertThatThrownBy(() -> insertCandidateTranslation(release, entry.id(), entry.itemId(), sense,
            "ENTRY_CANDIDATE", "noun", "{}"))
            .hasMessageContaining("lexicon_translation_entry_candidate_scope");
        for (String context : List.of("[]", "null", "\"text\"", "1")) {
            assertThatThrownBy(() -> insertCandidateTranslation(release, entry.id(), null, null,
                "ENTRY_CANDIDATE", "noun", context))
                .hasMessageContaining("lexicon_translation_source_context_object");
        }
        assertThatThrownBy(() -> insertCandidateTranslation(release, entry.id(), otherEntry.itemId(), null,
            "ITEM_CANDIDATE", "noun", "{}"))
            .isInstanceOf(Exception.class);

        jdbcTemplate.update("""
            INSERT INTO dataset_import_run(id,release_id,run_type,status,completed_at)
            VALUES(?,?,'APPLY','SUCCEEDED',now())
            """, UUID.randomUUID(), release);
        assertThatThrownBy(() -> jdbcTemplate.update(
            "UPDATE lexicon_translation SET source_pos='verb' WHERE id=?", ambiguous))
            .isInstanceOf(Exception.class);
        assertThatThrownBy(() -> jdbcTemplate.update(
            "UPDATE lexicon_translation SET source_context='{}'::jsonb WHERE id=?", ambiguous))
            .isInstanceOf(Exception.class);
        assertThatThrownBy(() -> jdbcTemplate.update(
            "DELETE FROM lexicon_translation WHERE id=?", legacyTranslation))
            .isInstanceOf(Exception.class);
    }

    private UUID insertCandidateTranslation(UUID release, UUID entry, UUID item, UUID sense,
                                            String linkStatus, String sourcePos, String context) {
        UUID id = UUID.randomUUID();
        jdbcTemplate.update("""
            INSERT INTO lexicon_translation(id,release_id,entry_id,item_id,sense_id,package_translation_id,
                word_vi,source,source_scope,link_status,source_pos,source_context)
            VALUES(?,?,?,?,?,?,'candidate','viwiktionary','viwiktionary_gloss',?,?,?::jsonb)
            """, id, release, entry, item, sense, UUID.randomUUID(), linkStatus, sourcePos, context);
        return id;
    }

    @Test
    void rejectsToeicAnswerFromAnotherTestVersion() {
        UUID releaseA = UUID.randomUUID();
        UUID releaseB = UUID.randomUUID();
        insertRelease(releaseA, "grammar-toeic", "toeic-a-test", "c".repeat(64));
        insertRelease(releaseB, "grammar-toeic", "toeic-b-test", "d".repeat(64));
        UUID versionA = insertTestVersion(releaseA, 2020);
        UUID versionB = insertTestVersion(releaseB, 2021);
        UUID catalogA = jdbcTemplate.queryForObject(
            "SELECT id FROM toeic_test_catalog WHERE year=2020 AND test_number=1", UUID.class);
        assertThatThrownBy(() -> jdbcTemplate.update("""
            INSERT INTO toeic_test_version(id,release_id,catalog_id,package_test_id,name,year,test_number,
                                           set_id,total_questions,source_is_free,source_is_hidden)
            VALUES(?,?,?,?,?, 2022, 1, ?, 200, true, false)
            """, UUID.randomUUID(), releaseA, catalogA, UUID.randomUUID(), "Wrong catalog", UUID.randomUUID()))
            .isInstanceOf(Exception.class);
        UUID placementA = insertPlacement(releaseA, versionA);
        UUID placementB = insertPlacement(releaseB, versionB);
        UUID learner = UUID.randomUUID();
        UUID attempt = UUID.randomUUID();
        jdbcTemplate.update("INSERT INTO app_user(id,keycloak_subject) VALUES(?,?)",
            learner, "test-" + learner);
        jdbcTemplate.update("""
            INSERT INTO toeic_attempt(id,learner_id,test_version_id,mode,status)
            VALUES(?, ?, ?, 'FULL_TEST', 'COMPLETED')
            """, attempt, learner, versionA);
        jdbcTemplate.update("""
            INSERT INTO toeic_attempt_answer(attempt_id,placement_id,test_version_id,answer,correct)
            VALUES(?,?,?,'A',true)
            """, attempt, placementA, versionA);
        assertThatThrownBy(() -> jdbcTemplate.update("""
            INSERT INTO toeic_attempt_answer(attempt_id,placement_id,test_version_id,answer,correct)
            VALUES(?,?,?,'A',true)
            """, attempt, placementB, versionA)).isInstanceOf(Exception.class);
    }

    @Test
    void preservesDistinctGrammarBanksFromTheSameSourceYear() {
        UUID release = UUID.randomUUID();
        insertRelease(release, "grammar-toeic", "banks-test", "e".repeat(64));
        UUID first = UUID.randomUUID();
        UUID second = UUID.randomUUID();
        for (UUID catalog : List.of(first, second)) {
            jdbcTemplate.update("""
                INSERT INTO grammar_bank_catalog(
                    id,year,publication_status,access_mode,reconciliation_status
                ) VALUES(?,2026,'DRAFT','PUBLIC','PROVISIONAL')
                """, catalog);
            jdbcTemplate.update("""
                INSERT INTO grammar_bank_version(
                    id,release_id,catalog_id,package_bank_id,name,year,order_index,
                    source_access_level,source_counts
                ) VALUES(?,?,?,?,?,2026,0,'free','{}'::jsonb)
                """, UUID.randomUUID(), release, catalog, UUID.randomUUID(), "Bank " + catalog);
        }
        Integer count = jdbcTemplate.queryForObject(
            "SELECT count(*) FROM grammar_bank_version WHERE release_id=?", Integer.class, release);
        assertThat(count).isEqualTo(2);
    }

    @Test
    void rejectsUrlsAsMediaObjectKeys() {
        assertThatThrownBy(() -> jdbcTemplate.update("""
            INSERT INTO media_blob(sha256,mime_type,size_bytes,storage_object_key)
            VALUES(?,'audio/mpeg',1,'s3://bucket/key')
            """, "e".repeat(64))).isInstanceOf(Exception.class);
        assertThatThrownBy(() -> jdbcTemplate.update("""
            INSERT INTO media_blob(sha256,mime_type,size_bytes,storage_object_key)
            VALUES(?,'audio/mpeg',1,'media/key?sig=abc')
            """, "f".repeat(64))).isInstanceOf(Exception.class);
    }

    @Test
    void evaluatesMembershipExpiryAndDowngradeAgainstPostgres() {
        UUID learner = UUID.randomUUID();
        UUID period = UUID.randomUUID();
        Instant now = Instant.parse("2026-09-27T00:00:00Z");
        jdbcTemplate.update("INSERT INTO app_user(id,keycloak_subject) VALUES(?,?)",
            learner, "membership-" + learner);
        jdbcTemplate.update("""
            INSERT INTO learner_plus_period(id, learner_id, starts_at, ends_at)
            VALUES(?, ?, ?, ?)
            """, period, learner, java.sql.Timestamp.from(now.minusSeconds(60)),
            java.sql.Timestamp.from(now.plusSeconds(60)));
        var named = new NamedParameterJdbcTemplate(jdbcTemplate.getDataSource());
        var service = new DefaultEntitlementService(
            new JdbcFeatureRepository(named), new JdbcLearnerPlanRepository(named),
            Clock.fixed(now, ZoneOffset.UTC));
        FeatureKey key = FeatureKey.of("grammar.advanced");
        assertThat(service.hasFeature(learner, key)).isTrue();
        jdbcTemplate.update("UPDATE learner_plus_period SET ends_at = ? WHERE id = ?",
            java.sql.Timestamp.from(now), period);
        assertThat(service.hasFeature(learner, key)).isFalse();
        assertThatThrownBy(() -> jdbcTemplate.update("""
            INSERT INTO learner_plus_period(learner_id, starts_at, ends_at)
            VALUES(?, ?, ?)
            """, learner, java.sql.Timestamp.from(now.plusSeconds(60)),
            java.sql.Timestamp.from(now.minusSeconds(60)))).isInstanceOf(Exception.class);
    }

    @Test
    void toeicDrillMissionWritesDiamondRewardOnlyOnce() {
        UUID learner = UUID.randomUUID();
        UUID missionId = UUID.fromString("10000000-0000-0000-0000-000000000003");
        jdbcTemplate.update("INSERT INTO app_user(id,keycloak_subject) VALUES(?,?)",
            learner, "mission-" + learner);
        try {
            var named = new NamedParameterJdbcTemplate(jdbcTemplate.getDataSource());
            var service = new MissionProgressService(
                new JdbcMissionProgressRepository(named), new JdbcDiamondLedger(named));
            var listener = new MissionEventListener(service);
            var event = new ToeicAttemptCompletedEvent(
                learner, UUID.randomUUID(), UUID.randomUUID(), "DRILL",
                1, 1, 1, 1, null, null, Instant.now());

            listener.toeic(event);
            listener.toeic(event);

            assertThat(jdbcTemplate.queryForObject("""
                SELECT progress FROM mission_progress
                 WHERE learner_id = ? AND mission_id = '10000000-0000-0000-0000-000000000003'
                """, Integer.class, learner)).isEqualTo(1);
            assertThat(jdbcTemplate.queryForObject("""
                SELECT count(*) FROM diamond_transaction
                 WHERE learner_id = ? AND transaction_type = 'MISSION_REWARD'
                """, Integer.class, learner)).isZero();

            service.claim(learner, missionId);
            assertThat(jdbcTemplate.queryForObject("""
                SELECT count(*) FROM diamond_transaction
                 WHERE learner_id = ? AND transaction_type = 'MISSION_REWARD'
                """, Integer.class, learner)).isEqualTo(1);
            assertThat(jdbcTemplate.queryForObject(
                "SELECT cached_balance FROM diamond_wallet WHERE learner_id = ?",
                Integer.class, learner)).isEqualTo(4);
            assertThatThrownBy(() -> service.claim(learner, missionId))
                .isInstanceOf(com.lyreo.contracts.errors.StateConflictException.class);
        } finally {
            jdbcTemplate.update("DELETE FROM app_user WHERE id = ?", learner);
        }
    }

    @Test
    void toeicDrillMissionPublicationCompletesAndDoesNotDuplicateReward() throws InterruptedException {
        UUID learner = UUID.randomUUID();
        UUID attempt = UUID.randomUUID();
        UUID missionId = UUID.fromString("10000000-0000-0000-0000-000000000003");
        jdbcTemplate.update("INSERT INTO app_user(id,keycloak_subject) VALUES(?,?)",
            learner, "mission-publication-" + learner);
        try {
            var event = new ToeicAttemptCompletedEvent(
                learner, attempt, UUID.randomUUID(), "DRILL",
                1, 1, 1, 1, null, null, Instant.now());
            new TransactionTemplate(transactions).executeWithoutResult(status -> events.publishEvent(event));

            String publicationStatus = null;
            for (int i = 0; i < 100; i++) {
                publicationStatus = jdbcTemplate.query("""
                    SELECT status FROM event_publication
                     WHERE serialized_event LIKE ? AND listener_id LIKE '%MissionEventListener%'
                    """, rs -> rs.next() ? rs.getString(1) : null, "%" + attempt + "%");
                if ("COMPLETED".equals(publicationStatus)) break;
                Thread.sleep(50);
            }
            assertThat(publicationStatus).isEqualTo("COMPLETED");

            new TransactionTemplate(transactions).executeWithoutResult(status -> events.publishEvent(event));
            Integer completedPublications = 0;
            for (int i = 0; i < 100; i++) {
                completedPublications = jdbcTemplate.queryForObject("""
                    SELECT count(*) FROM event_publication
                     WHERE serialized_event LIKE ? AND listener_id LIKE '%MissionEventListener%'
                       AND status = 'COMPLETED'
                    """, Integer.class, "%" + attempt + "%");
                if (completedPublications != null && completedPublications >= 2) break;
                Thread.sleep(50);
            }
            assertThat(completedPublications).isEqualTo(2);
            assertThat(jdbcTemplate.queryForObject("""
                SELECT progress FROM mission_progress
                 WHERE learner_id = ? AND mission_id = '10000000-0000-0000-0000-000000000003'
                """, Integer.class, learner)).isEqualTo(1);
            assertThat(jdbcTemplate.queryForObject("""
                SELECT count(*) FROM diamond_transaction WHERE learner_id = ?
                """, Integer.class, learner)).isZero();

            missionProgressService.claim(learner, missionId);
            assertThat(jdbcTemplate.queryForObject("""
                SELECT count(*) FROM diamond_transaction WHERE learner_id = ?
                """, Integer.class, learner)).isEqualTo(1);
            assertThat(jdbcTemplate.queryForObject(
                "SELECT cached_balance FROM diamond_wallet WHERE learner_id = ?",
                Integer.class, learner)).isEqualTo(4);
            assertThatThrownBy(() -> missionProgressService.claim(learner, missionId))
                .isInstanceOf(com.lyreo.contracts.errors.StateConflictException.class);
        } finally {
            jdbcTemplate.update("DELETE FROM event_publication WHERE serialized_event LIKE ?",
                "%" + attempt + "%");
            jdbcTemplate.update("DELETE FROM app_user WHERE id = ?", learner);
        }
    }

    @Test
    void servesLexiconFromActiveReleaseWithHierarchy() {
        UUID release = UUID.randomUUID();
        UUID headword = UUID.randomUUID();
        UUID entry = UUID.randomUUID();
        UUID item = UUID.randomUUID();
        UUID sense = UUID.randomUUID();
        insertRelease(release, "lexicon", "smoke-" + release.toString().substring(0, 8),
            release.toString().replace("-", "").repeat(2));
        jdbcTemplate.update("INSERT INTO lexicon_headword(id,language,identity_form) VALUES(?,'en',?)",
            headword, "smoke-" + headword);
        jdbcTemplate.update("""
            INSERT INTO lexicon_entry(id,release_id,headword_id,package_entry_id,display_form,lookup_form,entry_type)
            VALUES(?,?,?,?,'smokeword','smokeword','WORD')
            """, entry, release, headword, UUID.randomUUID());
        jdbcTemplate.update("""
            INSERT INTO lexicon_item(id,release_id,entry_id,package_item_id,part_of_speech,pos_title,order_index)
            VALUES(?,?,?,?,'noun','Noun',1)
            """, item, release, entry, UUID.randomUUID());
        jdbcTemplate.update("""
            INSERT INTO lexicon_sense(id,release_id,entry_id,item_id,package_sense_id,position,
                                      definition_en,translation_status)
            VALUES(?,?,?,?,?,1,'a smoke test','MISSING')
            """, sense, release, entry, item, UUID.randomUUID());
        jdbcTemplate.update("""
            INSERT INTO dataset_import_run(id,release_id,run_type,status,completed_at)
            VALUES(?,?,'APPLY','SUCCEEDED',now())
            """, UUID.randomUUID(), release);
        jdbcTemplate.update("""
            INSERT INTO dataset_active_release(domain,release_id,activated_by)
            VALUES('lexicon',?,'test')
            ON CONFLICT(domain) DO UPDATE SET release_id=excluded.release_id, activated_by='test'
            """, release);
        var repository = new JdbcLexiconRepository(new NamedParameterJdbcTemplate(jdbcTemplate.getDataSource()));
        var found = repository.findById(entry).orElseThrow();
        assertThat(found.headwordId()).isEqualTo(headword);
        assertThat(found.items()).hasSize(1);
        assertThat(found.senses()).hasSize(1);
        assertThat(repository.search("smoke", "smoke", 10).results())
            .extracting("entryId").contains(entry);

        UUID learner = UUID.randomUUID();
        jdbcTemplate.update("INSERT INTO app_user(id,keycloak_subject) VALUES(?,?)",
            learner, "vocabulary-" + learner);
        var vocabulary = new JdbcVocabularyRepository(new NamedParameterJdbcTemplate(jdbcTemplate.getDataSource()));
        Instant now = Instant.parse("2026-09-27T00:00:00Z");
        var card = vocabulary.addIfAbsent(learner, headword, "LESSON", UUID.randomUUID(), now);
        assertThat(card.headwordId()).isEqualTo(headword);
        assertThat(vocabulary.due(learner, now, 10)).extracting("id").contains(card.id());
        vocabulary.applyReview(card.id(), SpacedRepetitionScheduler.Rating.GOOD,
            new SpacedRepetitionScheduler.ScheduleResult(now.plusSeconds(86400), 2.0, 4.0), now);
        assertThat(vocabulary.due(learner, now, 10)).isEmpty();
    }

    @Test
    void lexiconCanonicalJsonSurvivesJdbcAndHttpMapping() {
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            UUID release = UUID.randomUUID();
            insertRelease(release, "lexicon", "json-" + release.toString().substring(0, 8), "c".repeat(64));
            var entry = insertLexiconSearchEntry(release, "bank", "bank", "noun");
            UUID verbItem = insertLexiconSearchItem(release, entry.id(), "verb");
            UUID sense = UUID.randomUUID();
            insertLexiconSearchForm(release, entry, "banks", "banks", "[\"plural\",\"countable\"]");
            jdbcTemplate.update("""
                INSERT INTO lexicon_sense(id,release_id,entry_id,item_id,package_sense_id,
                    position,definition_en,translation_vi,translation_status,raw_glosses,examples,tags,matched_qualifier)
                VALUES(?,?,?,?,?,1,'financial institution','ngân hàng','AVAILABLE',
                    '["financial institution","place for deposits"]'::jsonb,
                    '[{"text":"At the bank","ref":null,"type":"example","extra":{"tags":["source"]}}]'::jsonb,
                    '["countable"]'::jsonb,'financial institution')
                """, sense, release, entry.id(), entry.itemId(), UUID.randomUUID());
            insertLexiconSearchSense(release, new LexiconSearchFixture(entry.id(), verbItem), "[]");
            jdbcTemplate.update("""
                INSERT INTO lexicon_pronunciation(id,release_id,entry_id,item_id,package_pronunciation_id,
                    ipa,source_url,cached_audio_object_key,tags)
                VALUES(?,?,?,?,?,'/bæŋk/','https://source.example/bank','private/audio/key','["UK"]'::jsonb)
                """, UUID.randomUUID(), release, entry.id(), verbItem, UUID.randomUUID());
            jdbcTemplate.update("""
                INSERT INTO lexicon_translation(id,release_id,entry_id,item_id,sense_id,package_translation_id,
                    word_vi,source,source_scope,source_sense_qualifier,link_status,tags)
                VALUES(?,?,?,?,?,?,'ngân hàng','enwiktionary','item','financial institution',
                    'QUALIFIER_MATCH','["finance"]'::jsonb)
                """, UUID.randomUUID(), release, entry.id(), entry.itemId(), sense, UUID.randomUUID());
            UUID auxiliaryTranslation = UUID.randomUUID();
            String sourceContext = """
                {"record_line":42,"sense_ordinal":2,"gloss_ordinal":1,
                 "record_context":{"pos":"noun","pos_title":"Danh từ"},
                 "sense_context":{"glosses":["bờ sông"],"examples":[
                    {"text":"river bank","translation":null,"ref":{"source":"internal"}}]}}
                """;
            jdbcTemplate.update("""
                INSERT INTO lexicon_translation(id,release_id,entry_id,package_translation_id,
                    word_vi,source,source_scope,link_status,source_pos,source_context)
                VALUES(?,?,?,?,'bờ sông','viwiktionary','viwiktionary_gloss','ENTRY_CANDIDATE','noun',?::jsonb)
                """, auxiliaryTranslation, release, entry.id(), UUID.randomUUID(), sourceContext);
            assertThat(new ObjectMapper().readTree(jdbcTemplate.queryForObject(
                "SELECT source_context::text FROM lexicon_translation WHERE id=?", String.class, auxiliaryTranslation)))
                .isEqualTo(new ObjectMapper().readTree(sourceContext));
            jdbcTemplate.update("""
                INSERT INTO dataset_import_run(id,release_id,run_type,status,completed_at)
                VALUES(?,?,'APPLY','SUCCEEDED',now())
                """, UUID.randomUUID(), release);
            jdbcTemplate.update("""
                INSERT INTO dataset_active_release(domain,release_id,activated_by)
                VALUES('lexicon',?,'test')
                ON CONFLICT(domain) DO UPDATE SET release_id=excluded.release_id,activated_by='test'
                """, release);
            var repository = new JdbcLexiconRepository(new NamedParameterJdbcTemplate(jdbcTemplate.getDataSource()));
            var found = repository.findById(entry.id()).orElseThrow();
            var mapper = new ObjectMapper();
            var wire = mapper.valueToTree(new LexiconController(new LexiconSearchService(repository), mapper).get(entry.id()));
            assertThat(wire.get("items").size()).isEqualTo(2);
            assertThat(wire.get("forms").get(0).get("tags").isArray()).isTrue();
            assertThat(wire.get("forms").get(0).get("itemId").asString()).isEqualTo(entry.itemId().toString());
            var senseWire = wire.get("senses").valueStream()
                .filter(n -> n.get("id").asString().equals(sense.toString())).findFirst().orElseThrow();
            var foundSense = found.senses().stream().filter(n -> n.id().equals(sense)).findFirst().orElseThrow();
            assertThat(senseWire.get("id").asString()).isEqualTo(sense.toString());
            assertThat(senseWire.get("rawGlosses")).isEqualTo(mapper.readTree(foundSense.rawGlossesJson()));
            assertThat(senseWire.get("examples")).isEqualTo(mapper.readTree(foundSense.examplesJson()));
            assertThat(senseWire.get("tags")).isEqualTo(mapper.readTree(foundSense.tagsJson()));
            assertThat(senseWire.get("translationStatus").asString()).isEqualTo("AVAILABLE");
            assertThat(senseWire.get("matchedQualifier").asString()).isEqualTo("financial institution");
            var pronunciation = wire.get("pronunciations").get(0);
            assertThat(pronunciation.get("itemId").asString()).isEqualTo(verbItem.toString());
            assertThat(pronunciation.has("cachedAudioObjectKey")).isFalse();
            assertThat(pronunciation.get("tags")).isEqualTo(mapper.readTree(found.pronunciations().getFirst().tagsJson()));
            var translation = wire.get("translations").valueStream()
                .filter(n -> n.get("linkStatus").asString().equals("QUALIFIER_MATCH")).findFirst().orElseThrow();
            var foundTranslation = found.translations().stream()
                .filter(t -> t.linkStatus().equals("QUALIFIER_MATCH")).findFirst().orElseThrow();
            assertThat(translation.get("tags")).isEqualTo(mapper.readTree(foundTranslation.tagsJson()));
            assertThat(translation.get("senseId").asString()).isEqualTo(sense.toString());
            assertThat(translation.get("linkStatus").asString()).isEqualTo("QUALIFIER_MATCH");
            assertThat(translation.get("source").asString()).isEqualTo("enwiktionary");
            assertThat(translation.get("sourcePos").isNull()).isTrue();
            var auxiliaryWire = wire.get("translations").valueStream()
                .filter(n -> n.get("id").asString().equals(auxiliaryTranslation.toString())).findFirst().orElseThrow();
            assertThat(auxiliaryWire.get("sourcePos").asString()).isEqualTo("noun");
            assertThat(auxiliaryWire.get("itemId").isNull()).isTrue();
            assertThat(auxiliaryWire.get("senseId").isNull()).isTrue();
            assertThat(auxiliaryWire.get("linkStatus").asString()).isEqualTo("ENTRY_CANDIDATE");
            assertThat(auxiliaryWire.properties().stream().map(Map.Entry::getKey).toList())
                .containsExactlyInAnyOrder("id", "itemId", "senseId", "wordVi", "source", "sourceScope",
                    "sourceSenseQualifier", "linkStatus", "unlinkedReason", "tags", "sourcePos");
            assertThat(wire.get("sourceMetadataJson")).isEqualTo(mapper.valueToTree(found.sourceMetadataJson()));
            assertThat(wire.get("licenseText")).isEqualTo(mapper.valueToTree(found.licenseText()));
            status.setRollbackOnly();
        });
    }

    @Test
    void lexiconSearchRanksExactFormsBeforeNormalizedHeadwordsAndStaysOnActiveRelease() {
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            UUID release = UUID.randomUUID();
            UUID otherRelease = UUID.randomUUID();
            jdbcTemplate.update("""
                INSERT INTO dataset_release(id,domain,package_version,schema_version,checksum_sha256,
                                            manifest_json,license_text)
                VALUES(?,'lexicon',?,'1.0.0',?,
                       '{"source":{"name":"fixture"}}'::jsonb,'fixture license')
                """, release, "search-" + release.toString().substring(0, 8), "f".repeat(64));
            insertRelease(otherRelease, "lexicon",
                "search-" + otherRelease.toString().substring(0, 8), "0".repeat(64));

            LexiconSearchFixture apple = insertLexiconSearchEntry(release, "apple", "apple", "noun");
            insertLexiconSearchItem(release, apple.id(), "verb");
            insertLexiconSearchForm(release, apple, "apple", "apple");
            LexiconSearchFixture capitalApple = insertLexiconSearchEntry(release, "Apple", "apple", "name");
            insertLexiconSearchEntry(release, "appling", "appling", "noun");
            insertLexiconSearchEntry(release, "Appling", "appling", "name");
            insertLexiconSearchEntry(release, "appling up", "appling up", "verb");
            insertLexiconSearchForm(release, apple, "appling", "appling");
            LexiconSearchFixture went = insertLexiconSearchEntry(release, "went", "went", "verb");
            insertLexiconSearchEntry(release, "Went", "went", "name");
            LexiconSearchFixture go = insertLexiconSearchEntry(release, "go", "go", "verb");
            insertLexiconSearchForm(release, go, "went", "went");
            insertLexiconSearchForm(release, go, "went", "went");
            for (int index = 0; index < 30; index++) {
                String prefix = "wentprefix" + index;
                insertLexiconSearchEntry(release, prefix, prefix, "noun");
            }
            insertLexiconSearchEntry(release, "running", "running", "noun");
            insertLexiconSearchEntry(release, "Running", "running", "name");
            LexiconSearchFixture run = insertLexiconSearchEntry(release, "run", "run", "verb");
            insertLexiconSearchForm(release, run, "running", "running");
            insertLexiconSearchEntry(release, "children", "children", "noun");
            insertLexiconSearchEntry(release, "Children", "children", "name");
            LexiconSearchFixture child = insertLexiconSearchEntry(release, "child", "child", "noun");
            insertLexiconSearchForm(release, child, "children", "children");
            LexiconSearchFixture bergstrasse = insertLexiconSearchEntry(
                release, "Bergstraße", "bergstrasse", "noun");
            LexiconSearchFixture firstTwin = insertLexiconSearchEntry(release, "twin", "twin", "noun");
            LexiconSearchFixture secondTwin = insertLexiconSearchEntry(release, "twin", "twin", "verb");
            LexiconSearchFixture repeatedForm = insertLexiconSearchEntry(
                release, "unrelated", "unrelated", "noun");
            LexiconSearchFixture nextForm = insertLexiconSearchEntry(
                release, "second candidate", "second candidate", "noun");
            LexiconSearchFixture lastForm = insertLexiconSearchEntry(
                release, "third candidate", "third candidate", "noun");
            for (int index = 0; index < 50; index++) {
                insertLexiconSearchForm(release, repeatedForm, "zzzzformx", "zzzzformx");
            }
            insertLexiconSearchForm(release, nextForm, "zzzzformy", "zzzzformy");
            insertLexiconSearchForm(release, lastForm, "zzzzformz", "zzzzformz");
            UUID sense = UUID.randomUUID();
            jdbcTemplate.update("""
                INSERT INTO lexicon_sense(id,release_id,entry_id,item_id,package_sense_id,
                                          position,definition_en,translation_status)
                VALUES(?,?,?,?,?,1,'fruit','MISSING')
                """, sense, release, apple.id(), apple.itemId(), UUID.randomUUID());
            LexiconSearchFixture shadow = insertLexiconSearchEntry(
                otherRelease, "wentshadow", "wentshadow", "noun");

            for (UUID importedRelease : List.of(release, otherRelease)) {
                jdbcTemplate.update("""
                    INSERT INTO dataset_import_run(id,release_id,run_type,status,completed_at)
                    VALUES(?,?,'APPLY','SUCCEEDED',now())
                    """, UUID.randomUUID(), importedRelease);
            }

            jdbcTemplate.update("""
                INSERT INTO dataset_active_release(domain,release_id,activated_by)
                VALUES('lexicon',?,'test')
                ON CONFLICT(domain) DO UPDATE SET release_id=excluded.release_id, activated_by='test'
                """, release);
            var repository = new JdbcLexiconRepository(
                new NamedParameterJdbcTemplate(jdbcTemplate.getDataSource()));
            var search = new LexiconSearchService(repository);

            var apples = search.search("apple", 20);
            assertThat(apples.results()).extracting("headword").startsWith("apple", "Apple");
            assertThat(apples.results().getFirst().entryId()).isEqualTo(apple.id());
            assertThat(apples.results().getFirst().partsOfSpeech()).containsExactly("noun", "verb");
            assertThat(apples.results().get(1).entryId()).isEqualTo(capitalApple.id());
            assertThat(apples.results()).filteredOn(hit -> hit.entryId().equals(apple.id())).hasSize(1);
            assertThat(apples.licenseText()).isEqualTo("fixture license");
            var twins = search.search("twin", 20);
            assertThat(twins.results()).extracting("entryId")
                .containsExactlyInAnyOrder(firstTwin.id(), secondTwin.id());
            assertThat(search.search("twin", 20)).isEqualTo(twins);

            var wents = search.search("went", 20);
            assertThat(wents.results()).extracting("headword").startsWith("went", "go", "Went");
            assertThat(wents.results().getFirst().entryId()).isEqualTo(went.id());
            assertThat(wents.results().get(1).matchType()).isEqualTo(MatchType.EXACT_FORM);
            assertThat(wents.results().get(1).matchedText()).isEqualTo("went");
            assertThat(wents.results()).filteredOn(hit -> hit.entryId().equals(go.id())).hasSize(1);
            assertThat(search.search("went", 20)).isEqualTo(wents);

            var appling = search.search("appling", 20);
            assertThat(appling.results()).extracting("headword")
                .startsWith("appling", "apple", "Appling", "appling up");
            assertThat(appling.results().get(1).entryId()).isEqualTo(apple.id());
            assertThat(appling.results().get(1).matchedText()).isEqualTo("appling");
            assertThat(appling.results()).extracting("entryId").doesNotHaveDuplicates();
            assertThat(search.search("running", 20).results())
                .extracting("headword").startsWith("running", "run", "Running");
            assertThat(search.search("children", 20).results())
                .extracting("headword").startsWith("children", "child", "Children");
            assertThat(search.search("Bergstraße", 20).results())
                .extracting("entryId").contains(bergstrasse.id());

            var one = search.search("went", 1);
            assertThat(one.results()).hasSize(1);
            assertThat(one.hasMore()).isTrue();
            assertThat(search.search("Bergstraße", 20).hasMore()).isFalse();
            var formPage = search.search("zzzzform", 1);
            assertThat(formPage.results()).extracting("entryId").containsExactly(repeatedForm.id());
            assertThat(formPage.hasMore()).isTrue();
            assertThat(search.search("zzzzform", 20).results()).extracting("entryId")
                .containsExactly(repeatedForm.id(), nextForm.id(), lastForm.id());
            assertThat(repository.findById(apple.id()).orElseThrow().senses())
                .extracting("definitionEn").containsExactly("fruit");

            jdbcTemplate.update("UPDATE dataset_active_release SET release_id=? WHERE domain='lexicon'",
                otherRelease);
            assertThat(search.search("went", 20).results()).extracting("entryId")
                .containsExactly(shadow.id());
            assertThat(repository.findById(apple.id())).isEmpty();
            status.setRollbackOnly();
        });
    }

    @Test
    void lexiconExactFormRanksExplicitUsageMarkersWithoutPenalizingMixedForms() {
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            UUID release = UUID.randomUUID();
            insertRelease(release, "lexicon", "usage-" + release.toString().substring(0, 8),
                release.toString().replace("-", "").repeat(2));
            // Tags and relations reproduce lexicon-1.0.0 records, not inferred popularity.
            insertLexiconSearchEntry(release, "albe", "albe", "noun");
            LexiconSearchFixture alb = insertLexiconSearchEntry(release, "alb", "alb", "noun");
            LexiconSearchFixture albeit = insertLexiconSearchEntry(release, "albeit", "albeit", "conj");
            insertLexiconSearchForm(release, alb, "albe", "albe", "[\"alternative\",\"obsolete\"]");
            insertLexiconSearchForm(release, albeit, "albe", "albe", "[\"alternative\"]");
            insertLexiconSearchEntry(release, "went", "went", "verb");
            LexiconSearchFixture go = insertLexiconSearchEntry(release, "go", "go", "verb");
            LexiconSearchFixture gan = insertLexiconSearchEntry(release, "gan", "gan", "verb");
            insertLexiconSearchForm(release, go, "went", "went", "[\"past\"]");
            insertLexiconSearchForm(release, go, "went", "went",
                "[\"nonstandard\",\"participle\",\"past\"]");
            insertLexiconSearchForm(release, gan, "went", "went", "[\"past\"]");
            for (String[] sourceCase : List.of(
                new String[]{"ran", "rin", "run", "dialectal", "verb", "[\"past\"]"},
                new String[]{"took", "tek", "take", "dated", "verb", "[\"past\"]"},
                new String[]{"made", "mak", "make", "dialectal", "verb", "[\"past\"]"},
                new String[]{"better", "we'll", "well", "misspelling", "adv", "[\"comparative\"]"}
            )) {
                String query = sourceCase[0];
                insertLexiconSearchEntry(release, query, query, sourceCase[4]);
                LexiconSearchFixture restricted = insertLexiconSearchEntry(
                    release, sourceCase[1], sourceCase[1], sourceCase[4]);
                LexiconSearchFixture mixed = insertLexiconSearchEntry(
                    release, sourceCase[2], sourceCase[2], sourceCase[4]);
                insertLexiconSearchForm(release, restricted, query, query, sourceCase[5]);
                insertLexiconSearchForm(release, mixed, query, query, sourceCase[5]);
                insertLexiconSearchSense(release, restricted, "[\"" + sourceCase[3] + "\"]");
                insertLexiconSearchSense(release, mixed, "[]");
                insertLexiconSearchSense(release, mixed, "[\"obsolete\"]");
                UUID unmarkedOtherItem = insertLexiconSearchItem(release, restricted.id(), "noun");
                insertLexiconSearchSense(release,
                    new LexiconSearchFixture(restricted.id(), unmarkedOtherItem), "[]");
                // An unrelated restricted item must not taint the matching mixed item.
                UUID otherItem = insertLexiconSearchItem(release, mixed.id(), "noun");
                insertLexiconSearchSense(release, new LexiconSearchFixture(mixed.id(), otherItem),
                    "[\"archaic\"]");
            }
            LexiconSearchFixture bettor = insertLexiconSearchEntry(release, "bettor", "bettor", "noun");
            insertLexiconSearchForm(release, bettor, "better", "better", "[\"alternative\"]");
            jdbcTemplate.update("""
                INSERT INTO dataset_import_run(id,release_id,run_type,status,completed_at)
                VALUES(?,?,'APPLY','SUCCEEDED',now())
                """, UUID.randomUUID(), release);
            jdbcTemplate.update("""
                INSERT INTO dataset_active_release(domain,release_id,activated_by)
                VALUES('lexicon',?,'test')
                ON CONFLICT(domain) DO UPDATE SET release_id=excluded.release_id, activated_by='test'
                """, release);
            var search = new LexiconSearchService(new JdbcLexiconRepository(
                new NamedParameterJdbcTemplate(jdbcTemplate.getDataSource())));

            assertThat(search.search("albe", 20).results()).extracting("headword")
                .containsExactly("albe", "albeit", "alb");
            assertThat(search.search("ALBE", 20).results()).extracting("headword")
                .containsExactly("albe", "albeit", "alb");
            var wents = search.search("went", 20);
            assertThat(wents.results()).extracting("headword").containsExactly("went", "go", "gan");
            assertThat(wents.results().get(1).matchedText()).isEqualTo("went");
            assertThat(wents.results()).extracting("entryId").doesNotHaveDuplicates();
            for (String[] sourceCase : List.of(
                new String[]{"ran", "run", "rin"}, new String[]{"took", "take", "tek"},
                new String[]{"made", "make", "mak"}
            )) {
                assertThat(search.search(sourceCase[0], 20).results()).extracting("headword")
                    .containsExactly(sourceCase[0], sourceCase[1], sourceCase[2]);
                assertThat(search.search(sourceCase[0].toUpperCase(java.util.Locale.ROOT), 20).results())
                    .extracting("headword").containsExactly(sourceCase[0], sourceCase[1], sourceCase[2]);
            }
            assertThat(search.search("better", 20).results()).extracting("headword")
                .containsExactly("better", "well", "bettor", "we'll");
            assertThat(search.search("BETTER", 20).results()).extracting("headword")
                .containsExactly("better", "well", "bettor", "we'll");
            assertThat(search.search("albe", 1).hasMore()).isTrue();
            status.setRollbackOnly();
        });
    }

    private LexiconSearchFixture insertLexiconSearchEntry(
        UUID release, String displayForm, String lookupForm, String partOfSpeech
    ) {
        UUID headword = UUID.randomUUID();
        UUID entry = UUID.randomUUID();
        jdbcTemplate.update("INSERT INTO lexicon_headword(id,language,identity_form) VALUES(?,'en',?)",
            headword, release + ":" + displayForm + ":" + headword);
        jdbcTemplate.update("""
            INSERT INTO lexicon_entry(id,release_id,headword_id,package_entry_id,
                                      display_form,lookup_form,entry_type)
            VALUES(?,?,?,?,?,?,'WORD')
            """, entry, release, headword, UUID.randomUUID(), displayForm, lookupForm);
        return new LexiconSearchFixture(entry,
            insertLexiconSearchItem(release, entry, partOfSpeech));
    }

    private UUID insertLexiconSearchItem(UUID release, UUID entry, String partOfSpeech) {
        UUID item = UUID.randomUUID();
        jdbcTemplate.update("""
            INSERT INTO lexicon_item(id,release_id,entry_id,package_item_id,
                                     part_of_speech,pos_title,order_index)
            VALUES(?,?,?,?,?,?,1)
            """, item, release, entry, UUID.randomUUID(), partOfSpeech, partOfSpeech);
        return item;
    }

    private void insertLexiconSearchForm(UUID release, LexiconSearchFixture entry,
                                         String form, String normalizedForm) {
        insertLexiconSearchForm(release, entry, form, normalizedForm, "[]");
    }

    private void insertLexiconSearchForm(UUID release, LexiconSearchFixture entry,
                                         String form, String normalizedForm, String tagsJson) {
        jdbcTemplate.update("""
            INSERT INTO lexicon_form(id,release_id,entry_id,item_id,package_form_id,
                                     form,normalized_form,tags)
            VALUES(?,?,?,?,?,?,?,?::jsonb)
            """, UUID.randomUUID(), release, entry.id(), entry.itemId(), UUID.randomUUID(),
            form, normalizedForm, tagsJson);
    }

    private record LexiconSearchFixture(UUID id, UUID itemId) {}

    private void insertLexiconSearchSense(UUID release, LexiconSearchFixture entry, String tagsJson) {
        jdbcTemplate.update("""
            INSERT INTO lexicon_sense(id,release_id,entry_id,item_id,package_sense_id,
                                      position,definition_en,translation_status,tags)
            VALUES(?,?,?,?,?,1,'fixture sense','MISSING',?::jsonb)
            """, UUID.randomUUID(), release, entry.id(), entry.itemId(), UUID.randomUUID(), tagsJson);
    }

    @Test
    void servesGrammarAndToeicFromActiveRelease() {
        UUID release = UUID.randomUUID();
        insertRelease(release, "grammar-toeic", "smoke-" + release.toString().substring(0, 8),
            release.toString().replace("-", "").repeat(2));
        UUID item = UUID.randomUUID();
        UUID topicCatalog = UUID.randomUUID();
        UUID topicVersion = UUID.randomUUID();
        jdbcTemplate.update("""
            INSERT INTO assessment_item(id,release_id,package_item_id,kind,stem_en,options,correct_option,annotations)
            VALUES(?,?,?,'MULTIPLE_CHOICE','Choose yes','[{"key":"A","text":"yes"}]'::jsonb,'A',
                   '{"rationale_vi":"Đúng"}'::jsonb)
            """, item, release, UUID.randomUUID());
        jdbcTemplate.update("""
            INSERT INTO grammar_topic_catalog(id,publication_status,access_mode,reconciliation_status)
            VALUES(?,'PUBLISHED','PUBLIC','CONFIRMED')
            """, topicCatalog);
        jdbcTemplate.update("""
            INSERT INTO grammar_topic_version(id,release_id,catalog_id,package_topic_id,title_en,title_vi,
                                              order_index,source_access_level,source_is_hidden)
            VALUES(?,?,?,?, 'Modal verbs','Động từ tình thái',1,'free',false)
            """, topicVersion, release, topicCatalog, UUID.randomUUID());
        jdbcTemplate.update("""
            INSERT INTO grammar_membership(id,release_id,package_membership_id,item_id,mode,
                                           topic_version_id,order_index,source_url)
            VALUES(?,?,?,?, 'topic', ?,1,'https://source.example/grammar')
            """, UUID.randomUUID(), release, "topic:" + item, item, topicVersion);
        UUID testVersion = insertTestVersion(release, 2040);
        UUID placement = insertPlacement(release, testVersion);
        UUID group = UUID.randomUUID();
        UUID document = UUID.randomUUID();
        String blobHash = UUID.randomUUID().toString().replace("-", "").repeat(2);
        String mediaKey = "media/sha256/" + blobHash.substring(0, 2) + "/" + blobHash;
        jdbcTemplate.update("""
            INSERT INTO toeic_stimulus_group(id,release_id,test_version_id,package_group_id,part,
                                             kind,question_numbers,document_count)
            VALUES(?,?,?,?,3,'AUDIO',ARRAY[1],1)
            """, group, release, testVersion, UUID.randomUUID());
        jdbcTemplate.update("""
            INSERT INTO toeic_document(id,release_id,group_id,package_doc_id,ordinal,html)
            VALUES(?,?,?,? ,1,'<p>passage</p>')
            """, document, release, group, "doc:" + document);
        jdbcTemplate.update("""
            INSERT INTO media_blob(sha256,mime_type,size_bytes,storage_object_key)
            VALUES(?,'audio/mpeg',12,?)
            """, blobHash, mediaKey);
        jdbcTemplate.update("""
            INSERT INTO release_media_asset(id,release_id,package_asset_id,blob_sha256,package_path,source_paths)
            VALUES(?,?,?,?, 'media/clip.mp3','[]'::jsonb)
            """, UUID.randomUUID(), release, blobHash, blobHash);
        jdbcTemplate.update("""
            INSERT INTO media_asset_use(id,release_id,package_use_id,asset_id,role,group_id)
            VALUES(?,?,?,?, 'audio',?)
            """, UUID.randomUUID(), release, "use:" + group, blobHash, group);
        jdbcTemplate.update("""
            INSERT INTO dataset_import_run(id,release_id,run_type,status,completed_at)
            VALUES(?,?,'APPLY','SUCCEEDED',now())
            """, UUID.randomUUID(), release);
        jdbcTemplate.update("""
            INSERT INTO dataset_active_release(domain,release_id,activated_by)
            VALUES('grammar-toeic',?,'test')
            ON CONFLICT(domain) DO UPDATE SET release_id=excluded.release_id, activated_by='test'
            """, release);

        var named = new NamedParameterJdbcTemplate(jdbcTemplate.getDataSource());
        var grammar = new JdbcGrammarCatalogSource(named);
        var topic = grammar.find("topic", topicCatalog).orElseThrow();
        assertThat(topic.questions()).extracting("itemId").contains(item);
        assertThat(grammar.metadata("topic", topicCatalog).orElseThrow().questionCount()).isEqualTo(1);
        assertThat(grammar.status("topic", topicCatalog)).isEqualTo("PUBLISHED");
        var questions = new JdbcQuestionSource(named, new ObjectMapper());
        assertThat(questions.find(item).orElseThrow().explanationVi()).isEqualTo("Đúng");

        UUID testCatalog = jdbcTemplate.queryForObject(
            "SELECT catalog_id FROM toeic_test_version WHERE id=?", UUID.class, testVersion);
        var toeic = new JdbcToeicEditorSource(named);
        var content = toeic.find(testCatalog).orElseThrow();
        assertThat(toeic.status(testCatalog)).isEqualTo("PUBLISHED");
        assertThat(content.groups()).hasSize(1);
        assertThat(content.groups().getFirst().documents()).hasSize(1);
        UUID assetId = content.groups().getFirst().media().getFirst().assetId();
        assertThat(jdbcTemplate.queryForObject("""
            SELECT b.storage_object_key FROM release_media_asset a
            JOIN media_blob b ON b.sha256=a.blob_sha256 WHERE a.id=?
            """, String.class, assetId)).isEqualTo(mediaKey);
        assertThat(content.placements()).hasSize(1);
        var question = questions.find(content.placements().getFirst().itemId()).orElseThrow();
        assertThat(question.title()).isEqualTo("Spoken question");
        assertThat(question.options().getFirst().text()).isEqualTo("Spoken choice");

        // Historical attempt tables remain usable after the pinned-session cutover.
        UUID learner = UUID.randomUUID(), grammarAttempt = UUID.randomUUID(), attempt = UUID.randomUUID();
        jdbcTemplate.update("INSERT INTO app_user(id,keycloak_subject) VALUES(?,?)",
            learner, "smoke-" + learner);
        jdbcTemplate.update("""
            INSERT INTO grammar_practice_attempt(id,learner_id,item_id,answer,correct,answered_at)
            VALUES(?,?,?,'A',true,now())
            """, grammarAttempt, learner, item);
        assertThat(jdbcTemplate.queryForObject(
            "SELECT count(*) FROM grammar_practice_attempt WHERE id=? AND item_id=?",
            Integer.class, grammarAttempt, item)).isEqualTo(1);
        jdbcTemplate.update("""
            INSERT INTO toeic_attempt(id,learner_id,test_version_id,mode,status,
                raw_listening_correct,raw_reading_correct,started_at,submitted_at)
            VALUES(?,?,?,'FULL_TEST','COMPLETED',1,0,now(),now())
            """, attempt, learner, testVersion);
        jdbcTemplate.update("""
            INSERT INTO toeic_attempt_answer(attempt_id,placement_id,test_version_id,answer,correct,answered_at)
            VALUES(?,?,?,'A',true,now())
            """, attempt, placement, testVersion);
        assertThat(jdbcTemplate.queryForObject(
            "SELECT count(*) FROM toeic_attempt_answer WHERE attempt_id=? AND test_version_id=?",
            Integer.class, attempt, testVersion)).isEqualTo(1);
    }

    private UUID insertTestVersion(UUID releaseId, int year) {
        UUID catalog = UUID.randomUUID();
        UUID version = UUID.randomUUID();
        jdbcTemplate.update("""
            INSERT INTO toeic_test_catalog(id,year,test_number,publication_status,access_mode,reconciliation_status)
            VALUES(?, ?, 1, 'PUBLISHED', 'PUBLIC', 'CONFIRMED')
            """, catalog, year);
        jdbcTemplate.update("""
            INSERT INTO toeic_test_version(id,release_id,catalog_id,package_test_id,name,year,test_number,
                                           set_id,total_questions,source_is_free,source_is_hidden)
            VALUES(?,?,?,?,?, ?, 1, ?, 200, true, false)
            """, version, releaseId, catalog, UUID.randomUUID(), "Test", year, UUID.randomUUID());
        return version;
    }

    private UUID insertPlacement(UUID releaseId, UUID versionId) {
        UUID item = UUID.randomUUID();
        UUID placement = UUID.randomUUID();
        jdbcTemplate.update("""
            INSERT INTO assessment_item(id,release_id,package_item_id,kind,stem_en,options,correct_option)
            VALUES(?,?,?,'MULTIPLE_CHOICE','Spoken question',
                   '[{"key":"A","text":"Spoken choice"}]'::jsonb,'A')
            """, item, releaseId, UUID.randomUUID());
        jdbcTemplate.update("""
            INSERT INTO toeic_placement(id,release_id,package_placement_id,test_version_id,item_id,
                                        section,part,question_number,order_index)
            VALUES(?,?,?,?,?,'listening',1,1,1)
            """, placement, releaseId, UUID.randomUUID(), versionId, item);
        return placement;
    }

    private void insertRelease(UUID id, String domain, String version, String checksum) {
        jdbcTemplate.update("""
            INSERT INTO dataset_release(id,domain,package_version,schema_version,checksum_sha256,manifest_json)
            VALUES(?,?,?,'1.0.0',?,'{}'::jsonb)
            """, id, domain, version, checksum);
    }
}
