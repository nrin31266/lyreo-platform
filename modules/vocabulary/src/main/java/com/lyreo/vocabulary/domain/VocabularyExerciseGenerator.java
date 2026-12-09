package com.lyreo.vocabulary.domain;

import com.lyreo.vocabulary.domain.VocabularyStudyModels.*;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Generates deterministic vocabulary practice questions across all supported modes
 * (6 standard practice modes, GUESS_WORD, and MIXED multi-mode) and computes per-mode availability.
 */
public final class VocabularyExerciseGenerator {

    private static final List<String> OPTION_KEYS = List.of("A", "B", "C", "D");
    private static final Map<String, List<String>> IRREGULAR_INFLECTIONS = buildIrregularMap();
    private final VocabularyAnswerGrader grader = new VocabularyAnswerGrader();

    /** Computes eligible question counts for each practice mode in a unit or pack. */
    public Map<PracticeMode, Integer> modeAvailability(List<StudyEntrySource> entries) {
        Map<PracticeMode, Integer> counts = new EnumMap<>(PracticeMode.class);
        for (var mode : PracticeMode.values()) counts.put(mode, 0);
        if (entries == null || entries.isEmpty()) return counts;
        // Availability only needs one valid distractor. Never shuffle/copy the pool or
        // construct question payloads, option lists and IDs merely to count them.
        var pool = entries.stream().map(entry -> new EligibilitySource(entry,
            entry.term() == null ? "" : grader.normalize(entry.term().strip()),
            primaryMeaning(entry), allNormalizedMeanings(entry))).toList();
        for (var source : pool) {
            var entry = source.entry();
            if (entry.term() == null || entry.term().isBlank()) continue;
            String term = entry.term().strip().replaceAll("\\s+", " ");
            var eligible = EnumSet.noneOf(PracticeMode.class);
            boolean hasTermDistractor = false;
            if (source.meaning() != null || findExampleCloze(entry, term, false) != null) {
                for (var other : pool) {
                    if (other.entry().id().equals(entry.id())
                        || !Collections.disjoint(source.meanings(), other.meanings())) continue;
                    if (source.meaning() != null && other.meaning() != null && !grader.normalize(other.meaning()).isEmpty())
                        eligible.add(PracticeMode.CHOOSE_MEANING);
                    if (other.entry().term() != null && !other.entry().term().isBlank()
                        && !other.term().isEmpty() && !other.term().equals(source.term())) {
                        hasTermDistractor = true;
                        if (source.meaning() != null) {
                            eligible.add(PracticeMode.CHOOSE_WORD);
                        }
                    }
                    if ((!eligible.contains(PracticeMode.CHOOSE_MEANING) && source.meaning() != null)
                        || !hasTermDistractor) {
                        continue;
                    }
                    break;
                }
            }
            if (canScramble(term)) eligible.add(PracticeMode.LETTER_SCRAMBLE);
            if (letterIndicesOf(term).size() >= 2) {
                eligible.add(PracticeMode.MISSING_LETTERS);
                if (source.meaning() != null) eligible.add(PracticeMode.GUESS_WORD);
            }
            if (primaryAudio(entry) != null) eligible.add(PracticeMode.LISTEN_WRITE);
            if (hasTermDistractor && findExampleCloze(entry, term, false) != null) eligible.add(PracticeMode.CONTEXT_CLOZE);
            if (PracticeMode.STANDARD_PRACTICE_MODES.stream().anyMatch(eligible::contains)) eligible.add(PracticeMode.MIXED);
            for (var mode : eligible) counts.compute(mode, (key, count) -> count + 1);
        }
        return counts;
    }

    private record EligibilitySource(StudyEntrySource entry, String term, String meaning, Set<String> meanings) {}

    private static boolean canScramble(String term) {
        Character first = null;
        for (int i = 0; i < term.length(); i++) {
            char ch = Character.toLowerCase(term.charAt(i));
            if (Character.isWhitespace(ch)) continue;
            if (first == null) first = ch;
            else if (first != ch) return true;
        }
        return false;
    }

    /** Generates up to {@code limit} eligible questions for the requested mode. */
    public List<SnapshotQuestion> generateQuestions(
        List<StudyEntrySource> entries,
        PracticeMode mode,
        int limit,
        long seed
    ) {
        return generateQuestions(entries, entries, mode, limit, seed);
    }

    /** Generates up to {@code limit} eligible questions targeting {@code targetEntries} with {@code distractorPool}. */
    public List<SnapshotQuestion> generateQuestions(
        List<StudyEntrySource> targetEntries,
        List<StudyEntrySource> distractorPool,
        PracticeMode mode,
        int limit,
        long seed
    ) {
        if (targetEntries == null || targetEntries.isEmpty() || limit <= 0 || mode == null) {
            return List.of();
        }
        List<StudyEntrySource> pool = (distractorPool == null || distractorPool.isEmpty())
            ? targetEntries
            : distractorPool;
        if (mode == PracticeMode.MIXED) {
            return generateMixedQuestions(targetEntries, pool, PracticeMode.STANDARD_PRACTICE_MODES, limit, seed);
        }
        List<SnapshotQuestion> generated = new ArrayList<>();
        for (StudyEntrySource entry : targetEntries) {
            if (generated.size() >= limit) {
                break;
            }
            buildQuestion(entry, pool, mode, seed).ifPresent(generated::add);
        }
        return List.copyOf(generated);
    }

    /**
     * Generates up to {@code limit} questions distributed across {@code requestedModes},
     * shuffling entries deterministically with {@code seed} and ensuring each entry appears at most once.
     */
    public List<SnapshotQuestion> generateMixedQuestions(
        List<StudyEntrySource> entries,
        List<PracticeMode> requestedModes,
        int limit,
        long seed
    ) {
        return generateMixedQuestions(entries, entries, requestedModes, limit, seed);
    }

    /**
     * Generates up to {@code limit} questions targeting {@code targetEntries} distributed across
     * {@code requestedModes} while drawing distractors from {@code distractorPool}.
     */
    public List<SnapshotQuestion> generateMixedQuestions(
        List<StudyEntrySource> targetEntries,
        List<StudyEntrySource> distractorPool,
        List<PracticeMode> requestedModes,
        int limit,
        long seed
    ) {
        if (targetEntries == null || targetEntries.isEmpty() || requestedModes == null || requestedModes.isEmpty() || limit <= 0) {
            return List.of();
        }
        List<StudyEntrySource> pool = (distractorPool == null || distractorPool.isEmpty())
            ? targetEntries
            : distractorPool;
        List<PracticeMode> concreteModes = requestedModes.stream()
            .filter(Objects::nonNull)
            .filter(m -> m != PracticeMode.MIXED)
            .distinct()
            .toList();
        if (concreteModes.isEmpty()) {
            return List.of();
        }

        List<StudyEntrySource> shuffled = new ArrayList<>(targetEntries);
        Collections.shuffle(shuffled, new Random(seed));

        List<SnapshotQuestion> generated = new ArrayList<>();
        int modeCursor = 0;
        for (StudyEntrySource entry : shuffled) {
            if (generated.size() >= limit) {
                break;
            }
            for (int offset = 0; offset < concreteModes.size(); offset++) {
                PracticeMode candidate = concreteModes.get((modeCursor + offset) % concreteModes.size());
                Optional<SnapshotQuestion> q = buildQuestion(entry, pool, candidate, seed);
                if (q.isPresent()) {
                    generated.add(q.get());
                    modeCursor = (modeCursor + offset + 1) % concreteModes.size();
                    break;
                }
            }
        }
        return List.copyOf(generated);
    }

    /** Computes masked term with previously revealed character positions shown. */
    public static String maskWithRevealed(String term, List<Integer> revealedPositions) {
        if (term == null) {
            return null;
        }
        String normalized = term.strip().replaceAll("\\s+", " ");
        Set<Integer> revealed = revealedPositions == null ? Set.of() : new HashSet<>(revealedPositions);
        StringBuilder sb = new StringBuilder(normalized.length());
        for (int i = 0; i < normalized.length(); i++) {
            char ch = normalized.charAt(i);
            if (Character.isLetterOrDigit(ch)) {
                sb.append(revealed.contains(i) ? ch : '*');
            } else {
                sb.append(ch);
            }
        }
        return sb.toString();
    }

    /** Finds the next unrevealed letter-or-digit position (left to right) for a hint. */
    public static OptionalInt nextRevealPosition(String term, List<Integer> alreadyRevealed) {
        if (term == null) {
            return OptionalInt.empty();
        }
        String normalized = term.strip().replaceAll("\\s+", " ");
        Set<Integer> revealed = alreadyRevealed == null ? Set.of() : new HashSet<>(alreadyRevealed);
        for (int i = 0; i < normalized.length(); i++) {
            if (Character.isLetterOrDigit(normalized.charAt(i)) && !revealed.contains(i)) {
                return OptionalInt.of(i);
            }
        }
        return OptionalInt.empty();
    }

    private Optional<SnapshotQuestion> buildQuestion(
        StudyEntrySource entry,
        List<StudyEntrySource> pool,
        PracticeMode mode,
        long seed
    ) {
        return switch (mode) {
            case CHOOSE_MEANING -> buildChooseMeaning(entry, pool, seed);
            case CHOOSE_WORD -> buildChooseWord(entry, pool, seed);
            case LETTER_SCRAMBLE -> buildLetterScramble(entry, seed);
            case MISSING_LETTERS -> buildMissingLetters(entry, seed);
            case LISTEN_WRITE -> buildListenWrite(entry);
            case CONTEXT_CLOZE -> buildContextCloze(entry, pool, seed);
            case GUESS_WORD -> buildGuessWord(entry);
            case MIXED -> Optional.empty();
        };
    }

    private Optional<SnapshotQuestion> buildChooseMeaning(
        StudyEntrySource target,
        List<StudyEntrySource> pool,
        long seed
    ) {
        if (target.term() == null || target.term().isBlank()) {
            return Optional.empty();
        }
        String correctMeaning = primaryMeaning(target);
        if (correctMeaning == null) {
            return Optional.empty();
        }
        Set<String> targetMeanings = allNormalizedMeanings(target);
        Set<String> usedMeanings = new HashSet<>(targetMeanings);

        List<StudyEntrySource> shuffledCandidates = new ArrayList<>(pool);
        Collections.shuffle(shuffledCandidates, new Random(seedFor(seed, target.id())));

        List<String> optionTexts = new ArrayList<>();
        optionTexts.add(correctMeaning);
        for (StudyEntrySource candidate : shuffledCandidates) {
            if (optionTexts.size() >= 4) {
                break;
            }
            if (candidate.id().equals(target.id())) {
                continue;
            }
            String candidateMeaning = primaryMeaning(candidate);
            if (candidateMeaning == null) {
                continue;
            }
            String norm = grader.normalize(candidateMeaning);
            if (norm.isEmpty() || usedMeanings.contains(norm)) {
                continue;
            }
            if (sharesAnyMeaning(candidate, targetMeanings)) {
                continue;
            }
            usedMeanings.add(norm);
            optionTexts.add(candidateMeaning);
        }

        if (optionTexts.size() < 2) {
            return Optional.empty();
        }

        Random optRng = new Random(seedFor(seed ^ 0x9E3779B97F4A7C15L, target.id()));
        List<Integer> order = new ArrayList<>();
        for (int i = 0; i < optionTexts.size(); i++) {
            order.add(i);
        }
        Collections.shuffle(order, optRng);

        List<QuestionOption> options = new ArrayList<>();
        String correctKey = null;
        for (int i = 0; i < order.size(); i++) {
            int sourceIndex = order.get(i);
            String key = OPTION_KEYS.get(i);
            options.add(new QuestionOption(key, optionTexts.get(sourceIndex)));
            if (sourceIndex == 0) {
                correctKey = key;
            }
        }

        return Optional.of(new SnapshotQuestion(
            questionId(seed, target.id(), PracticeMode.CHOOSE_MEANING),
            target.id(),
            PracticeMode.CHOOSE_MEANING,
            target.term().strip(),
            secondaryDefinition(target, correctMeaning),
            primaryPos(target),
            target.ipaUk(),
            target.ipaUs(),
            primaryAudio(target),
            target.ukAudioId(),
            target.usAudioId(),
            target.imageId(),
            List.copyOf(options),
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            correctKey,
            target.term().strip(),
            target.unitId(),
            null,
            reveal(target)
        ));
    }

    private Optional<SnapshotQuestion> buildChooseWord(
        StudyEntrySource target,
        List<StudyEntrySource> pool,
        long seed
    ) {
        if (target.term() == null || target.term().isBlank()) {
            return Optional.empty();
        }
        String correctMeaning = primaryMeaning(target);
        if (correctMeaning == null) {
            return Optional.empty();
        }
        String targetTerm = target.term().strip();
        String targetTermNorm = grader.normalize(targetTerm);
        Set<String> targetMeanings = allNormalizedMeanings(target);

        Set<String> usedTerms = new HashSet<>();
        usedTerms.add(targetTermNorm);

        List<StudyEntrySource> shuffledCandidates = new ArrayList<>(pool);
        Collections.shuffle(shuffledCandidates, new Random(seedFor(seed, target.id())));

        List<String> optionTerms = new ArrayList<>();
        optionTerms.add(targetTerm);
        for (StudyEntrySource candidate : shuffledCandidates) {
            if (optionTerms.size() >= 4) {
                break;
            }
            if (candidate.id().equals(target.id()) || candidate.term() == null || candidate.term().isBlank()) {
                continue;
            }
            String candidateTerm = candidate.term().strip();
            String candidateTermNorm = grader.normalize(candidateTerm);
            if (candidateTermNorm.isEmpty() || usedTerms.contains(candidateTermNorm)) {
                continue;
            }
            if (sharesAnyMeaning(candidate, targetMeanings)) {
                continue;
            }
            usedTerms.add(candidateTermNorm);
            optionTerms.add(candidateTerm);
        }

        if (optionTerms.size() < 2) {
            return Optional.empty();
        }

        Random optRng = new Random(seedFor(seed ^ 0x517CC1B727220A95L, target.id()));
        List<Integer> order = new ArrayList<>();
        for (int i = 0; i < optionTerms.size(); i++) {
            order.add(i);
        }
        Collections.shuffle(order, optRng);

        List<QuestionOption> options = new ArrayList<>();
        String correctKey = null;
        for (int i = 0; i < order.size(); i++) {
            int sourceIndex = order.get(i);
            String key = OPTION_KEYS.get(i);
            options.add(new QuestionOption(key, optionTerms.get(sourceIndex)));
            if (sourceIndex == 0) {
                correctKey = key;
            }
        }

        return Optional.of(new SnapshotQuestion(
            questionId(seed, target.id(), PracticeMode.CHOOSE_WORD),
            target.id(),
            PracticeMode.CHOOSE_WORD,
            correctMeaning,
            redactGuessText(secondaryDefinition(target, correctMeaning), targetTerm),
            primaryPos(target),
            null,
            null,
            null,
            null,
            null,
            target.imageId(),
            List.copyOf(options),
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            correctKey,
            targetTerm,
            target.unitId(),
            null,
            reveal(target)
        ));
    }

    private Optional<SnapshotQuestion> buildLetterScramble(StudyEntrySource target, long seed) {
        if (target.term() == null || target.term().isBlank()) {
            return Optional.empty();
        }
        String term = target.term().strip().replaceAll("\\s+", " ");
        List<String> letters = new ArrayList<>();
        for (int i = 0; i < term.length(); i++) {
            char ch = term.charAt(i);
            if (!Character.isWhitespace(ch)) {
                letters.add(String.valueOf(Character.toLowerCase(ch)));
            }
        }
        if (letters.size() < 2 || new HashSet<>(letters).size() < 2) {
            return Optional.empty();
        }

        List<Integer> wordLengths = Arrays.stream(term.split(" "))
            .map(String::length)
            .toList();

        List<String> original = List.copyOf(letters);
        List<String> scrambled = new ArrayList<>(letters);
        Random rng = new Random(seedFor(seed, target.id()));
        Collections.shuffle(scrambled, rng);
        if (scrambled.equals(original)) {
            Collections.rotate(scrambled, 1);
            if (scrambled.equals(original)) {
                for (int i = 1; i < scrambled.size(); i++) {
                    if (!scrambled.get(i).equals(scrambled.get(0))) {
                        Collections.swap(scrambled, 0, i);
                        break;
                    }
                }
            }
        }

        String meaning = primaryMeaning(target);
        return Optional.of(new SnapshotQuestion(
            questionId(seed, target.id(), PracticeMode.LETTER_SCRAMBLE),
            target.id(),
            PracticeMode.LETTER_SCRAMBLE,
            meaning != null ? meaning : secondaryDefinition(target, null),
            secondaryDefinition(target, meaning),
            primaryPos(target),
            target.ipaUk(),
            target.ipaUs(),
            primaryAudio(target),
            target.ukAudioId(),
            target.usAudioId(),
            target.imageId(),
            null,
            List.copyOf(scrambled),
            wordLengths,
            null,
            null,
            null,
            null,
            null,
            null,
            term,
            term,
            target.unitId(),
            null,
            reveal(target)
        ));
    }

    private Optional<SnapshotQuestion> buildMissingLetters(StudyEntrySource target, long seed) {
        if (target.term() == null || target.term().isBlank()) {
            return Optional.empty();
        }
        String term = target.term().strip().replaceAll("\\s+", " ");
        List<Integer> letterIndices = letterIndicesOf(term);
        if (letterIndices.size() < 2) {
            return Optional.empty();
        }

        int blankCount = Math.max(1, (int) Math.round(letterIndices.size() * 0.35));
        blankCount = Math.min(blankCount, letterIndices.size() - 1);

        List<Integer> shuffled = new ArrayList<>(letterIndices);
        Collections.shuffle(shuffled, new Random(seedFor(seed, target.id())));
        List<Integer> blankPositions = shuffled.subList(0, blankCount).stream().sorted().toList();

        Set<Integer> blankSet = new HashSet<>(blankPositions);
        StringBuilder masked = new StringBuilder(term.length());
        for (int i = 0; i < term.length(); i++) {
            masked.append(blankSet.contains(i) ? '_' : term.charAt(i));
        }

        String meaning = primaryMeaning(target);
        return Optional.of(new SnapshotQuestion(
            questionId(seed, target.id(), PracticeMode.MISSING_LETTERS),
            target.id(),
            PracticeMode.MISSING_LETTERS,
            meaning != null ? meaning : secondaryDefinition(target, null),
            secondaryDefinition(target, meaning),
            primaryPos(target),
            target.ipaUk(),
            target.ipaUs(),
            primaryAudio(target),
            target.ukAudioId(),
            target.usAudioId(),
            target.imageId(),
            null,
            null,
            null,
            masked.toString(),
            blankPositions,
            null,
            null,
            null,
            null,
            term,
            term,
            target.unitId(),
            null,
            reveal(target)
        ));
    }

    private Optional<SnapshotQuestion> buildListenWrite(StudyEntrySource target) {
        if (target.term() == null || target.term().isBlank()) {
            return Optional.empty();
        }
        UUID audioId = primaryAudio(target);
        if (audioId == null) {
            return Optional.empty();
        }
        String term = target.term().strip();
        return Optional.of(new SnapshotQuestion(
            questionId(1L, target.id(), PracticeMode.LISTEN_WRITE),
            target.id(),
            PracticeMode.LISTEN_WRITE,
            "Listen and type the word you hear",
            primaryMeaning(target),
            primaryPos(target),
            null,
            null,
            audioId,
            target.ukAudioId(),
            target.usAudioId(),
            target.imageId(),
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            term,
            term,
            target.unitId(),
            null,
            reveal(target)
        ));
    }

    private Optional<SnapshotQuestion> buildContextCloze(
        StudyEntrySource target,
        List<StudyEntrySource> pool,
        long seed
    ) {
        if (target.term() == null || target.term().isBlank() || target.examples() == null || target.examples().isEmpty()) {
            return Optional.empty();
        }
        String baseTerm = target.term().strip().replaceAll("\\s+", " ");
        ClozeMatch match = findExampleCloze(target, baseTerm, false);
        if (match == null) {
            return Optional.empty();
        }

        Set<String> targetMeanings = allNormalizedMeanings(target);
        Set<String> usedTerms = new HashSet<>();
        usedTerms.add(grader.normalize(baseTerm));
        usedTerms.add(grader.normalize(match.matched()));

        List<StudyEntrySource> shuffledCandidates = new ArrayList<>(pool);
        Collections.shuffle(shuffledCandidates, new Random(seedFor(seed, target.id())));

        List<String> optionTerms = new ArrayList<>();
        optionTerms.add(match.matched());
        for (StudyEntrySource candidate : shuffledCandidates) {
            if (optionTerms.size() >= 4) {
                break;
            }
            if (candidate.id().equals(target.id()) || candidate.term() == null || candidate.term().isBlank()) {
                continue;
            }
            String candidateTerm = candidate.term().strip().replaceAll("\\s+", " ");
            String candidateNorm = grader.normalize(candidateTerm);
            if (candidateNorm.isEmpty() || usedTerms.contains(candidateNorm)) {
                continue;
            }
            if (sharesAnyMeaning(candidate, targetMeanings)) {
                continue;
            }
            usedTerms.add(candidateNorm);
            optionTerms.add(candidateTerm);
        }

        if (optionTerms.size() < 2) {
            return Optional.empty();
        }

        Random optRng = new Random(seedFor(seed ^ 0xA24BAED4963EE407L, target.id()));
        List<Integer> order = new ArrayList<>();
        for (int i = 0; i < optionTerms.size(); i++) {
            order.add(i);
        }
        Collections.shuffle(order, optRng);

        List<QuestionOption> options = new ArrayList<>();
        String correctKey = null;
        for (int i = 0; i < order.size(); i++) {
            int sourceIndex = order.get(i);
            String key = OPTION_KEYS.get(i);
            options.add(new QuestionOption(key, optionTerms.get(sourceIndex)));
            if (sourceIndex == 0) {
                correctKey = key;
            }
        }

        return Optional.of(new SnapshotQuestion(
            questionId(seed, target.id(), PracticeMode.CONTEXT_CLOZE),
            target.id(),
            PracticeMode.CONTEXT_CLOZE,
            match.cloze(),
            primaryMeaning(target),
            primaryPos(target),
            null,
            null,
            null,
            null,
            null,
            target.imageId(),
            List.copyOf(options),
            null,
            null,
            null,
            null,
            match.cloze(),
            match.start(),
            match.end(),
            match.exampleVi(),
            correctKey,
            baseTerm,
            target.unitId(),
            null,
            reveal(target)
        ));
    }

    private Optional<SnapshotQuestion> buildGuessWord(StudyEntrySource target) {
        if (target.term() == null || target.term().isBlank()) {
            return Optional.empty();
        }
        String meaning = primaryMeaning(target);
        if (meaning == null) {
            return Optional.empty();
        }
        String term = target.term().strip().replaceAll("\\s+", " ");
        List<Integer> letterIndices = letterIndicesOf(term);
        if (letterIndices.size() < 2) {
            return Optional.empty();
        }

        List<Integer> wordLengths = Arrays.stream(term.split(" "))
            .map(String::length)
            .toList();
        ClozeMatch exampleMatch = findExampleCloze(target, term, true);
        int maxHints = letterIndices.size() - 1;

        return Optional.of(new SnapshotQuestion(
            questionId(1L, target.id(), PracticeMode.GUESS_WORD),
            target.id(),
            PracticeMode.GUESS_WORD,
            redactGuessText(meaning, term),
            redactGuessText(secondaryDefinition(target, meaning), term),
            redactGuessText(primaryPos(target), term),
            null,
            null,
            null,
            null,
            null,
            target.imageId(),
            null,
            null,
            wordLengths,
            maskWithRevealed(term, List.of()),
            null,
            exampleMatch != null ? redactGuessText(exampleMatch.cloze(), term) : null,
            exampleMatch != null ? exampleMatch.start() : null,
            exampleMatch != null ? exampleMatch.end() : null,
            exampleMatch != null ? redactGuessText(exampleMatch.exampleVi(), term) : null,
            term,
            term,
            target.unitId(),
            maxHints,
            reveal(target)
        ));
    }

    /** Safe learner projection, also used when reading snapshots created before this guard. */
    public static String redactGuessText(String text, String term) {
        if (text == null || term == null || term.isBlank()) return text;
        String normalized = Normalizer.normalize(text, Normalizer.Form.NFKC);
        String base = comparablePunctuation(Normalizer.normalize(term, Normalizer.Form.NFKC)).strip().replaceAll("\\s+", " ");
        Pattern pattern = buildInflectionPattern(base);
        // These punctuation folds are one UTF-16 code unit each: search offsets still address
        // the original NFKC text, whose punctuation is retained in the learner projection.
        Matcher matcher = pattern.matcher(comparablePunctuation(normalized));
        StringBuilder result = new StringBuilder();
        int offset = 0;
        while (matcher.find()) {
            result.append(normalized, offset, matcher.start());
            result.append(maskWithRevealed(normalized.substring(matcher.start(), matcher.end()), List.of()));
            offset = matcher.end();
        }
        return result.append(normalized, offset, normalized.length()).toString();
    }

    private static String comparablePunctuation(String text) {
        return text.replace('\u2018', '\'').replace('\u2019', '\'')
            .replace('\u2010', '-').replace('\u2011', '-').replace('\u2012', '-')
            .replace('\u2013', '-').replace('\u2212', '-');
    }

    private record ClozeMatch(String cloze, int start, int end, String matched, String exampleVi) {}

    private ClozeMatch findExampleCloze(StudyEntrySource target, String baseTerm, boolean asteriskMask) {
        if (target.examples() == null || target.examples().isEmpty()) {
            return null;
        }
        Pattern pattern = buildInflectionPattern(baseTerm);
        if (pattern == null) {
            return null;
        }
        for (int idx = 0; idx < target.examples().size(); idx++) {
            String sentence = target.examples().get(idx);
            if (sentence == null || sentence.isBlank()) {
                continue;
            }
            Matcher matcher = pattern.matcher(sentence);
            if (matcher.find()) {
                int start = matcher.start();
                int end = matcher.end();
                String matched = sentence.substring(start, end);
                String mask = asteriskMask ? "*".repeat(matched.length()) : "_____";
                String cloze = sentence.substring(0, start) + mask + sentence.substring(end);
                String exampleVi = (target.examplesVi() != null && idx < target.examplesVi().size())
                    ? target.examplesVi().get(idx)
                    : null;
                if (exampleVi != null && exampleVi.isBlank()) {
                    exampleVi = null;
                }
                return new ClozeMatch(cloze, start, end, matched, exampleVi);
            }
        }
        return null;
    }

    private static List<Integer> letterIndicesOf(String term) {
        List<Integer> letterIndices = new ArrayList<>();
        for (int i = 0; i < term.length(); i++) {
            if (Character.isLetterOrDigit(term.charAt(i))) {
                letterIndices.add(i);
            }
        }
        return letterIndices;
    }

    private static Pattern buildInflectionPattern(String baseTerm) {
        String lower = baseTerm.toLowerCase(Locale.ROOT);
        LinkedHashSet<String> candidates = new LinkedHashSet<>();
        candidates.add(lower);

        String[] parts = lower.split(" ");
        if (parts.length == 1) {
            candidates.addAll(singleWordInflections(parts[0]));
        } else {
            String rest = String.join("\\s+", Arrays.stream(parts, 1, parts.length).map(Pattern::quote).toList());
            List<String> regexCandidates = new ArrayList<>();
            for (String firstInflected : singleWordInflections(parts[0])) {
                regexCandidates.add(Pattern.quote(firstInflected) + "\\s+" + rest);
            }
            regexCandidates.add(Pattern.quote(lower));
            regexCandidates.sort((a, b) -> Integer.compare(b.length(), a.length()));
            return Pattern.compile(
                "(?<!\\p{Alnum})(?:" + String.join("|", regexCandidates) + ")(?!\\p{Alnum})",
                Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE
            );
        }

        List<String> sorted = new ArrayList<>(candidates);
        sorted.sort((a, b) -> Integer.compare(b.length(), a.length()));
        List<String> quoted = sorted.stream().map(Pattern::quote).toList();
        return Pattern.compile(
            "(?<!\\p{Alnum})(?:" + String.join("|", quoted) + ")(?!\\p{Alnum})",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE
        );
    }

    private static List<String> singleWordInflections(String word) {
        LinkedHashSet<String> forms = new LinkedHashSet<>();
        forms.add(word);
        if (IRREGULAR_INFLECTIONS.containsKey(word)) {
            forms.addAll(IRREGULAR_INFLECTIONS.get(word));
        }
        if (word.length() < 2) {
            return List.copyOf(forms);
        }
        forms.add(word + "s");
        forms.add(word + "es");
        forms.add(word + "ed");
        forms.add(word + "d");
        forms.add(word + "ing");
        forms.add(word + "er");
        forms.add(word + "est");

        char last = word.charAt(word.length() - 1);
        char prev = word.charAt(word.length() - 2);
        if (last == 'y' && !isVowel(prev)) {
            String stem = word.substring(0, word.length() - 1);
            forms.add(stem + "ies");
            forms.add(stem + "ied");
            forms.add(stem + "ier");
            forms.add(stem + "iest");
        }
        if (last == 'e') {
            String stem = word.substring(0, word.length() - 1);
            forms.add(stem + "ing");
            forms.add(word + "r");
            forms.add(word + "st");
            if (word.endsWith("ie")) {
                forms.add(word.substring(0, word.length() - 2) + "ying");
            }
        }
        if (word.length() >= 3 && !isVowel(last) && last != 'w' && last != 'x' && last != 'y'
            && isVowel(prev) && !isVowel(word.charAt(word.length() - 3))) {
            String doubled = word + last;
            forms.add(doubled + "ed");
            forms.add(doubled + "ing");
            forms.add(doubled + "er");
            forms.add(doubled + "est");
        }
        return List.copyOf(forms);
    }

    private static boolean isVowel(char c) {
        return c == 'a' || c == 'e' || c == 'i' || c == 'o' || c == 'u';
    }

    private Reveal reveal(StudyEntrySource entry) {
        String meaning = primaryMeaning(entry);
        return new Reveal(entry.ipaUk(), entry.ipaUs(), audioUrl(entry, entry.ukAudioId()),
            audioUrl(entry, entry.usAudioId()), meaning, secondaryDefinition(entry, meaning),
            entry.examples() == null || entry.examples().isEmpty() ? null : entry.examples().getFirst(),
            entry.examplesVi() == null || entry.examplesVi().isEmpty() ? null : entry.examplesVi().getFirst());
    }

    private String audioUrl(StudyEntrySource entry, UUID assetId) {
        return assetId == null ? null : "/api/v1/vocabulary/entries/" + entry.id() + "/media/" + assetId;
    }

    private String primaryMeaning(StudyEntrySource entry) {
        if (entry.contextNotes() != null) {
            for (StudyContextNote note : entry.contextNotes()) {
                if (note != null && note.meaningVi() != null && !note.meaningVi().isBlank()) {
                    return note.meaningVi().strip();
                }
            }
        }
        if (entry.senses() != null) {
            for (StudySense sense : entry.senses()) {
                if (sense != null && sense.meaningVi() != null && !sense.meaningVi().isBlank()) {
                    return sense.meaningVi().strip();
                }
            }
            for (StudySense sense : entry.senses()) {
                if (sense != null && sense.definitionEn() != null && !sense.definitionEn().isBlank()) {
                    return sense.definitionEn().strip();
                }
            }
        }
        return null;
    }

    private String secondaryDefinition(StudyEntrySource entry, String primary) {
        if (entry.senses() != null && !entry.senses().isEmpty()) {
            String def = entry.senses().getFirst().definitionEn();
            if (def != null && !def.isBlank() && !grader.normalize(def).equals(grader.normalize(primary))) {
                return def.strip();
            }
        }
        return null;
    }

    private String primaryPos(StudyEntrySource entry) {
        if (entry.contextNotes() != null && !entry.contextNotes().isEmpty()
            && entry.contextNotes().getFirst().pos() != null && !entry.contextNotes().getFirst().pos().isBlank()) {
            return entry.contextNotes().getFirst().pos().strip();
        }
        if (entry.senses() != null && !entry.senses().isEmpty() && entry.senses().getFirst().pos() != null) {
            return entry.senses().getFirst().pos().strip();
        }
        return null;
    }

    private UUID primaryAudio(StudyEntrySource entry) {
        return entry.usAudioId() != null ? entry.usAudioId() : entry.ukAudioId();
    }

    private Set<String> allNormalizedMeanings(StudyEntrySource entry) {
        Set<String> meanings = new HashSet<>();
        if (entry.contextNotes() != null) {
            for (StudyContextNote note : entry.contextNotes()) {
                if (note != null && note.meaningVi() != null && !note.meaningVi().isBlank()) {
                    meanings.add(grader.normalize(note.meaningVi()));
                }
            }
        }
        if (entry.senses() != null) {
            for (StudySense sense : entry.senses()) {
                if (sense == null) {
                    continue;
                }
                if (sense.meaningVi() != null && !sense.meaningVi().isBlank()) {
                    meanings.add(grader.normalize(sense.meaningVi()));
                }
                if (sense.definitionEn() != null && !sense.definitionEn().isBlank()) {
                    meanings.add(grader.normalize(sense.definitionEn()));
                }
            }
        }
        return meanings;
    }

    private boolean sharesAnyMeaning(StudyEntrySource candidate, Set<String> targetMeanings) {
        for (String m : allNormalizedMeanings(candidate)) {
            if (targetMeanings.contains(m)) {
                return true;
            }
        }
        return false;
    }

    private static long seedFor(long seed, UUID entryId) {
        return seed ^ entryId.getMostSignificantBits() ^ entryId.getLeastSignificantBits();
    }

    private static UUID questionId(long seed, UUID entryId, PracticeMode mode) {
        String raw = seed + ":" + entryId + ":" + mode.name();
        return UUID.nameUUIDFromBytes(raw.getBytes(StandardCharsets.UTF_8));
    }

    private static Map<String, List<String>> buildIrregularMap() {
        Map<String, List<String>> m = new HashMap<>();
        m.put("be", List.of("am", "is", "are", "was", "were", "been", "being"));
        m.put("have", List.of("has", "had", "having"));
        m.put("do", List.of("does", "did", "done", "doing"));
        m.put("go", List.of("goes", "went", "gone", "going"));
        m.put("make", List.of("makes", "made", "making"));
        m.put("take", List.of("takes", "took", "taken", "taking"));
        m.put("see", List.of("sees", "saw", "seen", "seeing"));
        m.put("come", List.of("comes", "came", "coming"));
        m.put("run", List.of("runs", "ran", "running"));
        m.put("write", List.of("writes", "wrote", "written", "writing"));
        m.put("speak", List.of("speaks", "spoke", "spoken", "speaking"));
        m.put("find", List.of("finds", "found", "finding"));
        m.put("give", List.of("gives", "gave", "given", "giving"));
        m.put("think", List.of("thinks", "thought", "thinking"));
        m.put("know", List.of("knows", "knew", "known", "knowing"));
        m.put("buy", List.of("buys", "bought", "buying"));
        m.put("bring", List.of("brings", "brought", "bringing"));
        m.put("teach", List.of("teaches", "taught", "teaching"));
        m.put("catch", List.of("catches", "caught", "catching"));
        m.put("feel", List.of("feels", "felt", "feeling"));
        m.put("keep", List.of("keeps", "kept", "keeping"));
        m.put("leave", List.of("leaves", "left", "leaving"));
        m.put("meet", List.of("meets", "met", "meeting"));
        m.put("send", List.of("sends", "sent", "sending"));
        m.put("spend", List.of("spends", "spent", "spending"));
        m.put("build", List.of("builds", "built", "building"));
        m.put("lose", List.of("loses", "lost", "losing"));
        m.put("win", List.of("wins", "won", "winning"));
        m.put("begin", List.of("begins", "began", "begun", "beginning"));
        m.put("break", List.of("breaks", "broke", "broken", "breaking"));
        m.put("choose", List.of("chooses", "chose", "chosen", "choosing"));
        m.put("drive", List.of("drives", "drove", "driven", "driving"));
        m.put("eat", List.of("eats", "ate", "eaten", "eating"));
        m.put("fall", List.of("falls", "fell", "fallen", "falling"));
        m.put("fly", List.of("flies", "flew", "flown", "flying"));
        m.put("forget", List.of("forgets", "forgot", "forgotten", "forgetting"));
        m.put("get", List.of("gets", "got", "gotten", "getting"));
        m.put("grow", List.of("grows", "grew", "grown", "growing"));
        m.put("hear", List.of("hears", "heard", "hearing"));
        m.put("hold", List.of("holds", "held", "holding"));
        m.put("lead", List.of("leads", "led", "leading"));
        m.put("pay", List.of("pays", "paid", "paying"));
        m.put("read", List.of("reads", "reading"));
        m.put("ride", List.of("rides", "rode", "ridden", "riding"));
        m.put("rise", List.of("rises", "rose", "risen", "rising"));
        m.put("say", List.of("says", "said", "saying"));
        m.put("sell", List.of("sells", "sold", "selling"));
        m.put("show", List.of("shows", "showed", "shown", "showing"));
        m.put("sing", List.of("sings", "sang", "sung", "singing"));
        m.put("sit", List.of("sits", "sat", "sitting"));
        m.put("sleep", List.of("sleeps", "slept", "sleeping"));
        m.put("stand", List.of("stands", "stood", "standing"));
        m.put("swim", List.of("swims", "swam", "swum", "swimming"));
        m.put("tell", List.of("tells", "told", "telling"));
        m.put("understand", List.of("understands", "understood", "understanding"));
        m.put("wear", List.of("wears", "wore", "worn", "wearing"));
        m.put("child", List.of("children"));
        m.put("man", List.of("men"));
        m.put("woman", List.of("women"));
        m.put("person", List.of("people", "persons"));
        m.put("foot", List.of("feet"));
        m.put("tooth", List.of("teeth"));
        m.put("mouse", List.of("mice"));
        m.put("good", List.of("better", "best"));
        m.put("bad", List.of("worse", "worst"));
        return Map.copyOf(m);
    }
}
