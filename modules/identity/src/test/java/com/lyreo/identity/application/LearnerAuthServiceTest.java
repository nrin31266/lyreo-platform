package com.lyreo.identity.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.lyreo.contracts.errors.IdentityAuthException;
import com.lyreo.contracts.errors.IdentityAuthException.Reason;
import com.lyreo.contracts.errors.ServiceUnavailableException;
import com.lyreo.contracts.identity.AccountAccessGuard;
import com.lyreo.identity.application.port.LearnerAuthProvider;
import com.lyreo.identity.application.port.LearnerAuthProvider.Tokens;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;

@ExtendWith(MockitoExtension.class)
class LearnerAuthServiceTest {
    private static final Instant ISSUED_AT = Instant.parse("2026-11-29T00:00:00Z");
    private static final Tokens TOKENS = new Tokens("access", "refresh", 300, "Bearer");

    @Mock LearnerAuthProvider provider;
    @Mock JwtDecoder decoder;
    @Mock AccountAccessGuard guard;
    LearnerAuthService service;

    @BeforeEach
    void setUp() {
        service = new LearnerAuthService(provider, Optional.of(decoder), guard);
    }

    @Test
    void registersNormalizedEmailAndReturnsAUsableSession() {
        when(provider.login("new-learner@example.test", "Password123!")).thenReturn(TOKENS);
        givenRole("LEARNER");
        when(guard.canUseToken("keycloak-subject", ISSUED_AT)).thenReturn(true);

        assertThat(service.register("  New-Learner@example.test  ", "Password123!", " Mai ")).isEqualTo(TOKENS);

        verify(provider).register("new-learner@example.test", "Password123!", "Mai");
    }

    @Test
    void keepsTheCreatedAccountWhenImmediateSigninFails() {
        when(provider.login("new-learner@example.test", "Password123!"))
            .thenThrow(new IdentityAuthException(Reason.INVALID_CREDENTIALS));

        assertThatExceptionOfType(ServiceUnavailableException.class)
            .isThrownBy(() -> service.register("new-learner@example.test", "Password123!", "Mai"))
            .withMessage("Your account was created, but sign-in is temporarily unavailable");
        verify(provider).register("new-learner@example.test", "Password123!", "Mai");
    }

    @Test
    void refusesValidCredentialsWithoutLearnerRoleAndRevokesRejectedSession() {
        when(provider.login("admin", "Password123!")).thenReturn(TOKENS);
        givenRole("ADMIN");

        assertThatExceptionOfType(IdentityAuthException.class)
            .isThrownBy(() -> service.login("admin", "Password123!"))
            .satisfies(error -> assertThat(error.reason()).isEqualTo(Reason.LEARNER_ROLE_REQUIRED));
        verify(provider).logout("refresh");
    }

    @Test
    void refreshChecksCurrentCoreAccountAccessAndRevokesRejectedSession() {
        when(provider.refresh("old-refresh")).thenReturn(TOKENS);
        givenRole("LEARNER");
        when(guard.canUseToken("keycloak-subject", ISSUED_AT)).thenReturn(false);

        assertThatExceptionOfType(IdentityAuthException.class)
            .isThrownBy(() -> service.refresh("old-refresh"))
            .satisfies(error -> assertThat(error.reason()).isEqualTo(Reason.ACCOUNT_LOCKED));
        verify(provider).logout("refresh");
    }

    @Test
    void neverReturnsAnUnverifiedTokenOrLeaksDecoderDetails() {
        when(provider.login("learner", "Password123!")).thenReturn(TOKENS);
        when(decoder.decode("access")).thenThrow(new JwtException("sensitive upstream content"));

        assertThatExceptionOfType(ServiceUnavailableException.class)
            .isThrownBy(() -> service.login("learner", "Password123!"))
            .withMessage("Learner sign-in is temporarily unavailable")
            .withNoCause();
        verify(provider).logout("refresh");
    }

    @Test
    void failsClosedBeforeContactingKeycloakWhenTokenVerificationIsUnavailable() {
        var serviceWithoutDecoder = new LearnerAuthService(provider, Optional.empty(), guard);

        assertThatExceptionOfType(ServiceUnavailableException.class)
            .isThrownBy(() -> serviceWithoutDecoder.login("learner", "Password123!"));
        assertThatExceptionOfType(ServiceUnavailableException.class)
            .isThrownBy(() -> serviceWithoutDecoder.register("learner@example.test", "Password123!", "Mai"));
        assertThatExceptionOfType(ServiceUnavailableException.class)
            .isThrownBy(() -> serviceWithoutDecoder.refresh("old-refresh"));
        verifyNoInteractions(provider, guard);
    }

    private void givenRole(String role) {
        when(decoder.decode("access")).thenReturn(Jwt.withTokenValue("access")
            .header("alg", "RS256")
            .subject("keycloak-subject")
            .issuedAt(ISSUED_AT)
            .claim("realm_access", Map.of("roles", List.of(role)))
            .build());
    }
}
