package com.lyreo.identity.infrastructure.keycloak;

import com.lyreo.contracts.errors.ServiceUnavailableException;
import java.net.URI;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.Set;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;

@Component
class KeycloakRealmClient {
    private final RestClient http;
    private final String realmUrl;
    private final String adminUrl;
    private final String secret;

    @Autowired
    KeycloakRealmClient(
        @Value("${lyreo.identity.admin-realm-url:}") String realmUrl,
        @Value("${lyreo.identity.admin-client-secret:}") String secret
    ) {
        this(realmUrl, secret, restClient());
    }

    KeycloakRealmClient(String realmUrl, String secret, RestClient http) {
        this.realmUrl = realmUrl.strip().replaceFirst("/+$", "");
        this.secret = secret;
        this.http = http;
        if (configured()) {
            URI uri = URI.create(this.realmUrl);
            if (uri.getHost() == null || !Set.of("http", "https").contains(uri.getScheme())
                || uri.getUserInfo() != null || uri.getQuery() != null || uri.getFragment() != null
                || !uri.getPath().matches(".*/realms/[^/]+")) {
                throw new IllegalArgumentException("Keycloak admin realm URL must be an HTTP(S) realm URL");
            }
            int realmPath = this.realmUrl.lastIndexOf("/realms/");
            this.adminUrl = this.realmUrl.substring(0, realmPath) + "/admin" + this.realmUrl.substring(realmPath);
        } else {
            this.adminUrl = "";
        }
    }

    boolean configured() {
        return !secret.isBlank() && !realmUrl.isBlank();
    }

    RestClient http() {
        return http;
    }

    String adminUrl() {
        return adminUrl;
    }

    String adminToken() {
        var form = new LinkedMultiValueMap<String, String>();
        form.add("grant_type", "client_credentials");
        JsonNode token = oidcPost("token", form).body(JsonNode.class);
        String access = token == null ? "" : token.path("access_token").asString("");
        if (access.isBlank()) {
            throw new ServiceUnavailableException(
                "KEYCLOAK_ACCOUNT_UNAVAILABLE", "Keycloak account operation is unavailable", null);
        }
        return access;
    }

    RestClient.ResponseSpec oidcPost(String endpoint, MultiValueMap<String, String> form) {
        return http.post().uri(realmUrl + "/protocol/openid-connect/" + endpoint)
            .headers(headers -> headers.setBasicAuth("lyreo-core-service", secret))
            .contentType(MediaType.APPLICATION_FORM_URLENCODED)
            .body(form)
            .retrieve();
    }

    private static RestClient restClient() {
        var factory = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(3)).followRedirects(HttpClient.Redirect.NEVER).build());
        factory.setReadTimeout(Duration.ofSeconds(5));
        return RestClient.builder().requestFactory(factory).build();
    }
}
