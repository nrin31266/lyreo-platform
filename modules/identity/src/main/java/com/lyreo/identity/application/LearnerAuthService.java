package com.lyreo.identity.application;

import com.lyreo.contracts.errors.IdentityAuthException;
import com.lyreo.contracts.errors.IdentityAuthException.Reason;
import com.lyreo.contracts.errors.ServiceUnavailableException;
import com.lyreo.contracts.identity.AccountAccessGuard;
import com.lyreo.identity.application.port.LearnerAuthProvider;
import com.lyreo.identity.application.port.LearnerAuthProvider.Tokens;
import java.util.Collection;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.function.Supplier;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.stereotype.Service;

@Service
public class LearnerAuthService {
    private final LearnerAuthProvider provider;
    private final Optional<JwtDecoder> decoder;
    private final AccountAccessGuard accountAccess;

    public LearnerAuthService(
        LearnerAuthProvider provider, Optional<JwtDecoder> decoder, AccountAccessGuard accountAccess
    ) {
        this.provider = provider;
        this.decoder = decoder;
        this.accountAccess = accountAccess;
    }

    public Tokens login(String identifier, String password) {
        return issueVerified(() -> provider.login(identifier.strip(), password));
    }

    public Tokens register(String email, String password, String displayName) {
        String normalizedEmail = email.strip().toLowerCase(Locale.ROOT);
        return issueVerified(() -> {
            provider.register(normalizedEmail, password, displayName.strip());
            try {
                return provider.login(normalizedEmail, password);
            } catch (IdentityAuthException failure) {
                if (failure.reason() != Reason.INVALID_CREDENTIALS) throw failure;
                throw new ServiceUnavailableException("SERVICE_UNAVAILABLE",
                    "Your account was created, but sign-in is temporarily unavailable", null);
            }
        });
    }

    public Tokens refresh(String refreshToken) {
        return issueVerified(() -> provider.refresh(refreshToken));
    }

    public void logout(String refreshToken) {
        provider.logout(refreshToken);
    }

    private Tokens issueVerified(Supplier<Tokens> issue) {
        JwtDecoder verifier = decoder.orElseThrow(LearnerAuthService::verificationUnavailable);
        Tokens tokens = issue.get();
        try {
            Jwt access = verifier.decode(tokens.accessToken());
            String subject = access.getSubject();
            if (subject == null || subject.isBlank() || access.getIssuedAt() == null) {
                throw new JwtException("Required token claims are missing");
            }
            if (!(access.getClaims().get("realm_access") instanceof Map<?, ?> realmAccess)
                || !(realmAccess.get("roles") instanceof Collection<?> roles)
                || !roles.contains("LEARNER")) {
                throw new IdentityAuthException(Reason.LEARNER_ROLE_REQUIRED);
            }
            if (!accountAccess.canUseToken(subject, access.getIssuedAt())) {
                throw new IdentityAuthException(Reason.ACCOUNT_LOCKED);
            }
            return tokens;
        } catch (JwtException failure) {
            provider.logout(tokens.refreshToken());
            throw verificationUnavailable();
        } catch (RuntimeException failure) {
            provider.logout(tokens.refreshToken());
            throw failure;
        }
    }

    private static ServiceUnavailableException verificationUnavailable() {
        return new ServiceUnavailableException(
            "SERVICE_UNAVAILABLE", "Learner sign-in is temporarily unavailable", null);
    }
}
