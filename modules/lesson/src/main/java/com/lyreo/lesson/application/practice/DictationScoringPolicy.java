package com.lyreo.lesson.application.practice;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/**
 * Deterministic server-side Dictation scoring baseline.
 *
 * <p>MVP uses a relaxed token policy: case and punctuation do not reduce score, while word
 * insertions/deletions/substitutions do. The activity config can later select stricter policies
 * without ever trusting a score submitted by the client.</p>
 */
public final class DictationScoringPolicy {

    public Score score(String expected, String answer) {
        List<Token> expectedTokens = tokens(expected);
        List<Token> answerTokens = tokens(answer);

        if (expectedTokens.isEmpty()) {
            List<TokenOperation> operations = answerTokens.stream()
                .map(token -> new TokenOperation("INSERT", null, token.surface()))
                .toList();
            return new Score(answerTokens.isEmpty() ? 100 : 0, 0, answerTokens.size(), operations);
        }

        Alignment alignment = align(expectedTokens, answerTokens);
        int distance = alignment.distance()[expectedTokens.size()][answerTokens.size()];
        int denominator = Math.max(expectedTokens.size(), answerTokens.size());
        int score = denominator == 0
            ? 100
            : (int) Math.round(100d * (1d - ((double) distance / denominator)));

        return new Score(
            Math.max(0, Math.min(100, score)),
            expectedTokens.size(),
            answerTokens.size(),
            operations(expectedTokens, answerTokens, alignment)
        );
    }

    private static List<Token> tokens(String value) {
        if (value == null || value.isBlank()) return List.of();

        String normalized = Normalizer.normalize(value, Normalizer.Form.NFKC)
            .replace('\u2018', '\'')
            .replace('\u2019', '\'')
            .replace('\u02BC', '\'');

        String[] raw = normalized.split("[^\\p{L}\\p{N}']+");
        List<Token> result = new ArrayList<>(raw.length);
        for (String token : raw) {
            String cleaned = token.replaceAll("^'+|'+$", "");
            if (!cleaned.isBlank()) {
                result.add(new Token(cleaned, cleaned.toLowerCase(Locale.ROOT)));
            }
        }
        return List.copyOf(result);
    }

    private static Alignment align(List<Token> left, List<Token> right) {
        int[][] distance = new int[left.size() + 1][right.size() + 1];
        int[][] matches = new int[left.size() + 1][right.size() + 1];
        for (int i = 0; i <= left.size(); i++) distance[i][0] = i;
        for (int j = 0; j <= right.size(); j++) distance[0][j] = j;

        for (int i = 1; i <= left.size(); i++) {
            for (int j = 1; j <= right.size(); j++) {
                boolean exact = left.get(i - 1).normalized().equals(right.get(j - 1).normalized());
                int diagonalDistance = distance[i - 1][j - 1] + (exact ? 0 : 1);
                int diagonalMatches = matches[i - 1][j - 1] + (exact ? 1 : 0);
                int deleteDistance = distance[i - 1][j] + 1;
                int insertDistance = distance[i][j - 1] + 1;

                distance[i][j] = Math.min(diagonalDistance, Math.min(deleteDistance, insertDistance));
                int bestMatches = diagonalDistance == distance[i][j] ? diagonalMatches : -1;
                if (deleteDistance == distance[i][j]) bestMatches = Math.max(bestMatches, matches[i - 1][j]);
                if (insertDistance == distance[i][j]) bestMatches = Math.max(bestMatches, matches[i][j - 1]);
                matches[i][j] = bestMatches;
            }
        }
        return new Alignment(distance, matches);
    }

    private static List<TokenOperation> operations(
        List<Token> expected,
        List<Token> answer,
        Alignment alignment
    ) {
        List<TokenOperation> reversed = new ArrayList<>();
        int i = expected.size();
        int j = answer.size();

        while (i > 0 || j > 0) {
            if (i > 0 && j > 0) {
                Token expectedToken = expected.get(i - 1);
                Token answerToken = answer.get(j - 1);
                boolean matches = expectedToken.normalized().equals(answerToken.normalized());
                if (matches
                    && alignment.distance()[i][j] == alignment.distance()[i - 1][j - 1]
                    && alignment.matches()[i][j] == alignment.matches()[i - 1][j - 1] + 1) {
                    reversed.add(new TokenOperation(
                        "MATCH",
                        expectedToken.surface(),
                        answerToken.surface()
                    ));
                    i--;
                    j--;
                    continue;
                }
            }
            if (i > 0
                && alignment.distance()[i][j] == alignment.distance()[i - 1][j] + 1
                && alignment.matches()[i][j] == alignment.matches()[i - 1][j]) {
                reversed.add(new TokenOperation("DELETE", expected.get(i - 1).surface(), null));
                i--;
                continue;
            }
            if (j > 0
                && alignment.distance()[i][j] == alignment.distance()[i][j - 1] + 1
                && alignment.matches()[i][j] == alignment.matches()[i][j - 1]) {
                reversed.add(new TokenOperation("INSERT", null, answer.get(j - 1).surface()));
                j--;
                continue;
            }
            reversed.add(new TokenOperation(
                "SUBSTITUTE",
                expected.get(i - 1).surface(),
                answer.get(j - 1).surface()
            ));
            i--;
            j--;
        }

        Collections.reverse(reversed);
        return List.copyOf(reversed);
    }

    private record Token(String surface, String normalized) {}

    private record Alignment(int[][] distance, int[][] matches) {}

    public record TokenOperation(String operation, String expected, String actual) {}

    public record Score(
        int percent,
        int expectedTokenCount,
        int answerTokenCount,
        List<TokenOperation> operations
    ) {}
}
