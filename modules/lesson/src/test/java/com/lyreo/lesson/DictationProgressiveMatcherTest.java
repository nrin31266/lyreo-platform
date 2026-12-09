package com.lyreo.lesson;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.lyreo.lesson.application.port.LessonPracticeRepository;
import com.lyreo.lesson.application.port.LessonPracticeRepository.ActivityProgress;
import com.lyreo.lesson.application.port.LessonPracticeRepository.DictationTarget;
import com.lyreo.lesson.application.practice.DictationScoringPolicy;
import com.lyreo.lesson.application.practice.LessonPracticeService;
import com.lyreo.lesson.domain.practice.DictationProgressiveMatcher;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;
import tools.jackson.databind.json.JsonMapper;

class DictationProgressiveMatcherTest {
    private final DictationProgressiveMatcher matcher = new DictationProgressiveMatcher();

    @Test
    void revealsFirstWordHintAndMasksTailWhenAnswerIsEmpty() {
        var result = matcher.match("And I liked the sound.", "");

        assertThat(result.matched()).isFalse();
        assertThat(result.matchedWords()).isZero();
        assertThat(result.totalWords()).isEqualTo(5);
        assertThat(result.matchedPrefix()).isEmpty();
        assertThat(result.nextHintWord()).isEqualTo("And");
        assertThat(result.maskedTail()).isEqualTo("* ***** *** *****");
        assertThat(result.firstWrongWordIndex()).isNull();
    }

    @Test
    void stopsPrefixAtFirstMistakeAndRevealsNextHintWord() {
        var result = matcher.match("And I liked the sound", "and i licked the");

        assertThat(result.matched()).isFalse();
        assertThat(result.matchedWords()).isEqualTo(2);
        assertThat(result.matchedPrefix()).isEqualTo("And I");
        assertThat(result.nextHintWord()).isEqualTo("liked");
        assertThat(result.maskedTail()).isEqualTo("*** *****");
        assertThat(result.firstWrongWordIndex()).isEqualTo(2);
    }

    @Test
    void acceptsContractionsCaseAndPunctuationAsFullMatch() {
        var result = matcher.match("Well, I’ve heard it\u2018s ready\u02BC!", "well i've heard it's ready");

        assertThat(result.matched()).isTrue();
        assertThat(result.matchedWords()).isEqualTo(5);
        assertThat(result.totalWords()).isEqualTo(5);
        assertThat(result.nextHintWord()).isNull();
        assertThat(result.maskedTail()).isEmpty();
        assertThat(result.firstWrongWordIndex()).isNull();
    }

    @Test
    void flagsExtraTrailingWordsInsteadOfFalsePass() {
        var result = matcher.match("Hello world", "hello world extra");

        assertThat(result.matched()).isFalse();
        assertThat(result.firstWrongWordIndex()).isEqualTo(2);
        assertThat(result.nextHintWord()).isNull();
    }

    @Test
    void checkDictationProgressHidesTranscriptUntilMatchedOrRevealedAndRecordsOnMatch() {
        LessonPracticeRepository repository = mock(LessonPracticeRepository.class);
        ApplicationEventPublisher events = mock(ApplicationEventPublisher.class);
        LessonPracticeService service = new LessonPracticeService(
            repository,
            new DictationScoringPolicy(),
            events,
            JsonMapper.builder().build()
        );

        UUID learnerId = UUID.randomUUID();
        UUID lessonId = UUID.randomUUID();
        UUID activityId = UUID.randomUUID();
        UUID sentenceId = UUID.randomUUID();
        when(repository.findDictationTarget(lessonId, activityId, sentenceId))
            .thenReturn(Optional.of(new DictationTarget(lessonId, activityId, sentenceId, "Today London welcomes guests.")));
        when(repository.findSentenceTranslation(lessonId, sentenceId))
            .thenReturn(Optional.of("Hôm nay London chào đón các vị khách."));

        var partial = service.checkDictationProgress(learnerId, lessonId, activityId, sentenceId, "today", false, null);
        assertThat(partial.matched()).isFalse();
        assertThat(partial.revealed()).isFalse();
        assertThat(partial.matchedPrefix()).isEqualTo("Today");
        assertThat(partial.nextHintWord()).isEqualTo("London");
        assertThat(partial.expectedText()).isNull();
        assertThat(partial.translation()).isNull();
        verify(repository, never()).appendDictationAttempt(any(), any(), anyString(), anyInt(), anyString());

        var revealed = service.checkDictationProgress(learnerId, lessonId, activityId, sentenceId, "today", true, null);
        assertThat(revealed.matched()).isFalse();
        assertThat(revealed.revealed()).isTrue();
        assertThat(revealed.expectedText()).isEqualTo("Today London welcomes guests.");
        assertThat(revealed.translation()).isEqualTo("Hôm nay London chào đón các vị khách.");
        verify(repository, never()).appendDictationAttempt(any(), any(), anyString(), anyInt(), anyString());

        when(repository.appendDictationAttempt(any(), any(), anyString(), anyInt(), anyString()))
            .thenReturn(UUID.randomUUID());
        when(repository.refreshActivityProgress(any(), any(), any(), anyInt()))
            .thenReturn(new ActivityProgress(1, 2, 100));

        var matched = service.checkDictationProgress(
            learnerId, lessonId, activityId, sentenceId, "today london welcomes guests", false, null
        );
        assertThat(matched.matched()).isTrue();
        assertThat(matched.revealed()).isTrue();
        assertThat(matched.completedItems()).isEqualTo(1);
        assertThat(matched.totalItems()).isEqualTo(2);
        verify(repository).appendDictationAttempt(any(), any(), anyString(), anyInt(), anyString());
    }
}
