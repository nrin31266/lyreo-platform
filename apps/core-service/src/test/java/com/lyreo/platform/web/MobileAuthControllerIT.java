package com.lyreo.platform.web;

import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.lyreo.LyreoApplication;
import com.lyreo.contracts.errors.IdentityAuthException;
import com.lyreo.contracts.errors.IdentityAuthException.Reason;
import com.lyreo.identity.application.port.LearnerAuthProvider;
import com.lyreo.identity.application.port.LearnerAuthProvider.Tokens;
import com.lyreo.platform.observability.CorrelationIdFilter;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.testcontainers.postgresql.PostgreSQLContainer;

@SpringBootTest(classes = LyreoApplication.class, properties = {
    "spring.scheduling.enabled=false",
    "springdoc.api-docs.enabled=true",
    "lyreo.storage.mode=local",
    "lyreo.security.master-encryption-key=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
    "lyreo.ai-service.internal-token=integration-test-token"
})
class MobileAuthControllerIT {
    private static final String LOGIN = """
        {"identifier":"minh-anh@example.test","password":"Password123!"}
        """;
    private static final String REGISTER = """
        {"email":" New@example.test ","password":"Password123!","displayName":" Mai "}
        """;
    private static final String REFRESH = """
        {"refreshToken":"refresh-before-rotation"}
        """;
    private static final Tokens TOKENS = new Tokens("signed-access", "rotated-refresh", 300, "Bearer");

    @ServiceConnection
    static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:18.6-alpine");

    @TempDir
    static Path storageRoot;

    static {
        postgres.start();
    }

    @DynamicPropertySource
    static void storageProperties(DynamicPropertyRegistry registry) {
        registry.add("lyreo.storage.local-root", () -> storageRoot.toAbsolutePath().toString());
    }

    @Autowired WebApplicationContext context;
    @MockitoBean LearnerAuthProvider provider;
    @MockitoBean JwtDecoder decoder;
    MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(context)
            .addFilters(new CorrelationIdFilter())
            .apply(springSecurity())
            .build();
    }

    @Test
    void issuesAndRefreshesSessionsWithoutBearerAndMeRequiresBearer() throws Exception {
        givenLearnerToken("  Minh Anh  ");
        when(provider.login("minh-anh@example.test", "Password123!")).thenReturn(TOKENS);
        when(provider.refresh("refresh-before-rotation")).thenReturn(TOKENS);

        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON).content(LOGIN))
            .andExpect(status().isOk())
            .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
            .andExpect(jsonPath("$.accessToken").value("signed-access"))
            .andExpect(jsonPath("$.refreshToken").value("rotated-refresh"))
            .andExpect(jsonPath("$.expiresIn").value(300))
            .andExpect(jsonPath("$.tokenType").value("Bearer"));
        mvc.perform(post("/api/v1/auth/refresh").contentType(MediaType.APPLICATION_JSON).content(REFRESH))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.refreshToken").value("rotated-refresh"));
        mvc.perform(post("/api/v1/auth/logout").contentType(MediaType.APPLICATION_JSON).content(REFRESH))
            .andExpect(status().isNoContent())
            .andExpect(content().string(""));
        verify(provider).logout("refresh-before-rotation");

        mvc.perform(get("/api/v1/me")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/me").header(HttpHeaders.AUTHORIZATION, "Bearer signed-access"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.email").value("minh-anh@example.test"))
            .andExpect(jsonPath("$.displayName").value("Minh Anh"))
            .andExpect(jsonPath("$.roles[0]").value("LEARNER"));
    }

    @Test
    void omitsDisplayNameWhenKeycloakDoesNotProvideOne() throws Exception {
        givenLearnerToken(null);

        mvc.perform(get("/api/v1/me").header(HttpHeaders.AUTHORIZATION, "Bearer signed-access"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.displayName").doesNotHaveJsonPath());
    }

    @Test
    void registersAndImmediatelyIssuesLearnerTokens() throws Exception {
        givenLearnerToken("Mai");
        when(provider.login("new@example.test", "Password123!")).thenReturn(TOKENS);

        mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON).content(REGISTER))
            .andExpect(status().isCreated())
            .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
            .andExpect(jsonPath("$.accessToken").value("signed-access"));
        verify(provider).register("new@example.test", "Password123!", "Mai");
    }

    @Test
    void rejectsInvalidRegistrationBeforeKeycloak() throws Exception {
        mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
            {"email":"wrong","password":"short","displayName":" "}
            """))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value("REQUEST_VALIDATION_FAILED"))
            .andExpect(jsonPath("$.errors.length()").value(3));
        verifyNoInteractions(provider);
    }

    @ParameterizedTest
    @CsvSource({
        "login,INVALID_CREDENTIALS,401",
        "login,ACCOUNT_LOCKED,403",
        "login,LEARNER_ROLE_REQUIRED,403",
        "register,EMAIL_ALREADY_REGISTERED,409",
        "register,WEAK_PASSWORD,400",
        "refresh,INVALID_REFRESH_TOKEN,401"
    })
    void mapsSafeProblemCode(String action, Reason reason, int statusCode) throws Exception {
        var error = new IdentityAuthException(reason);
        String input = switch (action) {
            case "login" -> {
                when(provider.login("minh-anh@example.test", "Password123!")).thenThrow(error);
                yield LOGIN;
            }
            case "register" -> {
                doThrow(error).when(provider).register("new@example.test", "Password123!", "Mai");
                yield REGISTER;
            }
            case "refresh" -> {
                when(provider.refresh("refresh-before-rotation")).thenThrow(error);
                yield REFRESH;
            }
            default -> throw new IllegalArgumentException(action);
        };

        mvc.perform(post("/api/v1/auth/" + action).contentType(MediaType.APPLICATION_JSON).content(input))
            .andExpect(status().is(statusCode))
            .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
            .andExpect(jsonPath("$.code").value(reason.name()))
            .andExpect(jsonPath("$.correlationId").isString());
    }

    @Test
    void openApiDocumentsAnonymousAuthOperationsAndErrorSchema() throws Exception {
        mvc.perform(get("/v3/api-docs"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.paths['/api/v1/auth/register'].post.security.length()").value(0))
            .andExpect(jsonPath("$.paths['/api/v1/auth/register'].post.responses['201']").exists())
            .andExpect(jsonPath("$.paths['/api/v1/auth/logout'].post.responses['204']").exists())
            .andExpect(jsonPath("$.paths['/api/v1/auth/register'].post.responses['409']"
                + ".content['application/problem+json'].schema['$ref']")
                .value("#/components/schemas/LyreoProblemDetail"));
    }

    private void givenLearnerToken(String givenName) {
        var token = Jwt.withTokenValue("signed-access")
            .header("alg", "RS256")
            .subject("test-mobile-subject")
            .issuedAt(Instant.now())
            .claim("email", "minh-anh@example.test")
            .claim("realm_access", Map.of("roles", List.of("LEARNER")));
        if (givenName != null) token.claim("given_name", givenName);
        when(decoder.decode("signed-access")).thenReturn(token.build());
    }
}
