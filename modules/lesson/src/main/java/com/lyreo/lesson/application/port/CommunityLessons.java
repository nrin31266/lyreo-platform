package com.lyreo.lesson.application.port;

import com.lyreo.contracts.errors.RequestValidationException;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;

public interface CommunityLessons {
    record ProgressSummary(
        String status,
        int completedActivities,
        int totalPracticeActivities
    ) {}

    record ActivityQuickItem(
        UUID id,
        String activityType,
        String status,
        int completedItems,
        int totalItems
    ) {}

    record Entry(
        UUID id,
        String videoId,
        String title,
        long startMs,
        long endMs,
        String state,
        String step,
        String error,
        boolean saved,
        UUID jobId,
        String operation,
        int progress,
        Instant startedAt,
        String imageUrl,
        String cefr,
        String channelTitle,
        String sourceType,
        String origin,
        int sentenceCount,
        ProgressSummary progressSummary,
        List<ActivityQuickItem> activityItems
    ) {}
    record Library(List<Entry> items,int remaining,int dailyLimit,Instant resetAt) {}
    record ShelfItem(UUID lessonId, String folder, List<String> tags, List<String> playlists) {}
    record Organization(Long revision, List<ShelfItem> items) {
        private static boolean validName(String name) {
            return name != null && name.length() <= 60 && !name.isBlank() && name.equals(name.strip())
                && name.codePoints().noneMatch(Character::isISOControl);
        }

        private static boolean validNames(List<String> names) {
            return names != null && names.size() <= 20 && names.stream().allMatch(Organization::validName)
                && new HashSet<>(names).size() == names.size();
        }

        public void validate() {
            if (revision == null || revision < 0 || items == null
                || items.size() > 1000) throw new RequestValidationException("Invalid shelf organization");
            var ids = new HashSet<UUID>();
            for (var item : items) {
                if (item == null || item.lessonId() == null || !ids.add(item.lessonId())
                    || !("".equals(item.folder()) || validName(item.folder()))
                    || !validNames(item.tags()) || !validNames(item.playlists())) {
                    throw new RequestValidationException("Invalid shelf item");
                }
            }
        }
    }
    record Review(UUID id,UUID reviewId,String videoId,String title,long startMs,long endMs,
                  long durationMs,int owners,String state,String reports,UUID latestJobId,
                  String imageUrl,String channelTitle,String cefr,Instant submittedAt) {}
    record Limits(int free,int plus,int queue,int hourlyMinutes,int dailyMinutes,int reservePercent,
                  int maxWaitHours,boolean groq,boolean local,boolean captions) {
        public void validate() {
            if(free<0 || plus<free || plus>100 || queue<1 || queue>500 || hourlyMinutes<1 || hourlyMinutes>1440
                || dailyMinutes<hourlyMinutes || dailyMinutes>14400 || reservePercent<0 || reservePercent>90
                || maxWaitHours<1 || maxWaitHours>72 || !(groq || local || captions))
                throw new RequestValidationException("Invalid lesson processing limits");
        }
    }
    Library library(UUID user,String link);
    Organization organization(UUID user);
    Organization organize(UUID user, Organization request);
    Entry status(UUID user,UUID lessonId);
    UUID submit(UUID user,AuthoringSourcePort.SourceInfo source,long start,long end);
    void report(UUID user,UUID lesson,UUID sentence);
    void save(UUID user,UUID id);
    void unsave(UUID user,UUID id);
    void remove(UUID user,UUID id);
    void cancel(UUID user,UUID id);
    default List<Review> reviews(int page,String video) { return reviews(page,video,"ALL","PRIORITY"); }
    List<Review> reviews(int page,String video,String filter,String sort);
    default UUID review(UUID id,boolean reject) { return review(id,reject,false,null); }
    UUID review(UUID id,boolean reject,boolean publish,UUID actor);
    Limits limits();
    void configure(Limits limits);
}
