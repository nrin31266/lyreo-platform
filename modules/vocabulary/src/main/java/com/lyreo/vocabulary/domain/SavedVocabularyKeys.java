package com.lyreo.vocabulary.domain;

import java.util.UUID;

/** Shared identity rules for saving and read-only saved-state lookup. */
public final class SavedVocabularyKeys {
    private SavedVocabularyKeys() {}
    public static String entrySense(UUID entryId,int senseIndex) {return "ENTRY:"+entryId+":SENSE:"+senseIndex;}
    public static String lexiconSense(UUID senseId) {return "LEXICON_SENSE:"+senseId;}
}
