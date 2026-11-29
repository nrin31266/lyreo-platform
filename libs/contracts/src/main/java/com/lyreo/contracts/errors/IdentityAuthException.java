package com.lyreo.contracts.errors;

/** A learner authentication failure safe to expose through the Core HTTP API. */
public final class IdentityAuthException extends RuntimeException {
    private final Reason reason;

    public IdentityAuthException(Reason reason) {
        super(reason.detail);
        this.reason = reason;
    }

    public Reason reason() {
        return reason;
    }

    public enum Reason {
        INVALID_CREDENTIALS("The sign-in credentials are incorrect."),
        ACCOUNT_LOCKED("This learner account is locked."),
        LEARNER_ROLE_REQUIRED("A learner account is required."),
        EMAIL_ALREADY_REGISTERED("This email is already registered."),
        WEAK_PASSWORD("The password did not meet the account password policy."),
        INVALID_REFRESH_TOKEN("The session cannot be refreshed.");

        private final String detail;

        Reason(String detail) {
            this.detail = detail;
        }
    }
}
