package com.lyreo.vocabulary.application;

import com.lyreo.contracts.errors.RequestValidationException;
import com.lyreo.vocabulary.domain.SavedVocabularyKeys;
import java.util.UUID;

/** Exactly one explicit sense identity; headword/text similarity is not a saved-state match. */
public record SavedVocabularyTarget(Type type,UUID lexiconSenseId,UUID sourceEntryId,Integer senseIndex) {
    public enum Type { LEXICON_SENSE, ENTRY_SENSE }
    public String dedupKey() {
        if(type==Type.LEXICON_SENSE && lexiconSenseId!=null && sourceEntryId==null && senseIndex==null)
            return SavedVocabularyKeys.lexiconSense(lexiconSenseId);
        if(type==Type.ENTRY_SENSE && lexiconSenseId==null && sourceEntryId!=null && senseIndex!=null && senseIndex>=0 && senseIndex<=50)
            return SavedVocabularyKeys.entrySense(sourceEntryId,senseIndex);
        throw new RequestValidationException("Each target must identify exactly one lexicon sense or entry sense");
    }
}
