package com.lyreo.vocabulary.domain;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.lyreo.vocabulary.application.port.SpacedRepetitionScheduler;
import com.lyreo.vocabulary.application.port.VocabularyCatalog;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Domain types for vocabulary study catalog, practice sessions, guess mode, and flashcard SRS. */
public final class VocabularyStudyModels {

    private VocabularyStudyModels() {}

    public static String classifySrsState(
        int reviewCount,
        Instant nextReviewAt,
        double stability,
        Instant now
    ) {
        if (reviewCount == 0) {
            return "NEW";
        }
        if (nextReviewAt == null || !nextReviewAt.isAfter(now)) {
            return "DUE";
        }
        return stability >= 5.0 ? "MASTERED" : "LEARNING";
    }

    public enum FlashcardScope {
        DUE_AND_NEW,
        ALL
    }

    public record StudySense(String pos, String definitionEn, String meaningVi) {}

    public record StudyContextNote(String pos, String meaningVi) {}

    public record StudyEntrySource(
        UUID id,
        UUID unitId,
        int position,
        String term,
        String ipaUk,
        String ipaUs,
        List<StudySense> senses,
        List<String> examples,
        List<String> examplesVi,
        List<StudyContextNote> contextNotes,
        UUID imageId,
        UUID ukAudioId,
        UUID usAudioId,
        UUID exampleAudioId,
        UUID secondExampleAudioId,
        long revision
    ) {}

    public record QuestionOption(String key, String text) {}

    public record Reveal(String ipaUk, String ipaUs, String ukAudioUrl, String usAudioUrl,
                         String meaningVi, String definitionEn, String example, String exampleVi) {
        public static final Reveal EMPTY = new Reveal(null, null, null, null, null, null, null, null);
    }

    /** Server-side locked question stored inside session snapshot JSON (includes correctAnswer). */
    public record SnapshotQuestion(
        UUID id,
        UUID entryId,
        PracticeMode mode,
        String prompt,
        String secondaryPrompt,
        String pos,
        String ipaUk,
        String ipaUs,
        UUID audioId,
        UUID ukAudioId,
        UUID usAudioId,
        UUID imageId,
        List<QuestionOption> options,
        List<String> scrambledLetters,
        List<Integer> wordLengths,
        String maskedTerm,
        List<Integer> blankPositions,
        String clozeSentence,
        Integer spanStart,
        Integer spanEnd,
        String exampleVi,
        String correctAnswer,
        String baseTerm,
        UUID unitId,
        Integer maxHints,
        Reveal reveal
    ) {
        public Reveal revealOrEmpty() {
            return reveal != null ? reveal : Reveal.EMPTY;
        }

        public SnapshotQuestion(UUID id, UUID entryId, PracticeMode mode, String prompt, String secondaryPrompt,
            String pos, String ipaUk, String ipaUs, UUID audioId, UUID ukAudioId, UUID usAudioId, UUID imageId,
            List<QuestionOption> options, List<String> scrambledLetters, List<Integer> wordLengths, String maskedTerm,
            List<Integer> blankPositions, String clozeSentence, Integer spanStart, Integer spanEnd, String exampleVi,
            String correctAnswer, String baseTerm, UUID unitId, Integer maxHints) {
            this(id, entryId, mode, prompt, secondaryPrompt, pos, ipaUk, ipaUs, audioId, ukAudioId, usAudioId, imageId,
                options, scrambledLetters, wordLengths, maskedTerm, blankPositions, clozeSentence, spanStart, spanEnd,
                exampleVi, correctAnswer, baseTerm, unitId, maxHints, null);
        }

        public SnapshotQuestion(
            UUID id,
            UUID entryId,
            PracticeMode mode,
            String prompt,
            String secondaryPrompt,
            String pos,
            String ipaUk,
            String ipaUs,
            UUID audioId,
            UUID ukAudioId,
            UUID usAudioId,
            UUID imageId,
            List<QuestionOption> options,
            List<String> scrambledLetters,
            List<Integer> wordLengths,
            String maskedTerm,
            List<Integer> blankPositions,
            String clozeSentence,
            Integer spanStart,
            Integer spanEnd,
            String exampleVi,
            String correctAnswer,
            String baseTerm
        ) {
            this(
                id, entryId, mode, prompt, secondaryPrompt, pos, ipaUk, ipaUs,
                audioId, ukAudioId, usAudioId, imageId, options, scrambledLetters, wordLengths,
                maskedTerm, blankPositions, clozeSentence, spanStart, spanEnd, exampleVi,
                correctAnswer, baseTerm, null, null, null
            );
        }
    }

    /** Null counters identify legacy sessions: never invent historical attempts. */
    public record QuestionState(
        List<Integer> revealedPositions, boolean checked, boolean gaveUp,
        Integer attemptCount, Integer wrongAttemptCount, Boolean firstAttemptCorrect,
        Integer firstAttemptHints, String latestAttemptId
    ) {
        public static final QuestionState EMPTY = new QuestionState(List.of(), false, false);
        public QuestionState(List<Integer> revealedPositions, boolean checked, boolean gaveUp) {
            this(revealedPositions, checked, gaveUp, null, null, null, null, null);
        }
        public QuestionState withHints(List<Integer> positions) {
            return new QuestionState(positions, checked, gaveUp, attemptCount, wrongAttemptCount,
                firstAttemptCorrect, firstAttemptHints, latestAttemptId);
        }
    }

    public record SessionSnapshot(
        UUID packId, UUID unitId, String unitTitle, String unitLevel, long unitRevision,
        PracticeMode mode, List<SnapshotQuestion> questions, Integer interactionVersion,
        @JsonInclude(JsonInclude.Include.NON_NULL) List<UUID> selectedEntryIds
    ) {
        public SessionSnapshot(UUID packId, UUID unitId, String unitTitle, String unitLevel, long unitRevision,
            PracticeMode mode, List<SnapshotQuestion> questions) {
            this(packId, unitId, unitTitle, unitLevel, unitRevision, mode, questions, null, null);
        }
        public SessionSnapshot(UUID packId, UUID unitId, String unitTitle, String unitLevel, long unitRevision,
            PracticeMode mode, List<SnapshotQuestion> questions, Integer interactionVersion) {
            this(packId, unitId, unitTitle, unitLevel, unitRevision, mode, questions, interactionVersion, null);
        }
        public boolean retryEnabled() { return mode == PracticeMode.GUESS_WORD && Integer.valueOf(2).equals(interactionVersion); }
        public int effectiveVersion() { return retryEnabled() ? 2 : 1; }
    }

    /** Learner-facing question view (never exposes correctAnswer before submission or check). */
    public record QuestionView(
        UUID id,
        UUID entryId,
        PracticeMode mode,
        String prompt,
        String secondaryPrompt,
        String pos,
        String ipaUk,
        String ipaUs,
        UUID audioId,
        UUID ukAudioId,
        UUID usAudioId,
        UUID imageId,
        List<QuestionOption> options,
        List<String> scrambledLetters,
        List<Integer> wordLengths,
        String maskedTerm,
        List<Integer> blankPositions,
        String clozeSentence,
        Integer spanStart,
        Integer spanEnd,
        String exampleVi,
        Integer maxHints,
        Integer hintsUsed,
        Integer hintsRemaining,
        List<Integer> revealedPositions,
        Boolean checked,
        Boolean gaveUp,
        UUID unitId,
        Integer attemptCount, Integer wrongAttemptCount, Boolean firstAttemptCorrect,
        Integer firstAttemptHints, String latestAttemptId
    ) {
        public static QuestionView from(SnapshotQuestion q) {
            return from(q, null);
        }

        public static QuestionView from(SnapshotQuestion q, QuestionState state) {
            return from(q, state, null);
        }

        public static QuestionView from(SnapshotQuestion q, QuestionState state, UUID sessionUnitId) {
            return from(q, state, sessionUnitId, false);
        }
        public static QuestionView from(SnapshotQuestion q, QuestionState state, UUID sessionUnitId, boolean retry) {
            boolean isGuess = q.mode() == PracticeMode.GUESS_WORD;
            String secondary = switch (q.mode()) {
                case CHOOSE_MEANING -> null;
                case GUESS_WORD, CHOOSE_WORD -> VocabularyExerciseGenerator.redactGuessText(q.secondaryPrompt(), q.baseTerm());
                default -> q.secondaryPrompt();
            };
            List<Integer> revealed = state != null && state.revealedPositions() != null
                ? List.copyOf(state.revealedPositions())
                : List.of();
            String effectiveMasked = isGuess
                ? VocabularyExerciseGenerator.maskWithRevealed(q.baseTerm(), revealed)
                : q.maskedTerm();
            Integer maxHints = q.maxHints();
            Integer hintsUsed = isGuess ? revealed.size() : null;
            Integer hintsRemaining = isGuess && maxHints != null ? Math.max(0, maxHints - revealed.size()) : null;
            List<Integer> exposedRevealed = isGuess ? revealed : null;
            Boolean checkedFlag = isGuess
                ? Boolean.valueOf(state != null && state.checked())
                : (state != null && state.checked() ? Boolean.TRUE : null);
            Boolean gaveUpFlag = isGuess
                ? Boolean.valueOf(state != null && state.gaveUp())
                : (state != null && state.checked() ? Boolean.valueOf(state.gaveUp()) : null);
            return new QuestionView(
                q.id(),
                q.entryId(),
                q.mode(),
                isGuess ? VocabularyExerciseGenerator.redactGuessText(q.prompt(), q.baseTerm()) : q.prompt(),
                secondary,
                isGuess ? VocabularyExerciseGenerator.redactGuessText(q.pos(), q.baseTerm()) : q.pos(),
                isGuess ? null : q.ipaUk(),
                isGuess ? null : q.ipaUs(),
                isGuess ? null : q.audioId(),
                isGuess ? null : q.ukAudioId(),
                isGuess ? null : q.usAudioId(),
                q.imageId(),
                isGuess ? null : q.options(),
                isGuess ? null : q.scrambledLetters(),
                q.wordLengths(),
                effectiveMasked,
                q.blankPositions(),
                isGuess ? VocabularyExerciseGenerator.redactGuessText(q.clozeSentence(), q.baseTerm()) : q.clozeSentence(),
                q.spanStart(),
                q.spanEnd(),
                isGuess ? VocabularyExerciseGenerator.redactGuessText(q.exampleVi(), q.baseTerm()) : q.exampleVi(),
                maxHints,
                hintsUsed,
                hintsRemaining,
                exposedRevealed,
                checkedFlag,
                gaveUpFlag,
                q.unitId() != null ? q.unitId() : sessionUnitId,
                retry ? (state == null || state.attemptCount() == null ? 0 : state.attemptCount()) : null,
                retry ? (state == null || state.wrongAttemptCount() == null ? 0 : state.wrongAttemptCount()) : null,
                retry && state != null ? state.firstAttemptCorrect() : null,
                retry && state != null ? state.firstAttemptHints() : null,
                retry && state != null ? state.latestAttemptId() : null
            );
        }

        @com.fasterxml.jackson.annotation.JsonProperty("imageUrl")
        public String imageUrl() {
            return imageId != null ? "/api/v1/vocabulary/entries/" + entryId + "/media/" + imageId : null;
        }

        @com.fasterxml.jackson.annotation.JsonProperty("audioUrl")
        public String audioUrl() {
            if (mode == PracticeMode.GUESS_WORD || audioId == null) {
                return null;
            }
            return "/api/v1/vocabulary/entries/" + entryId + "/media/" + audioId;
        }

        @com.fasterxml.jackson.annotation.JsonProperty("ukAudioUrl")
        public String ukAudioUrl() {
            if (mode == PracticeMode.GUESS_WORD || ukAudioId == null) {
                return null;
            }
            return "/api/v1/vocabulary/entries/" + entryId + "/media/" + ukAudioId;
        }

        @com.fasterxml.jackson.annotation.JsonProperty("usAudioUrl")
        public String usAudioUrl() {
            if (mode == PracticeMode.GUESS_WORD || usAudioId == null) {
                return null;
            }
            return "/api/v1/vocabulary/entries/" + entryId + "/media/" + usAudioId;
        }
    }

    public record HintResponse(
        UUID questionId,
        String maskedTerm,
        List<Integer> revealedPositions,
        int hintsUsed,
        int hintsRemaining
    ) {}

    public record CheckQuestionResponse(
        long revision,
        UUID questionId,
        UUID entryId,
        String prompt,
        @JsonInclude(JsonInclude.Include.NON_NULL) String baseTerm,
        String learnerAnswer,
        @JsonInclude(JsonInclude.Include.NON_NULL) String correctAnswer,
        boolean correct,
        int hintsUsed,
        boolean gaveUp,
        UUID unitId,
        Boolean retryAllowed, Integer attemptCount, Integer wrongAttemptCount,
        Boolean firstAttemptCorrect, Integer firstAttemptHints, String attemptId,
        @JsonInclude(JsonInclude.Include.NON_NULL) String ipaUk,
        @JsonInclude(JsonInclude.Include.NON_NULL) String ipaUs,
        @JsonInclude(JsonInclude.Include.NON_NULL) String ukAudioUrl,
        @JsonInclude(JsonInclude.Include.NON_NULL) String usAudioUrl,
        @JsonInclude(JsonInclude.Include.NON_NULL) String meaningVi,
        @JsonInclude(JsonInclude.Include.NON_NULL) String definitionEn,
        @JsonInclude(JsonInclude.Include.NON_NULL) String example,
        @JsonInclude(JsonInclude.Include.NON_NULL) String exampleVi
    ) {
        public CheckQuestionResponse(long revision, UUID questionId, UUID entryId, String prompt, String baseTerm,
            String learnerAnswer, String correctAnswer, boolean correct, int hintsUsed, boolean gaveUp, UUID unitId,
            Boolean retryAllowed, Integer attemptCount, Integer wrongAttemptCount, Boolean firstAttemptCorrect,
            Integer firstAttemptHints, String attemptId, Reveal reveal) {
            this(revision, questionId, entryId, prompt, baseTerm, learnerAnswer, correctAnswer, correct, hintsUsed, gaveUp,
                unitId, retryAllowed, attemptCount, wrongAttemptCount, firstAttemptCorrect, firstAttemptHints, attemptId,
                reveal.ipaUk(), reveal.ipaUs(), reveal.ukAudioUrl(), reveal.usAudioUrl(),
                reveal.meaningVi(), reveal.definitionEn(), reveal.example(), reveal.exampleVi());
        }

        public CheckQuestionResponse(long revision, UUID questionId, UUID entryId, String prompt, String baseTerm,
            String learnerAnswer, String correctAnswer, boolean correct, int hintsUsed, boolean gaveUp, UUID unitId,
            Boolean retryAllowed, Integer attemptCount, Integer wrongAttemptCount, Boolean firstAttemptCorrect,
            Integer firstAttemptHints, String attemptId) {
            this(revision, questionId, entryId, prompt, baseTerm, learnerAnswer, correctAnswer, correct, hintsUsed, gaveUp,
                unitId, retryAllowed, attemptCount, wrongAttemptCount, firstAttemptCorrect, firstAttemptHints, attemptId, Reveal.EMPTY);
        }

        public CheckQuestionResponse(long revision, UUID questionId, UUID entryId, String prompt, String baseTerm,
            String learnerAnswer, String correctAnswer, boolean correct, int hintsUsed, boolean gaveUp, UUID unitId) {
            this(revision, questionId, entryId, prompt, baseTerm, learnerAnswer, correctAnswer, correct, hintsUsed, gaveUp,
                unitId, null, null, null, null, null, null);
        }
        public CheckQuestionResponse(long revision, UUID questionId, UUID entryId, String prompt, String baseTerm,
            String learnerAnswer, String correctAnswer, boolean correct, int hintsUsed, boolean gaveUp) {
            this(revision, questionId, entryId, prompt, baseTerm, learnerAnswer, correctAnswer, correct, hintsUsed, gaveUp, null);
        }
    }

    public record QuestionFeedback(
        UUID questionId,
        UUID entryId,
        String prompt,
        String baseTerm,
        String learnerAnswer,
        String correctAnswer,
        boolean correct,
        int hintsUsed,
        boolean gaveUp,
        UUID unitId,
        @JsonInclude(JsonInclude.Include.NON_NULL) String ipaUk,
        @JsonInclude(JsonInclude.Include.NON_NULL) String ipaUs,
        @JsonInclude(JsonInclude.Include.NON_NULL) String ukAudioUrl,
        @JsonInclude(JsonInclude.Include.NON_NULL) String usAudioUrl,
        @JsonInclude(JsonInclude.Include.NON_NULL) String meaningVi,
        @JsonInclude(JsonInclude.Include.NON_NULL) String definitionEn,
        @JsonInclude(JsonInclude.Include.NON_NULL) String example,
        @JsonInclude(JsonInclude.Include.NON_NULL) String exampleVi
    ) {
        public QuestionFeedback(UUID questionId, UUID entryId, String prompt, String baseTerm, String learnerAnswer,
            String correctAnswer, boolean correct, int hintsUsed, boolean gaveUp, UUID unitId, Reveal reveal) {
            this(questionId, entryId, prompt, baseTerm, learnerAnswer, correctAnswer, correct, hintsUsed, gaveUp, unitId,
                reveal.ipaUk(), reveal.ipaUs(), reveal.ukAudioUrl(), reveal.usAudioUrl(),
                reveal.meaningVi(), reveal.definitionEn(), reveal.example(), reveal.exampleVi());
        }
        public QuestionFeedback(UUID questionId, UUID entryId, String prompt, String baseTerm, String learnerAnswer,
            String correctAnswer, boolean correct, int hintsUsed, boolean gaveUp, UUID unitId) {
            this(questionId, entryId, prompt, baseTerm, learnerAnswer, correctAnswer, correct, hintsUsed, gaveUp, unitId, Reveal.EMPTY);
        }
        public QuestionFeedback(UUID questionId, UUID entryId, String prompt, String baseTerm, String learnerAnswer,
            String correctAnswer, boolean correct, int hintsUsed, boolean gaveUp) {
            this(questionId, entryId, prompt, baseTerm, learnerAnswer, correctAnswer, correct, hintsUsed, gaveUp, null);
        }
        public QuestionFeedback(
            UUID questionId,
            UUID entryId,
            String prompt,
            String baseTerm,
            String learnerAnswer,
            String correctAnswer,
            boolean correct
        ) {
            this(questionId, entryId, prompt, baseTerm, learnerAnswer, correctAnswer, correct, 0, false);
        }
    }

    public record RetryStats(
        int firstAttemptCorrectCount, int firstAttemptAccuracyPercent, int correctAfterRetryCount,
        int gaveUpCount, int unfinishedCount, int completedCount, int unassistedFirstCorrectCount,
        long attemptCount, long wrongAttemptCount, int hintsUsed
    ) {}

    public record SessionResult(
        int correctCount, int totalCount, int accuracyPercent, List<QuestionFeedback> questions, RetryStats retryStats
    ) {
        public SessionResult(int correctCount, int totalCount, int accuracyPercent, List<QuestionFeedback> questions) {
            this(correctCount, totalCount, accuracyPercent, questions, null);
        }
    }

    public record SessionView(
        UUID id,
        UUID packId,
        UUID unitId,
        String unitTitle,
        PracticeMode mode,
        String status,
        long revision,
        Instant createdAt,
        Instant expiresAt,
        Instant submittedAt,
        List<QuestionView> questions,
        Map<UUID, String> answers,
        SessionResult result,
        List<QuestionFeedback> checkedFeedback,
        Integer interactionVersion
    ) {
        public SessionView(UUID id, UUID packId, UUID unitId, String unitTitle, PracticeMode mode, String status,
            long revision, Instant createdAt, Instant expiresAt, Instant submittedAt, List<QuestionView> questions,
            Map<UUID, String> answers, SessionResult result, List<QuestionFeedback> checkedFeedback) {
            this(id, packId, unitId, unitTitle, mode, status, revision, createdAt, expiresAt, submittedAt,
                questions, answers, result, checkedFeedback, 1);
        }
        public SessionView {
            checkedFeedback = checkedFeedback == null ? List.of() : List.copyOf(checkedFeedback);
        }
        public SessionView(UUID id, UUID packId, UUID unitId, String unitTitle, PracticeMode mode, String status,
            long revision, Instant createdAt, Instant expiresAt, Instant submittedAt, List<QuestionView> questions,
            Map<UUID, String> answers, SessionResult result) {
            this(id, packId, unitId, unitTitle, mode, status, revision, createdAt, expiresAt, submittedAt,
                questions, answers, result, List.of());
        }
    }

    public record SessionSummary(
        UUID id,
        UUID packId,
        UUID unitId,
        String unitTitle,
        PracticeMode mode,
        String status,
        long revision,
        int questionCount,
        Integer correctCount,
        Integer totalCount,
        Instant createdAt,
        Instant expiresAt,
        Instant submittedAt
    ) {
        public SessionSummary(
            UUID id,
            UUID packId,
            UUID unitId,
            PracticeMode mode,
            String status,
            long revision,
            int questionCount,
            Integer correctCount,
            Integer totalCount,
            Instant createdAt,
            Instant expiresAt,
            Instant submittedAt
        ) {
            this(id, packId, unitId, null, mode, status, revision, questionCount,
                correctCount, totalCount, createdAt, expiresAt, submittedAt);
        }
    }

    public record IntervalPreview(
        Instant nextReviewAt,
        long intervalDays,
        long intervalMinutes
    ) {
        public IntervalPreview(Instant nextReviewAt, long intervalDays) {
            this(nextReviewAt, intervalDays, Math.max(1L, intervalDays * 24L * 60L));
        }
    }

    public record FlashcardCounts(
        Integer dueAndNewUnit,
        Integer allUnit,
        int dueAndNewPack,
        int allPack,
        int dueCount,
        int newCount,
        int learningCount,
        int masteredCount
    ) {}

    public record FlashcardItem(
        UUID entryId,
        UUID unitId,
        String unitLevel,
        int position,
        String term,
        long revision,
        VocabularyCatalog.LearningContent content,
        UUID imageId,
        UUID ukAudioId,
        UUID usAudioId,
        UUID exampleAudioId,
        UUID secondExampleAudioId,
        String imageUrl,
        String ukAudioUrl,
        String usAudioUrl,
        String exampleAudioUrl,
        String secondExampleAudioUrl,
        String srsState,
        int reviewCount,
        int lapseCount,
        double stability,
        double difficulty,
        Instant nextReviewAt,
        Map<SpacedRepetitionScheduler.Rating, IntervalPreview> intervalPreviews
    ) {}

    public record FlashcardDeckResponse(
        UUID packId,
        UUID unitId,
        FlashcardScope scope,
        FlashcardCounts counts,
        List<FlashcardItem> items
    ) {}

    public record FlashcardReviewResponse(
        UUID entryId,
        UUID unitId,
        UUID packId,
        String srsState,
        Instant nextReviewAt,
        double stability,
        double difficulty,
        int reviewCount,
        int lapseCount,
        Map<SpacedRepetitionScheduler.Rating, IntervalPreview> intervalPreviews
    ) {}
}
