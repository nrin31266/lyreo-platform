package com.lyreo.platform.storage;

/** Raised when object storage is temporarily unreachable or returns a transient error. */
public class StorageUnavailableException extends RuntimeException {
    public StorageUnavailableException(String message, Throwable cause) {
        super(message, cause);
    }
}
