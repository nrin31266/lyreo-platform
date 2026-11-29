package com.lyreo.identity.infrastructure.keycloak;

import com.lyreo.contracts.errors.IdentityAuthException;
import com.lyreo.contracts.errors.IdentityAuthException.Reason;
import com.lyreo.contracts.errors.RequestValidationException;
import com.lyreo.contracts.errors.ServiceUnavailableException;
import com.lyreo.identity.application.port.LearnerAuthProvider;
import java.util.List;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import tools.jackson.databind.JsonNode;

@Component
class KeycloakLearnerAuth implements LearnerAuthProvider {
    private final KeycloakRealmClient keycloak;

    KeycloakLearnerAuth(KeycloakRealmClient keycloak) {
        this.keycloak = keycloak;
    }

    @Override
    public Tokens login(String identifier, String password) {
        var form = new SecretForm("password");
        form.add("username", identifier);
        form.add("password", password);
        form.add("scope", "openid profile email offline_access");
        return requestTokens(form, false);
    }

    @Override
    public void register(String email, String password, String displayName) {
        ensureConfigured();
        String adminToken;
        try {
            adminToken = keycloak.adminToken();
        } catch (RestClientException | ServiceUnavailableException failure) {
            throw unavailable();
        }

        var user = new NewUser(email, email, displayName, true, true,
            List.of(new Credential("password", password, false)));
        try {
            var response = keycloak.http().post().uri(keycloak.adminUrl() + "/users")
                .headers(headers -> headers.setBearerAuth(adminToken))
                .contentType(MediaType.APPLICATION_JSON).body(user).retrieve().toBodilessEntity();
            if (response.getStatusCode().value() != 201) throw unavailable();
        } catch (RestClientResponseException failure) {
            throw switch (failure.getStatusCode().value()) {
                case 400 -> registrationRejection(failure);
                case 409 -> new IdentityAuthException(Reason.EMAIL_ALREADY_REGISTERED);
                default -> unavailable();
            };
        } catch (RestClientException failure) {
            throw unavailable();
        }
    }

    @Override
    public Tokens refresh(String refreshToken) {
        var form = new SecretForm("refresh_token");
        form.add("refresh_token", refreshToken);
        return requestTokens(form, true);
    }

    @Override
    public void logout(String refreshToken) {
        if (!keycloak.configured()) return;
        var form = new SecretForm(null);
        form.add("refresh_token", refreshToken);
        try {
            keycloak.oidcPost("logout", form).toBodilessEntity();
        } catch (RestClientException ignored) {
            // The client can end its local session even if Keycloak cannot revoke it.
        }
    }

    private Tokens requestTokens(SecretForm form, boolean refreshing) {
        ensureConfigured();
        try {
            JsonNode body = keycloak.oidcPost("token", form).body(JsonNode.class);
            if (body == null) throw unavailable();
            String access = body.path("access_token").asString("");
            String refresh = body.path("refresh_token").asString("");
            long expiresIn = body.path("expires_in").asLong(0);
            String tokenType = body.path("token_type").asString("");
            if (access.isBlank() || refresh.isBlank() || expiresIn < 1 || !"Bearer".equalsIgnoreCase(tokenType)) {
                throw unavailable();
            }
            return new Tokens(access, refresh, expiresIn, tokenType);
        } catch (RestClientResponseException failure) {
            throw mapGrantError(failure, refreshing);
        } catch (RestClientException failure) {
            throw unavailable();
        }
    }

    private static RuntimeException mapGrantError(RestClientResponseException failure, boolean refreshing) {
        if (!failure.getStatusCode().is4xxClientError()) return unavailable();
        JsonNode error = readErrorBody(failure);
        if (error == null || !"invalid_grant".equals(error.path("error").asString(""))) return unavailable();
        if (refreshing) return new IdentityAuthException(Reason.INVALID_REFRESH_TOKEN);

        // Keycloak reports this description only after validating the disabled user's password.
        return new IdentityAuthException("Account disabled".equals(error.path("error_description").asString(""))
            ? Reason.ACCOUNT_LOCKED : Reason.INVALID_CREDENTIALS);
    }

    private static RuntimeException registrationRejection(RestClientResponseException failure) {
        JsonNode error = readErrorBody(failure);
        if (error != null && error.path("errors").isArray()) {
            return new RequestValidationException("Account details did not meet the profile rules");
        }
        return new IdentityAuthException(Reason.WEAK_PASSWORD);
    }

    private static JsonNode readErrorBody(RestClientResponseException failure) {
        try {
            return failure.getResponseBodyAs(JsonNode.class);
        } catch (RestClientException | IllegalStateException ignored) {
            return null;
        }
    }

    private void ensureConfigured() {
        if (!keycloak.configured()) throw unavailable();
    }

    private static ServiceUnavailableException unavailable() {
        return new ServiceUnavailableException("SERVICE_UNAVAILABLE", "Learner sign-in is temporarily unavailable", null);
    }

    private static final class SecretForm extends LinkedMultiValueMap<String, String> {
        SecretForm(String grantType) {
            if (grantType != null) add("grant_type", grantType);
        }

        @Override
        public String toString() {
            return "AuthForm[redacted]";
        }
    }

    private record NewUser(
        String username, String email, String firstName, boolean enabled, boolean emailVerified,
        List<Credential> credentials
    ) {
        @Override
        public String toString() {
            return "NewUser[redacted]";
        }
    }

    private record Credential(String type, String value, boolean temporary) {
        @Override
        public String toString() {
            return "Credential[redacted]";
        }
    }
}
