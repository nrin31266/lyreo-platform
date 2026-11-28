package com.lyreo.entitlement;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.lyreo.entitlement.api.CapacityUsageProvider;
import com.lyreo.entitlement.api.FeatureKey;
import java.nio.file.Files;
import java.nio.file.Path;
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
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.testcontainers.postgresql.PostgreSQLContainer;

@SpringBootTest(classes = LearnerEntitlementCapacityIT.TestConfig.class)
class LearnerEntitlementCapacityIT {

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
    @EnableJpaRepositories(basePackages = "com.lyreo.identity")
    @EntityScan(basePackages = "com.lyreo.identity")
    @ComponentScan(basePackages = {
        "com.lyreo.entitlement",
        "com.lyreo.identity"
    })
    static class TestConfig {
        @Bean
        CapacityUsageProvider savedCardsProvider(JdbcTemplate jdbc) {
            FeatureKey key = FeatureKey.of("vocabulary.saved-cards");
            return new CapacityUsageProvider() {
                @Override
                public FeatureKey featureKey() {
                    return key;
                }

                @Override
                public int currentUsage(UUID userId) {
                    Integer count = jdbc.queryForObject(
                        "SELECT count(*) FROM vocabulary_card WHERE learner_id = ?",
                        Integer.class,
                        userId
                    );
                    return count != null ? count : 0;
                }
            };
        }

        @Bean
        SecurityFilterChain testSecurity(HttpSecurity http) throws Exception {
            return http
                .csrf(csrf -> csrf.disable())
                .authorizeHttpRequests(auth -> auth.anyRequest().authenticated())
                .build();
        }
    }

    @Autowired private WebApplicationContext context;
    @Autowired private JdbcTemplate jdbc;

    private MockMvc mvc;

    @BeforeEach
    void setupMvc() {
        mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
    }

    @Test
    void entitlementsEndpointReturnsUsedRemainingLimitAndGrantedForSavedCardsCapacity() throws Exception {
        String subject = "cap-learner-" + UUID.randomUUID();
        var learner = jwt()
            .jwt(t -> t.subject(subject).claim("email", subject + "@example.test"))
            .authorities(new SimpleGrantedAuthority("ROLE_LEARNER"));

        mvc.perform(get("/api/v1/entitlements").with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.entitlements[?(@.featureKey=='vocabulary.saved-cards')].limit").value(100))
            .andExpect(jsonPath("$.entitlements[?(@.featureKey=='vocabulary.saved-cards')].used").value(0))
            .andExpect(jsonPath("$.entitlements[?(@.featureKey=='vocabulary.saved-cards')].remaining").value(100))
            .andExpect(jsonPath("$.entitlements[?(@.featureKey=='vocabulary.saved-cards')].granted").value(true));

        UUID learnerId = jdbc.queryForObject(
            "SELECT id FROM app_user WHERE keycloak_subject = ?",
            UUID.class,
            subject
        );
        for (int i = 0; i < 3; i++) {
            jdbc.update("""
                INSERT INTO vocabulary_card(id, learner_id, dedup_key, term, source_context_type, next_review_at)
                VALUES (?, ?, ?, ?, 'MANUAL', now())
                """, UUID.randomUUID(), learnerId, "MANUAL:word-" + i, "word-" + i);
        }

        mvc.perform(get("/api/v1/entitlements").with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.entitlements[?(@.featureKey=='vocabulary.saved-cards')].limit").value(100))
            .andExpect(jsonPath("$.entitlements[?(@.featureKey=='vocabulary.saved-cards')].used").value(3))
            .andExpect(jsonPath("$.entitlements[?(@.featureKey=='vocabulary.saved-cards')].remaining").value(97))
            .andExpect(jsonPath("$.entitlements[?(@.featureKey=='vocabulary.saved-cards')].granted").value(true));

        for (int i = 3; i < 100; i++) {
            jdbc.update("""
                INSERT INTO vocabulary_card(id, learner_id, dedup_key, term, source_context_type, next_review_at)
                VALUES (?, ?, ?, ?, 'MANUAL', now())
                """, UUID.randomUUID(), learnerId, "MANUAL:word-" + i, "word-" + i);
        }

        mvc.perform(get("/api/v1/entitlements").with(learner))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.entitlements[?(@.featureKey=='vocabulary.saved-cards')].limit").value(100))
            .andExpect(jsonPath("$.entitlements[?(@.featureKey=='vocabulary.saved-cards')].used").value(100))
            .andExpect(jsonPath("$.entitlements[?(@.featureKey=='vocabulary.saved-cards')].remaining").value(0))
            .andExpect(jsonPath("$.entitlements[?(@.featureKey=='vocabulary.saved-cards')].granted").value(false))
            .andExpect(jsonPath("$.entitlements[?(@.featureKey=='vocabulary.saved-cards')].lockReason").value("QUOTA_EXCEEDED"));
    }
}
