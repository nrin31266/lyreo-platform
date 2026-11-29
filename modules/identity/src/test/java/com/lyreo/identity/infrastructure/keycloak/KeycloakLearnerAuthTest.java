package com.lyreo.identity.infrastructure.keycloak;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.lyreo.contracts.errors.IdentityAuthException;
import com.lyreo.contracts.errors.IdentityAuthException.Reason;
import com.lyreo.contracts.errors.RequestValidationException;
import com.lyreo.contracts.errors.ServiceUnavailableException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class KeycloakLearnerAuthTest {
    private static final String KEYCLOAK = "https://keycloak.example.test/auth";
    private static final String REALM = KEYCLOAK + "/realms/lyreo";
    private static final String TOKEN = REALM + "/protocol/openid-connect/token";
    private static final String USERS = KEYCLOAK + "/admin/realms/lyreo/users";
    private static final String BASIC = "Basic bHlyZW8tY29yZS1zZXJ2aWNlOnRlc3QtY2xpZW50LXNlY3JldA==";
    private static final String TOKEN_JSON = """
        {"access_token":"new-access","refresh_token":"rotated-refresh","expires_in":300,"token_type":"Bearer"}
        """;

    MockRestServiceServer server;
    KeycloakLearnerAuth auth;

    @BeforeEach
    void setUp() {
        var builder = RestClient.builder();
        server = MockRestServiceServer.bindTo(builder).build();
        auth = new KeycloakLearnerAuth(new KeycloakRealmClient(REALM, "test-client-secret", builder.build()));
    }

    @AfterEach
    void verifyRequests() {
        server.verify();
    }

    @Test
    void usesConfidentialPasswordGrantAndHidesIssuedTokensInDiagnostics() {
        server.expect(requestTo(TOKEN)).andExpect(method(HttpMethod.POST))
            .andExpect(header(HttpHeaders.AUTHORIZATION, BASIC))
            .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_FORM_URLENCODED))
            .andExpect(content().string("grant_type=password&username=demo%40example.test&password=a%2Bb+secret&scope=openid+profile+email+offline_access"))
            .andRespond(withSuccess(TOKEN_JSON, MediaType.APPLICATION_JSON));

        var tokens = auth.login("demo@example.test", "a+b secret");
        assertThat(tokens.accessToken()).isEqualTo("new-access");
        assertThat(tokens.refreshToken()).isEqualTo("rotated-refresh");
        assertThat(tokens.expiresIn()).isEqualTo(300);
        assertThat(tokens.tokenType()).isEqualTo("Bearer");
        assertThat(tokens.toString()).doesNotContain("new-access", "rotated-refresh");
    }

    @Test
    void registersEmailAccountWithNonTemporaryCredentialAndNoSurname() {
        expectAdminToken();
        server.expect(requestTo(USERS)).andExpect(method(HttpMethod.POST))
            .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer service-access"))
            .andExpect(content().json("""
                {"username":"new@example.test","email":"new@example.test","firstName":"Mai",
                 "enabled":true,"emailVerified":true,
                 "credentials":[{"type":"password","value":"a+b secret","temporary":false}]}
                """, org.springframework.test.json.JsonCompareMode.STRICT))
            .andRespond(withStatus(HttpStatus.CREATED));

        auth.register("new@example.test", "a+b secret", "Mai");
    }

    @Test
    void reportsOnlySafeErrorCodesForKeycloakFailures() {
        server.expect(requestTo(TOKEN))
            .andRespond(withStatus(HttpStatus.BAD_REQUEST).contentType(MediaType.APPLICATION_JSON)
                .body("""
                    {"error":"invalid_grant","error_description":"Invalid user credentials"}
                    """));
        server.expect(requestTo(TOKEN))
            .andRespond(withStatus(HttpStatus.BAD_REQUEST).contentType(MediaType.APPLICATION_JSON)
                .body("""
                    {"error":"invalid_grant","error_description":"Account disabled"}
                    """));
        server.expect(requestTo(TOKEN))
            .andRespond(withStatus(HttpStatus.UNAUTHORIZED).contentType(MediaType.APPLICATION_JSON)
                .body("""
                    {"error":"invalid_client","error_description":"secret that must never escape"}
                    """));

        assertThatExceptionOfType(IdentityAuthException.class)
            .isThrownBy(() -> auth.login("unknown", "wrong pass"))
            .satisfies(error -> assertThat(error.reason()).isEqualTo(Reason.INVALID_CREDENTIALS))
            .withNoCause();
        assertThatExceptionOfType(IdentityAuthException.class)
            .isThrownBy(() -> auth.login("disabled", "wrong pass"))
            .satisfies(error -> assertThat(error.reason()).isEqualTo(Reason.INVALID_CREDENTIALS))
            .withNoCause();
        assertThatExceptionOfType(ServiceUnavailableException.class)
            .isThrownBy(() -> auth.login("demo@example.test", "correct pass"))
            .withMessage("Learner sign-in is temporarily unavailable")
            .withNoCause();
    }

    @Test
    void distinguishesDuplicateRegistrationAndRejectedPassword() {
        expectAdminToken();
        server.expect(requestTo(USERS)).andRespond(withStatus(HttpStatus.CONFLICT));
        expectAdminToken();
        server.expect(requestTo(USERS)).andRespond(withStatus(HttpStatus.BAD_REQUEST));
        expectAdminToken();
        server.expect(requestTo(USERS)).andRespond(withStatus(HttpStatus.BAD_REQUEST)
            .contentType(MediaType.APPLICATION_JSON)
            .body("""
                {"errors":[{"field":"firstName","errorMessage":"private profile validation detail"}]}
                """));

        assertThatExceptionOfType(IdentityAuthException.class)
            .isThrownBy(() -> auth.register("duplicate@example.test", "a+b secret", "Mai"))
            .satisfies(error -> assertThat(error.reason()).isEqualTo(Reason.EMAIL_ALREADY_REGISTERED));
        assertThatExceptionOfType(IdentityAuthException.class)
            .isThrownBy(() -> auth.register("new@example.test", "a+b secret", "Mai"))
            .satisfies(error -> assertThat(error.reason()).isEqualTo(Reason.WEAK_PASSWORD));
        assertThatExceptionOfType(RequestValidationException.class)
            .isThrownBy(() -> auth.register("new@example.test", "a+b secret", "Mai"))
            .withMessage("Account details did not meet the profile rules");
    }

    @Test
    void rotatesRefreshTokensRejectsInvalidGrantAndToleratesLogoutFailure() {
        server.expect(requestTo(TOKEN)).andExpect(method(HttpMethod.POST))
            .andExpect(header(HttpHeaders.AUTHORIZATION, BASIC))
            .andExpect(content().string("grant_type=refresh_token&refresh_token=old-refresh"))
            .andRespond(withSuccess(TOKEN_JSON, MediaType.APPLICATION_JSON));
        server.expect(requestTo(TOKEN))
            .andRespond(withStatus(HttpStatus.BAD_REQUEST).contentType(MediaType.APPLICATION_JSON)
                .body("""
                    {"error":"invalid_grant","error_description":"Token is not active"}
                    """));
        server.expect(requestTo(REALM + "/protocol/openid-connect/logout")).andExpect(method(HttpMethod.POST))
            .andExpect(header(HttpHeaders.AUTHORIZATION, BASIC))
            .andExpect(content().string("refresh_token=rotated-refresh"))
            .andRespond(withStatus(HttpStatus.SERVICE_UNAVAILABLE));

        assertThat(auth.refresh("old-refresh").refreshToken()).isEqualTo("rotated-refresh");
        assertThatExceptionOfType(IdentityAuthException.class)
            .isThrownBy(() -> auth.refresh("old-refresh"))
            .satisfies(error -> assertThat(error.reason()).isEqualTo(Reason.INVALID_REFRESH_TOKEN));
        auth.logout("rotated-refresh");
    }

    private void expectAdminToken() {
        server.expect(requestTo(TOKEN)).andExpect(method(HttpMethod.POST))
            .andExpect(header(HttpHeaders.AUTHORIZATION, BASIC))
            .andExpect(content().string("grant_type=client_credentials"))
            .andRespond(withSuccess("""
                {"access_token":"service-access"}
                """, MediaType.APPLICATION_JSON));
    }
}
