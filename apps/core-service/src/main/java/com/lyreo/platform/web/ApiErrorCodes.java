package com.lyreo.platform.web;

/**
 * Standard machine-readable error codes for the Core HTTP API.
 */
public final class ApiErrorCodes {
    public static final String REQUEST_VALIDATION_FAILED = "REQUEST_VALIDATION_FAILED";
    public static final String MALFORMED_REQUEST = "MALFORMED_REQUEST";
    public static final String AUTHENTICATION_REQUIRED = "AUTHENTICATION_REQUIRED";
    public static final String INVALID_CREDENTIALS = "INVALID_CREDENTIALS";
    public static final String ACCOUNT_LOCKED = "ACCOUNT_LOCKED";
    public static final String LEARNER_ROLE_REQUIRED = "LEARNER_ROLE_REQUIRED";
    public static final String EMAIL_ALREADY_REGISTERED = "EMAIL_ALREADY_REGISTERED";
    public static final String WEAK_PASSWORD = "WEAK_PASSWORD";
    public static final String INVALID_REFRESH_TOKEN = "INVALID_REFRESH_TOKEN";
    public static final String ACCESS_DENIED = "ACCESS_DENIED";
    public static final String FEATURE_ENTITLEMENT_REQUIRED = "FEATURE_ENTITLEMENT_REQUIRED";
    public static final String QUOTA_EXCEEDED = "QUOTA_EXCEEDED";
    public static final String RESOURCE_NOT_FOUND = "RESOURCE_NOT_FOUND";
    public static final String STATE_CONFLICT = "STATE_CONFLICT";
    public static final String STALE_REVISION = "STALE_REVISION";
    public static final String SESSION_EXPIRED = "SESSION_EXPIRED";
    public static final String IDEMPOTENCY_CONFLICT = "IDEMPOTENCY_CONFLICT";
    public static final String METHOD_NOT_ALLOWED = "METHOD_NOT_ALLOWED";
    public static final String UNSUPPORTED_MEDIA_TYPE = "UNSUPPORTED_MEDIA_TYPE";
    public static final String PAYLOAD_TOO_LARGE = "PAYLOAD_TOO_LARGE";
    public static final String RATE_LIMITED = "RATE_LIMITED";
    public static final String SERVICE_UNAVAILABLE = "SERVICE_UNAVAILABLE";
    public static final String INTERNAL_ERROR = "INTERNAL_ERROR";

    private ApiErrorCodes() {}
}
