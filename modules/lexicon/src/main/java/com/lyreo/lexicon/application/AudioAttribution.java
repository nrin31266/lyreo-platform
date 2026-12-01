package com.lyreo.lexicon.application;

/** Recording-specific source facts, distinct from the dictionary text license. No HTML. */
public record AudioAttribution(String title, String author, String credit, String licenseName,
    String licenseUrl, String sourcePage, String sourceRevision, boolean modified) {}
