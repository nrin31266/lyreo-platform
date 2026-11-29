package com.lyreo.identity.api;

import com.lyreo.identity.application.LearnerAuthService;
import com.lyreo.identity.application.port.LearnerAuthProvider.Tokens;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping(path = "/api/v1/auth", consumes = MediaType.APPLICATION_JSON_VALUE)
public class MobileAuthController {
    private final LearnerAuthService auth;

    public MobileAuthController(LearnerAuthService auth) {
        this.auth = auth;
    }

    @PostMapping("/login")
    public ResponseEntity<AuthTokenResponse> login(@Valid @RequestBody LoginRequest request) {
        return sessionResponse(HttpStatus.OK, auth.login(request.identifier(), request.password()));
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public ResponseEntity<AuthTokenResponse> register(@Valid @RequestBody RegisterRequest request) {
        return sessionResponse(HttpStatus.CREATED, auth.register(request.email(), request.password(), request.displayName()));
    }

    @PostMapping("/refresh")
    public ResponseEntity<AuthTokenResponse> refresh(@Valid @RequestBody RefreshTokenRequest request) {
        return sessionResponse(HttpStatus.OK, auth.refresh(request.refreshToken()));
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public ResponseEntity<Void> logout(@Valid @RequestBody RefreshTokenRequest request) {
        auth.logout(request.refreshToken());
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    private static ResponseEntity<AuthTokenResponse> sessionResponse(HttpStatus status, Tokens tokens) {
        var body = new AuthTokenResponse(tokens.accessToken(), tokens.refreshToken(), tokens.expiresIn(), tokens.tokenType());
        return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).body(body);
    }

    public record LoginRequest(
        @NotBlank @Size(max = 254) String identifier,
        @NotBlank @Size(max = 1024) String password
    ) {
        @Override
        public String toString() {
            return "LoginRequest[redacted]";
        }
    }

    public record RegisterRequest(
        @NotBlank @Email @Size(max = 254) String email,
        @NotBlank @Size(min = 8, max = 1024) String password,
        @NotBlank @Size(max = 80) String displayName
    ) {
        public RegisterRequest {
            if (email != null) email = email.strip();
            if (displayName != null) displayName = displayName.strip();
        }

        @Override
        public String toString() {
            return "RegisterRequest[redacted]";
        }
    }

    public record RefreshTokenRequest(@NotBlank @Size(max = 16384) String refreshToken) {
        @Override
        public String toString() {
            return "RefreshTokenRequest[redacted]";
        }
    }

    public record AuthTokenResponse(String accessToken, String refreshToken, long expiresIn, String tokenType) {
        @Override
        public String toString() {
            return "AuthTokenResponse[redacted]";
        }
    }
}
