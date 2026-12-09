package com.lyreo.vocabulary;

import static org.assertj.core.api.Assertions.assertThat;

import com.lyreo.vocabulary.domain.PracticeMode;
import com.lyreo.vocabulary.domain.VocabularyAnswerGrader;
import com.lyreo.vocabulary.domain.VocabularyExerciseGenerator;
import com.lyreo.vocabulary.domain.VocabularyStudyModels.QuestionOption;
import com.lyreo.vocabulary.domain.VocabularyStudyModels.SnapshotQuestion;
import com.lyreo.vocabulary.domain.VocabularyStudyModels.StudyContextNote;
import com.lyreo.vocabulary.domain.VocabularyStudyModels.StudyEntrySource;
import com.lyreo.vocabulary.domain.VocabularyStudyModels.StudySense;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class VocabularyExerciseGeneratorTest {

    private final VocabularyExerciseGenerator generator = new VocabularyExerciseGenerator();
    private final VocabularyAnswerGrader grader = new VocabularyAnswerGrader();

    @Test
    void enforcesAllSixModeRulesAndAvailability() {
        UUID audio1 = UUID.randomUUID();
        UUID audio2 = UUID.randomUUID();

        List<StudyEntrySource> entries = List.of(
            entry(1, "achieve", "đạt được", "to succeed in finishing something",
                "She achieved her goals after years of effort.", audio1),
            entry(2, "accomplish", "đạt được", "to succeed in doing something",
                "They accomplished the mission.", audio2),
            entry(3, "pepper", "hạt tiêu", "a spicy seasoning",
                "Add some pepper to the soup.", null),
            entry(4, "run", "chạy", "to move quickly on foot",
                "He is running along the river.", null),
            entry(5, "resilient", "kiên cường", "able to recover quickly",
                "A completely unrelated sentence.", null)
        );

        Map<PracticeMode, Integer> availability = generator.modeAvailability(entries);
        // Only 2 entries have audio (achieve, accomplish)
        assertThat(availability.get(PracticeMode.LISTEN_WRITE)).isEqualTo(2);
        // achieve ("achieved"), accomplish ("accomplished"), pepper ("pepper"), run ("running") match; resilient does not
        assertThat(availability.get(PracticeMode.CONTEXT_CLOZE)).isEqualTo(4);
        assertThat(availability.get(PracticeMode.LETTER_SCRAMBLE)).isEqualTo(5);
        assertThat(availability.get(PracticeMode.MISSING_LETTERS)).isEqualTo(5);
        assertThat(availability.get(PracticeMode.CHOOSE_MEANING)).isEqualTo(5);
        assertThat(availability.get(PracticeMode.CHOOSE_WORD)).isEqualTo(5);
        assertThat(availability.get(PracticeMode.GUESS_WORD)).isEqualTo(5);
        assertThat(availability.get(PracticeMode.MIXED)).isEqualTo(5);

        // CHOOSE_MEANING: no duplicate-meaning distractors ("đạt được" appears at most once)
        List<SnapshotQuestion> meaningQs = generator.generateQuestions(entries, PracticeMode.CHOOSE_MEANING, 10, 42L);
        for (SnapshotQuestion q : meaningQs) {
            List<String> optionTexts = q.options().stream().map(QuestionOption::text).toList();
            assertThat(optionTexts).hasSizeBetween(2, 4);
            assertThat(optionTexts.stream().map(grader::normalize).toList()).doesNotHaveDuplicates();
        }

        // CHOOSE_WORD: for "achieve" ("đạt được"), "accomplish" (also "đạt được") must NOT be a distractor
        List<SnapshotQuestion> wordQs = generator.generateQuestions(entries, PracticeMode.CHOOSE_WORD, 10, 42L);
        SnapshotQuestion achieveWordQ = wordQs.stream()
            .filter(q -> q.baseTerm().equals("achieve"))
            .findFirst()
            .orElseThrow();
        assertThat(achieveWordQ.options())
            .extracting(QuestionOption::text)
            .contains("achieve")
            .doesNotContain("accomplish");

        // LETTER_SCRAMBLE: exact letter multiplicity for "pepper" (3 p, 2 e, 1 r) and scrambled
        List<SnapshotQuestion> scrambleQs = generator.generateQuestions(entries, PracticeMode.LETTER_SCRAMBLE, 10, 42L);
        SnapshotQuestion pepperScramble = scrambleQs.stream()
            .filter(q -> q.baseTerm().equals("pepper"))
            .findFirst()
            .orElseThrow();
        Map<String, Long> freq = new HashMap<>();
        for (String letter : pepperScramble.scrambledLetters()) {
            freq.merge(letter, 1L, Long::sum);
        }
        assertThat(freq).containsEntry("p", 3L).containsEntry("e", 2L).containsEntry("r", 1L);
        assertThat(String.join("", pepperScramble.scrambledLetters())).isNotEqualTo("pepper");

        // MISSING_LETTERS: at least 1 blank
        List<SnapshotQuestion> missingQs = generator.generateQuestions(entries, PracticeMode.MISSING_LETTERS, 10, 42L);
        for (SnapshotQuestion q : missingQs) {
            assertThat(q.blankPositions()).isNotEmpty();
            assertThat(q.maskedTerm()).contains("_");
        }

        // CONTEXT_CLOZE: 4 multiple-choice options A-D with inflected target ("achieved", "running")
        List<SnapshotQuestion> clozeQs = generator.generateQuestions(entries, PracticeMode.CONTEXT_CLOZE, 10, 42L);
        SnapshotQuestion achieveCloze = clozeQs.stream()
            .filter(q -> q.baseTerm().equals("achieve"))
            .findFirst()
            .orElseThrow();
        assertThat(achieveCloze.options()).hasSize(4);
        assertThat(achieveCloze.options().stream().map(QuestionOption::key).toList())
            .containsExactly("A", "B", "C", "D");
        assertThat(achieveCloze.options())
            .extracting(QuestionOption::text)
            .contains("achieved")
            .doesNotContain("accomplish", "accomplished");
        String achieveCorrectText = achieveCloze.options().stream()
            .filter(o -> o.key().equals(achieveCloze.correctAnswer()))
            .findFirst().orElseThrow().text();
        assertThat(achieveCorrectText).isEqualTo("achieved");
        assertThat(achieveCloze.clozeSentence()).isEqualTo("She _____ her goals after years of effort.");
        assertThat(achieveCloze.spanStart()).isEqualTo(4);
        assertThat(achieveCloze.spanEnd()).isEqualTo(12);

        SnapshotQuestion runCloze = clozeQs.stream()
            .filter(q -> q.baseTerm().equals("run"))
            .findFirst()
            .orElseThrow();
        String runCorrectText = runCloze.options().stream()
            .filter(o -> o.key().equals(runCloze.correctAnswer()))
            .findFirst().orElseThrow().text();
        assertThat(runCorrectText).isEqualTo("running");
        assertThat(runCloze.clozeSentence()).isEqualTo("He is _____ along the river.");

        // Key-based grading (case-insensitive trimmed A-D option key)
        assertThat(grader.isCorrect(achieveCloze, "  " + achieveCloze.correctAnswer().toLowerCase() + "  ")).isTrue();
        String wrongKey = achieveCloze.options().stream()
            .map(QuestionOption::key)
            .filter(k -> !k.equals(achieveCloze.correctAnswer()))
            .findFirst().orElseThrow();
        assertThat(grader.isCorrect(achieveCloze, wrongKey)).isFalse();

        // GUESS_WORD: all letters masked, maxHints = letterCount - 1, left-to-right hint reveal, eligible without example match
        List<SnapshotQuestion> guessQs = generator.generateQuestions(entries, PracticeMode.GUESS_WORD, 10, 42L);
        assertThat(guessQs).hasSize(5);
        SnapshotQuestion pepperGuess = guessQs.stream()
            .filter(q -> q.baseTerm().equals("pepper"))
            .findFirst()
            .orElseThrow();
        assertThat(pepperGuess.prompt()).isEqualTo("hạt tiêu");
        assertThat(pepperGuess.maskedTerm()).isEqualTo("******");
        assertThat(pepperGuess.maxHints()).isEqualTo(5);
        assertThat(pepperGuess.clozeSentence()).contains("******");
        assertThat(VocabularyExerciseGenerator.nextRevealPosition("pepper", List.of())).hasValue(0);
        assertThat(VocabularyExerciseGenerator.nextRevealPosition("pepper", List.of(0))).hasValue(1);
        assertThat(VocabularyExerciseGenerator.maskWithRevealed("pepper", List.of(0, 1))).isEqualTo("pe****");

        SnapshotQuestion resilientGuess = guessQs.stream()
            .filter(q -> q.baseTerm().equals("resilient"))
            .findFirst()
            .orElseThrow();
        assertThat(resilientGuess.clozeSentence()).isNull();
        assertThat(resilientGuess.maxHints()).isEqualTo(8);

        // MIXED: distinct entries distributed across requested concrete modes
        List<SnapshotQuestion> mixedQs = generator.generateMixedQuestions(
            entries,
            List.of(PracticeMode.CHOOSE_MEANING, PracticeMode.LISTEN_WRITE, PracticeMode.CONTEXT_CLOZE),
            5,
            99L
        );
        assertThat(mixedQs).hasSize(5);
        assertThat(mixedQs.stream().map(SnapshotQuestion::entryId)).doesNotHaveDuplicates();
        assertThat(mixedQs.stream().map(SnapshotQuestion::mode).distinct().count()).isGreaterThanOrEqualTo(2);
    }

    @Test
    void guessMasksRepeatedInflectedAndCompatibilityFormsWithoutChangingOtherModes() {
        var source = entry(1, "apple", "An APPLE or apples", "an apple fruit",
            "I eat an apple and share another APPLE.", UUID.randomUUID());
        var guess = generator.generateQuestions(List.of(source), PracticeMode.GUESS_WORD, 1, 42).getFirst();
        assertThat(guess.prompt()).isEqualTo("An ***** or ******");
        assertThat(guess.secondaryPrompt()).isEqualTo("an ***** fruit");
        assertThat(guess.clozeSentence()).isEqualTo("I eat an ***** and share another *****.");
        assertThat(guess.correctAnswer()).isEqualTo("apple");
        assertThat(guess.ipaUk()).isNull();
        assertThat(guess.audioId()).isNull();
        var compatibility = entry(2, "go", "GO / went / gone", "to ＧＯ", "We went and go.", null);
        var cloze = generator.generateQuestions(List.of(source), List.of(source, compatibility), PracticeMode.CONTEXT_CLOZE, 1, 42).getFirst();
        assertThat(cloze.clozeSentence()).isEqualTo("I eat an _____ and share another APPLE.");
        assertThat(cloze.options()).hasSize(2);
        var next = generator.generateQuestions(List.of(compatibility), PracticeMode.GUESS_WORD, 1, 42).getFirst();
        assertThat(next.prompt()).isEqualTo("** / **** / ****");
        assertThat(next.secondaryPrompt()).isEqualTo("to **");
    }

    @Test
    void guessRedactionHandlesSmartApostrophesHyphensAndInflectedPhrases() {
        assertThat(VocabularyExerciseGenerator.redactGuessText("DON’T and don't", "don't"))
            .isEqualTo("***’* and ***'*");
        assertThat(VocabularyExerciseGenerator.redactGuessText("LONG‑TERM and long-term", "long-term"))
            .isEqualTo(java.text.Normalizer.normalize("****‑**** and ****-****", java.text.Normalizer.Form.NFKC));
        assertThat(VocabularyExerciseGenerator.redactGuessText("LOOK UP and looked up", "look up"))
            .isEqualTo("**** ** and ****** **");
    }

    @Test
    void readingLegacyGuessSnapshotRedactsTextAndPronunciationEvenAfterCheck() {
        var source = entry(1, "go", "đi", "to move", "We go.", null);
        var q = generator.generateQuestions(List.of(source), PracticeMode.GUESS_WORD, 1, 1).getFirst();
        var mapper = new tools.jackson.databind.ObjectMapper();
        var fields = new java.util.LinkedHashMap<String, Object>(mapper.convertValue(q, Map.class));
        fields.put("prompt", "GO"); fields.put("secondaryPrompt", "went and gone");
        fields.put("clozeSentence", "** and GO"); fields.put("exampleVi", "Hãy go");
        fields.put("ipaUk", "leaked-ipa"); fields.put("audioId", UUID.randomUUID());
        fields.put("ukAudioId", UUID.randomUUID()); fields.put("usAudioId", UUID.randomUUID());
        var legacy = mapper.convertValue(fields, SnapshotQuestion.class);
        var view = com.lyreo.vocabulary.domain.VocabularyStudyModels.QuestionView.from(legacy,
            new com.lyreo.vocabulary.domain.VocabularyStudyModels.QuestionState(List.of(), true, false));
        assertThat(view.prompt()).isEqualTo("**");
        assertThat(view.secondaryPrompt()).isEqualTo("**** and ****");
        assertThat(view.clozeSentence()).isEqualTo("** and **");
        assertThat(view.exampleVi()).isEqualTo("Hãy **");
        assertThat(view.ipaUk()).isNull(); assertThat(view.audioId()).isNull();
        assertThat(view.ukAudioId()).isNull(); assertThat(view.usAudioId()).isNull();
        assertThat(view.unitId()).isEqualTo(source.unitId());
        assertThat(mapper.writeValueAsString(view)).doesNotContain("\"baseTerm\"", "\"correctAnswer\"", "leaked-ipa");
    }

    private static StudyEntrySource entry(
        int pos,
        String term,
        String meaningVi,
        String defEn,
        String example,
        UUID usAudioId
    ) {
        return new StudyEntrySource(
            UUID.randomUUID(),
            UUID.randomUUID(),
            pos,
            term,
            "/" + term + "/",
            "/" + term + "/",
            List.of(new StudySense("v.", defEn, meaningVi)),
            List.of(example, "Another sentence."),
            List.of("Ví dụ tiếng Việt", "Câu khác"),
            List.of(new StudyContextNote("v.", meaningVi)),
            null,
            null,
            usAudioId,
            null,
            null,
            1L
        );
    }
}
