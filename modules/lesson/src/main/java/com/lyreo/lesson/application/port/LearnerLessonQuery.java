package com.lyreo.lesson.application.port;

import com.lyreo.lesson.domain.authoring.AuthoringCloze;
import com.lyreo.lesson.domain.authoring.AuthoringSentence;
import com.lyreo.lesson.domain.practice.DictationMaskingPolicy;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/** Read-only query port for learner lesson catalog, detail, activities, audio, and attempts. */
public interface LearnerLessonQuery {

    CatalogPage listPublishedCatalog(
        UUID learnerId,
        UUID categoryId,
        String cefr,
        String sourceType,
        String activity,
        String query,
        int page,
        int size
    );

    default CatalogPage listPublishedCatalog(
        UUID learnerId,
        UUID categoryId,
        String channelId,
        String cefr,
        String sourceType,
        String activity,
        String query,
        int page,
        int size
    ) {
        return listPublishedCatalog(learnerId, categoryId, cefr, sourceType, activity, query, page, size);
    }

    Optional<LessonDetail> findPublishedDetail(UUID learnerId, UUID lessonId);

    Optional<ActivityContext> findActivityContext(UUID learnerId, UUID lessonId, UUID activityId);

    boolean readProperNounHintsPreference(UUID learnerId);

    Optional<AudioAsset> findAudioForLearner(UUID learnerId, UUID lessonId);

    default Optional<LessonAccess> findLessonAccess(UUID lessonId) {
        return Optional.empty();
    }

    default List<CategoryFilterItem> listVisibleCategories() {
        return List.of();
    }

    default List<ChannelFilterItem> listVisibleChannels() {
        return List.of();
    }

    AttemptPage listAttempts(
        UUID learnerId,
        UUID lessonId,
        UUID activityId,
        String activityType,
        UUID sentenceId,
        int page,
        int size
    );

    record CategorySummary(UUID id, String name, Map<String, String> translations) {}

    record CategoryFilterItem(UUID id, String name, Map<String, String> translations, long lessonCount) {}

    record ChannelFilterItem(String channelId, String title, String avatarUrl, long lessonCount) {}

    record ActivityQuickItem(
        UUID id,
        String activityType,
        String status,
        int completedItems,
        int totalItems
    ) {}

    record ProgressSummary(
        String status,
        Instant startedAt,
        Instant completedAt,
        Instant lastActivityAt,
        int completedActivities,
        int totalPracticeActivities
    ) {}

    record CatalogItem(
        UUID id,
        String title,
        String description,
        String imageUrl,
        String sourceType,
        String cefr,
        String contentType,
        long revision,
        Long durationMs,
        boolean audioReady,
        String channelId,
        String channelTitle,
        List<CategorySummary> categories,
        List<String> activities,
        int sentenceCount,
        ProgressSummary progress,
        Instant updatedAt,
        String accessMode,
        String requiredFeatureKey,
        boolean locked,
        List<ActivityQuickItem> activityItems
    ) {
        public CatalogItem(
            UUID id,
            String title,
            String description,
            String imageUrl,
            String sourceType,
            String cefr,
            String contentType,
            long revision,
            Long durationMs,
            boolean audioReady,
            String channelId,
            String channelTitle,
            List<CategorySummary> categories,
            List<String> activities,
            int sentenceCount,
            ProgressSummary progress,
            Instant updatedAt
        ) {
            this(id, title, description, imageUrl, sourceType, cefr, contentType, revision, durationMs, audioReady,
                channelId, channelTitle, categories, activities, sentenceCount, progress, updatedAt, "PUBLIC", null, false, List.of());
        }

        public CatalogItem(
            UUID id,
            String title,
            String description,
            String imageUrl,
            String sourceType,
            String cefr,
            String contentType,
            long revision,
            Long durationMs,
            boolean audioReady,
            String channelId,
            String channelTitle,
            List<CategorySummary> categories,
            List<String> activities,
            int sentenceCount,
            ProgressSummary progress,
            Instant updatedAt,
            String accessMode,
            String requiredFeatureKey,
            boolean locked
        ) {
            this(id, title, description, imageUrl, sourceType, cefr, contentType, revision, durationMs, audioReady,
                channelId, channelTitle, categories, activities, sentenceCount, progress, updatedAt,
                accessMode, requiredFeatureKey, locked, List.of());
        }

        public CatalogItem withLocked(boolean lockedValue) {
            return new CatalogItem(
                id, title, description, imageUrl, sourceType, cefr, contentType, revision, durationMs, audioReady,
                channelId, channelTitle, categories, activities, sentenceCount, progress, updatedAt,
                accessMode, requiredFeatureKey, lockedValue, activityItems
            );
        }
    }

    record CatalogPage(List<CatalogItem> items, long total, int page, int size) {
        @com.fasterxml.jackson.annotation.JsonProperty("hasMore")
        public boolean hasMore() {
            return (long) (page + 1) * size < total;
        }
    }

    record ActivityProgressItem(
        UUID id,
        String activityType,
        int position,
        boolean enabled,
        String status,
        int completedItems,
        int totalItems,
        Integer bestScore,
        Instant startedAt,
        Instant completedAt,
        Instant lastPracticedAt
    ) {}

    record SentenceSummary(
        UUID id,
        int position,
        Long audioStartMs,
        Long audioEndMs,
        int wordCount,
        boolean dictationSelected,
        boolean shadowingSelected
    ) {}

    record LessonAccess(String accessMode, String requiredFeatureKey) {}

    record LessonDetail(
        UUID id,
        String title,
        String description,
        String imageUrl,
        String sourceType,
        long revision,
        String videoId,
        Long sourceStartMs,
        Long sourceEndMs,
        boolean audioReady,
        String cefr,
        String contentType,
        String accent,
        String locale,
        String channelId,
        String channelTitle,
        List<CategorySummary> categories,
        ProgressSummary progress,
        List<ActivityProgressItem> activities,
        List<SentenceSummary> sentences,
        Instant updatedAt,
        String accessMode,
        String requiredFeatureKey,
        boolean locked
    ) {
        public LessonDetail(
            UUID id,
            String title,
            String description,
            String imageUrl,
            String sourceType,
            long revision,
            String videoId,
            Long sourceStartMs,
            Long sourceEndMs,
            boolean audioReady,
            String cefr,
            String contentType,
            String accent,
            String locale,
            String channelId,
            String channelTitle,
            List<CategorySummary> categories,
            ProgressSummary progress,
            List<ActivityProgressItem> activities,
            List<SentenceSummary> sentences,
            Instant updatedAt
        ) {
            this(id, title, description, imageUrl, sourceType, revision, videoId, sourceStartMs, sourceEndMs, audioReady,
                cefr, contentType, accent, locale, channelId, channelTitle, categories, progress, activities, sentences,
                updatedAt, "PUBLIC", null, false);
        }
    }

    record LatestSentenceAttempt(
        UUID attemptId,
        int serverScore,
        String answerText,
        Instant createdAt
    ) {}

    record RawActivitySentence(
        UUID id,
        int position,
        String text,
        Long audioStartMs,
        Long audioEndMs,
        AuthoringCloze.Targets cloze,
        List<DictationMaskingPolicy.WordView> words,
        List<AuthoringSentence.IpaReviewIssue> ipaReviewIssues,
        List<AuthoringSentence.Hint> hints,
        List<DictationMaskingPolicy.EntitySpan> entitySpans,
        boolean properNounsResolved,
        String translation,
        String ipa,
        String ipaAccent,
        String ipaVersion,
        List<AuthoringSentence.Annotation> vocabulary,
        List<AuthoringSentence.Annotation> grammar,
        List<AuthoringSentence.Note> notes,
        List<AuthoringSentence.Group> thoughtGroups,
        LatestSentenceAttempt latestAttempt,
        Integer bestScore
    ) {}

    record ActivityContext(
        UUID lessonId,
        long revision,
        String videoId,
        Long sourceStartMs,
        Long sourceEndMs,
        boolean audioReady,
        ActivityProgressItem activity,
        List<RawActivitySentence> sentences
    ) {}

    record AudioAsset(String objectKey, String contentType) {}

    record AttemptItem(
        UUID attemptId,
        UUID lessonId,
        UUID activityId,
        UUID sentenceId,
        String activityType,
        int serverScore,
        String answerText,
        String expectedText,
        Object detail,
        Instant createdAt
    ) {}

    record AttemptPage(List<AttemptItem> items, long total, int page, int size) {
        @com.fasterxml.jackson.annotation.JsonProperty("hasMore")
        public boolean hasMore() {
            return (long) (page + 1) * size < total;
        }
    }
}
