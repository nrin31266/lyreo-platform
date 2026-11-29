package com.lyreo.identity.application.port;

public interface LearnerAuthProvider {
    Tokens login(String identifier, String password);
    void register(String email, String password, String displayName);
    Tokens refresh(String refreshToken);
    void logout(String refreshToken);

    record Tokens(String accessToken, String refreshToken, long expiresIn, String tokenType) {
        @Override
        public String toString() {
            return "Tokens[redacted]";
        }
    }
}
