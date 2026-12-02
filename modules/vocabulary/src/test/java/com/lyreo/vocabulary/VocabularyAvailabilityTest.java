package com.lyreo.vocabulary;

import static org.assertj.core.api.Assertions.assertThat;

import com.lyreo.vocabulary.domain.PracticeMode;
import com.lyreo.vocabulary.domain.VocabularyExerciseGenerator;
import com.lyreo.vocabulary.domain.VocabularyStudyModels.*;
import java.util.*;
import org.junit.jupiter.api.Test;

class VocabularyAvailabilityTest {
    @Test
    void availabilityMatchesActualGenerationAcrossSparseAndAmbiguousPools() {
        var generator = new VocabularyExerciseGenerator();
        var random = new Random(41);
        List<String> terms = Arrays.asList(null, "", " ", "a", "aa", "!!!", "run", "take off", "a.m.", "pePPer", "ＡＢ");
        List<StudyEntrySource> sources = new ArrayList<>();
        for (int i = 0; i < 65; i++) {
            String term = terms.get(random.nextInt(terms.size()));
            sources.add(new StudyEntrySource(UUID.randomUUID(), UUID.randomUUID(), i, term,
                null, null, List.of(new StudySense("n", i % 3 == 0 ? null : "meaning " + i % 5,
                    i % 4 == 0 ? null : "nghĩa " + i % 7)),
                i % 2 == 0 ? List.of("He is running.", "We take off now.") : List.of(), List.of(),
                i % 5 == 0 ? List.of(new StudyContextNote("v", "nghĩa 1")) : List.of(),
                null, i % 3 == 0 ? UUID.randomUUID() : null, null, null, null, 1));
        }
        List<List<StudyEntrySource>> pools = List.of(List.of(), sources.subList(0, 1), sources.subList(0, 7), sources);
        for (var pool : pools) {
            var actual = generator.modeAvailability(pool);
            for (var mode : PracticeMode.values()) {
                int expected = mode == PracticeMode.MIXED
                    ? (int) pool.stream().filter(entry -> PracticeMode.STANDARD_PRACTICE_MODES.stream()
                        .anyMatch(m -> !generator.generateQuestions(List.of(entry), pool, m, 1, 1).isEmpty())).count()
                    : generator.generateQuestions(pool, mode, pool.size(), 1).size();
                assertThat(actual.get(mode)).as("%s, pool size %s", mode, pool.size()).isEqualTo(expected);
            }
        }
    }
}
