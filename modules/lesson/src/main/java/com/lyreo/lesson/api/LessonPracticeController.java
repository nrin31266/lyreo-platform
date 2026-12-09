package com.lyreo.lesson.api;

import com.lyreo.identity.application.AppUserProvisioningService;
import com.lyreo.lesson.application.practice.DictationScoringPolicy;
import com.lyreo.lesson.application.practice.LearnerLessonService;
import com.lyreo.lesson.application.practice.LessonPracticeService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Learner-facing Lesson practice API. Scores are always computed by the server. */
@RestController
@RequestMapping("/api/v1/lessons")
public class LessonPracticeController {
    private final LessonPracticeService practice;
    private final LearnerLessonService lessons;
    private final AppUserProvisioningService users;

    public LessonPracticeController(
        LessonPracticeService practice,
        LearnerLessonService lessons,
        AppUserProvisioningService users
    ) {
        this.practice = practice;
        this.lessons = lessons;
        this.users = users;
    }

    @PostMapping("/{lessonId}/activities/{activityId}/dictation/attempts")
    public DictationAttemptResponse dictationAttempt(
        @AuthenticationPrincipal Jwt jwt,
        @PathVariable UUID lessonId,
        @PathVariable UUID activityId,
        @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
        @Valid @RequestBody DictationAttemptRequest request
    ) {
        UUID learnerId = users.provision(
            jwt.getSubject(),
            jwt.getClaimAsString("email")
        ).id();

        var result = (idempotencyKey == null || idempotencyKey.isBlank())
            ? practice.submitDictation(
                learnerId,
                lessonId,
                activityId,
                request.sentenceId(),
                request.answer()
            )
            : practice.submitDictation(
                learnerId,
                lessonId,
                activityId,
                request.sentenceId(),
                request.answer(),
                idempotencyKey
            );

        var sentence = lessons.getActivity(
            learnerId,
            lessonId,
            activityId,
            "NONE",
            null,
            java.util.List.of(request.sentenceId()),
            false
        ).sentences().getFirst();

        return DictationAttemptResponse.from(result, sentence);
    }

    public record DictationAttemptRequest(
        @NotNull(message = "sentenceId is required")
        UUID sentenceId,
        @NotBlank(message = "answer is required")
        @Size(max = 1000)
        String answer
    ) {}

    public record DictationAttemptResponse(
        UUID attemptId,
        int serverScore,
        String expectedText,
        java.util.List<DictationScoringPolicy.TokenOperation> diff,
        LearnerLessonService.SentenceView sentence,
        int completedItems,
        int totalItems,
        boolean activityCompleted,
        boolean lessonCompleted
    ) {
        public static DictationAttemptResponse from(
            LessonPracticeService.DictationAttemptResult result,
            LearnerLessonService.SentenceView sentence
        ) {
            return new DictationAttemptResponse(
                result.attemptId(),
                result.serverScore(),
                result.expectedText(),
                result.diff(),
                sentence,
                result.completedItems(),
                result.totalItems(),
                result.activityCompleted(),
                result.lessonCompleted()
            );
        }
    }
}
