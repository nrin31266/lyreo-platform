package com.lyreo.learner.domain;

import java.net.URI;

public record DonationSettings(long revision, boolean enabled, String purpose, String url) {
    public static boolean validDestination(String url) {
        try {
            URI uri = URI.create(url);
            return "https".equals(uri.getScheme()) && uri.getHost() != null && uri.getHost().contains(".")
                && uri.getRawUserInfo() == null && uri.getPort() == -1 && uri.getRawFragment() == null
                && uri.toASCIIString().equals(url);
        } catch (IllegalArgumentException malformed) {
            return false;
        }
    }
}
