package com.lyreo.lesson.domain.practice;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * DailyDictation-style progressive prefix matcher for dictation sentences.
 *
 * <p>Case- and punctuation-insensitive word prefix comparison that returns at most the
 * next unmatched word as a hint plus asterisk masking for remaining words, never exposing
 * the full expected transcript before completion or explicit reveal.</p>
 */
public final class DictationProgressiveMatcher {
    private static final Pattern WORD_PATTERN = Pattern.compile("[\\p{L}\\p{N}](?:[\\p{L}\\p{N}']*[\\p{L}\\p{N}])?");

    public MatchResult match(String expected, String answer) {
        String safeExpected = expected == null ? "" : expected;
        String normalizedExpected = normalize(safeExpected);
        List<WordToken> expectedTokens = tokenizeNormalized(normalizedExpected);
        List<WordToken> answerTokens = tokenizeNormalized(normalize(answer == null ? "" : answer));
        int totalWords = expectedTokens.size();

        if (totalWords == 0) {
            boolean emptyAnswer = answerTokens.isEmpty();
            return new MatchResult(emptyAnswer, 0, 0, safeExpected, null, "", emptyAnswer ? null : 0);
        }

        int matchedWords = 0;
        Integer firstWrongWordIndex = null;
        int limit = Math.min(totalWords, answerTokens.size());
        for (int i = 0; i < limit; i++) {
            if (expectedTokens.get(i).normalized().equals(answerTokens.get(i).normalized())) {
                matchedWords++;
            } else {
                firstWrongWordIndex = i;
                break;
            }
        }

        boolean hasExtraTrailingWords = matchedWords == totalWords && answerTokens.size() > totalWords;
        if (hasExtraTrailingWords) {
            firstWrongWordIndex = totalWords;
            return new MatchResult(
                false,
                totalWords,
                matchedWords,
                normalizedExpected,
                null,
                "",
                firstWrongWordIndex
            );
        }

        boolean matched = matchedWords == totalWords;
        if (matched) {
            return new MatchResult(
                true,
                totalWords,
                matchedWords,
                safeExpected,
                null,
                "",
                null
            );
        }

        String matchedPrefix = matchedWords == 0
            ? ""
            : normalizedExpected.substring(0, expectedTokens.get(matchedWords - 1).end()).trim();
        String nextHintWord = expectedTokens.get(matchedWords).surface();
        String maskedTail = buildMaskedTail(expectedTokens, matchedWords + 1);

        return new MatchResult(
            false,
            totalWords,
            matchedWords,
            matchedPrefix,
            nextHintWord,
            maskedTail,
            firstWrongWordIndex
        );
    }

    private static String normalize(String raw) {
        return Normalizer.normalize(raw, Normalizer.Form.NFKC)
            .replace('\u2018', '\'')
            .replace('\u2019', '\'')
            .replace('\u02BC', '\'');
    }

    private static String buildMaskedTail(List<WordToken> tokens, int fromIndex) {
        if (fromIndex >= tokens.size()) {
            return "";
        }
        StringBuilder tail = new StringBuilder();
        for (int i = fromIndex; i < tokens.size(); i++) {
            if (i > fromIndex) {
                tail.append(' ');
            }
            tail.append("*".repeat(tokens.get(i).surface().length()));
        }
        return tail.toString();
    }

    private static List<WordToken> tokenizeNormalized(String normalizedInput) {
        Matcher matcher = WORD_PATTERN.matcher(normalizedInput);
        List<WordToken> result = new ArrayList<>();
        while (matcher.find()) {
            String surface = matcher.group();
            String normalized = surface.toLowerCase(Locale.ROOT);
            result.add(new WordToken(surface, normalized, matcher.start(), matcher.end()));
        }
        return List.copyOf(result);
    }

    private record WordToken(String surface, String normalized, int start, int end) {}

    public record MatchResult(
        boolean matched,
        int totalWords,
        int matchedWords,
        String matchedPrefix,
        String nextHintWord,
        String maskedTail,
        Integer firstWrongWordIndex
    ) {}
}
