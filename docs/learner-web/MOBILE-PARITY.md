# Đối chiếu Mobile cho Learner Web

WEB-01 · 21/12/2026 · Mốc mã nguồn `ac4b1f99`. Đây là chỉ mục phục vụ [bảng công việc](TASKS.md#parity).
Đã đối chiếu mã và tên test. Trên máy ảo Android API 36, Dev Client mở Home tiếng Việt với năm tab và truy cập được Core qua mạng máy ảo. Chỉ kiểm tra nhãn điều hướng trong phiên có sẵn. Các luồng chi tiết và việc gửi thông báo cần kiểm thử riêng ở từng gói.
Dùng [phiếu QA](../../apps/mobile/QA.md) khi chạy lại. [Đề xuất đợt 2](../mobile/HANDOFF_2.md) cần kiểm tra riêng, nhất là push, hạn lưu bản thu và tiếp tục trên thiết bị khác.

## Từ điểm vào đến thao tác

[Expo Router](../../apps/mobile/app) có 50 tệp TSX gồm 3 layout và 47 tệp còn lại, kể cả chuyển hướng và công cụ dev.
Tên dưới đây tương ứng với tệp, bỏ đuôi `.tsx` và nhóm `(app)`. Tham số ghi theo Mobile để truy vết, có cả tham số tùy chọn.
Đối chiếu [hàm tạo đích](../../apps/mobile/src/navigation/routes.ts), [bộ phân tích từng miền](../../apps/mobile/src/navigation) và [màn hình](../../apps/mobile/src/features).
Cột WEB trỏ đến số gói trong [hàng đợi](TASKS.md#queue). Các tình huống cần thử trên Web chưa phải kết quả QA.

| WEB | Route và tham số Mobile | Màn hình, thao tác phụ và điểm cần thử trên Web |
| --- | --- | --- |
| 01–03 | `index`, `sign-in`, `register`, `auth/callback`, `onboarding`, `+not-found` | Layout gốc chờ phiên, layout bên trong chờ hồ sơ và chuyển onboarding khi cần. Callback Mobile chuyển về gốc. Kiểm tra Web quay lại đúng đích được phép sau đăng nhập và thiết lập ban đầu. |
| 21, 23 | `(tabs)/index` | `home/home-screen` và `home-highlights` mở hồ sơ, hộp thư, tiến độ, phần thưởng, từ trong unit, lộ trình và ôn đến hạn. Thử cả bảng nhiệm vụ nhanh và lời mời nâng gói. |
| 07, 20 | `(tabs)/learn` với `tab` explore/mine và `activity` WATCH/DICTATION/SHADOWING, `lessons/index` | `LessonLibraryScreen` có tìm theo link và bảng lọc. `lessons/index` chuyển sang Learn mà không chuyển tường minh bộ lọc do `progress/weakness-action-router.ts` gửi. Thử lọc khi vào từ luyện bù và khi Back. |
| 08 | `lessons/create` với `link`, `lessons/personal/[lessonId]` | `PersonalCreateScreen` → `PersonalProgressScreen`. Phân biệt kiểm tra link, tạo, theo dõi tiến độ, hủy tạo, lưu, bỏ lưu và xóa. Thử mở lại sau khi mất luồng sự kiện. |
| 06, 09–11, 18 | `lessons/[lessonId]/index` với `autoMode`, `lessons/[lessonId]/activities/[activityId]`, cả hai có thể nhận `curriculumContext` | `LessonOverviewScreen` → `LessonActivityScreen`. Xem `lesson-mode-picker-sheet`, `lesson-mode-settings-sheet`, `study-display-sheet`, `lesson-word-sheet`, `shadowing-history-sheet`. Thử đổi hoạt động, đặt lại riêng từng chế độ, bật dịch và ghi chú từ/ngữ pháp, tra từ, quay lại câu đang học và nghe lại bản thu. |
| 06, 14 | `lexicon` với `q`, `lexicon-entry` với `entryId` hoặc `headwordId`, kèm `senseId`, `surface` | `LexiconSearchScreen` → `LexiconEntryScreen`. Từ chưa xác định mở tìm kiếm. Phân biệt ID từ điển với ID từ trong bộ chuẩn khi phát âm và lưu nghĩa. |
| 12, 14 | `(tabs)/vocabulary` với `view=notebook`, `vocabulary-pack` với `packId`, `vocabulary-unit` với `unitId`, `vocabulary-entry` với `unitId` và `entryId` | `VocabularyPacksScreen` mở danh mục hoặc sổ từ cá nhân. Thử vào thẳng mục từ, đổi tab rồi quay lại, phạm vi bộ và bài con. |
| 12 | `vocabulary-flashcards` với `packId`, `unitId`, `scope`, `limit`, `autoStart` | `VocabularyFlashcardsScreen` giới hạn số thẻ qua route. Thử tự bắt đầu và khôi phục đánh giá đang chờ gửi. |
| 13, 18, 30 | `vocabulary-guess`, `vocabulary-practice` với `packId` hoặc `unitId`, `entryIds`, `limit`, `autoStart`, `curriculumContext` hoặc tiếp tục theo `sessionId`. Practice còn có `mode`, `modes`. `vocabulary-history` lọc theo bộ/bài | Thử `practice-resume-banner` và `switch-mode-sheet`. Kiểm tra đổi chế độ khi còn câu chưa gửi và mở lịch sử đúng phiên. |
| 14, 20 | `vocabulary-collection` với `collectionId`, `vocabulary-due` với `collectionId`, `collectionName`, `focusCardId` | `personal-notebook-panel`, `collection-picker-sheet`, `collection-form-sheet`. Thử tạo/chọn bộ ngay khi lưu, chuyển thẻ, ôn toàn bộ hoặc riêng bộ và mở đúng thẻ yếu. |
| 15, 18 | `(tabs)/practice` với `domain=grammar`, `grammar-catalog`, `grammar-session`, `grammar-history` | `PracticeHubScreen` → danh mục theo `kind` topic/subtopic/bank với `catalogId`, `parentTitle` hoặc difficulty với `level`. Phiên theo `limit`, `mode` STUDY/PRACTICE, `title`, `subtopicIds`, `curriculumContext` hoặc `sessionId`. Thử bảng chọn câu, thoát về lộ trình khi không có lịch sử trình duyệt. |
| 16–18 | `(tabs)/practice` với `domain=toeic`, `toeic-collection` với `year` hoặc nhóm other, `toeic-test` với `testId`, `toeic-session`, `toeic-history` | `ToeicCatalogDetailScreen` → bảng chọn chế độ → `ToeicSessionScreen`. Xem `toeic-route.ts` cho `kind`, `testId`, `title`, `curriculumContext`, `listeningDurationSeconds` và `readingDurationSeconds` khi thi, `parts` hoặc `placementIds`, `timedMinutes`, `practiceStyle` khi luyện. Tách tiếp tục theo `sessionId`. Thử bảng câu hỏi, đồng hồ, nhóm bài đọc và chữa từng câu. |
| 18, 30 | `curriculum/index`, `curriculum/[pathId]` | `curriculum-screens` chuyển sang bài học, ôn từ, ngữ pháp, luyện hoặc thi TOEIC. Đối chiếu `pathId`, `itemId`, `contentType`, `sectionTitle`, `config` và `practiceOnly`. Thử giữ phạm vi câu/từ/phần thi sau khi kết thúc ghi danh mà không ghi hoàn thành mới. Core xác nhận phạm vi. |
| 02–04, 19, 25, 29 | `profile`, `profile-edit`, `profile-avatar`, `settings`, `plan`, `sources` | Màn nằm ngay trong route. Hồ sơ có bảng chọn theme/ngôn ngữ và xác nhận đăng xuất. Cài đặt có giọng, tốc độ mặc định, xác nhận riêng cho xóa cache và đặt lại hiển thị. Kiểm tra liên kết nguồn Word Atlas, Wiktionary/Kaikki, avatar, phông và biểu tượng. |
| 19 | `(tabs)/notifications` | `NotificationsScreen` có tất cả/chưa đọc, đánh dấu từng tin hoặc toàn bộ, đồng bộ số chưa đọc với Home và thanh tab. Thử mất mạng lúc mở tin chưa đọc. |
| 20, 23 | `progress` với `view=learning` hoặc `rewards` | `learner-progress`, `recent-practice`, `rewards`, `quick-missions-sheet`. Thử tiếp tục phiên gần đây, luyện bù, mở nhiệm vụ từ Home và nhận thưởng lặp. |
| 06, 32 | `tutor/index`, `tutor/[conversationId]` | Hoãn Chat trên Web. Kiểm tra công cụ tra và lưu từ trong màn học hoạt động độc lập với `chat/tutor-provider`. |
| 02, 05, 31 | `dev/ui-kit`, `dev/media-lab` | Công cụ thử giao diện và media trong menu dev. Kiểm tra các trạng thái tương ứng trong môi trường thử Web, không thêm vào menu người học. |

## Đích mở gián tiếp

- **WEB-08, 09, 19** · [Hộp thư](../../apps/mobile/src/features/notifications/notifications-screen.tsx) đánh dấu tin chưa đọc trước khi điều hướng. [Bộ chọn đích](../../apps/mobile/src/features/notifications/notification-api.ts) nhận hai mẫu `actionRoute` với UUID. `/lessons/{id}?mode=WATCH` mở tổng quan với `autoMode=WATCH`. [Tổng quan](../../apps/mobile/src/features/lessons/lesson-overview-screen.tsx) ưu tiên Watch rồi đến hoạt động khả dụng đầu tiên. `/lessons/personal/{id}` mở tiến độ tạo bài. Thử cả bài đã mất quyền.
- **WEB-19, 23, 31** · Khi đích trống hoặc không khớp, SYSTEM mở cài đặt, STUDY_REMINDER mở Learn, REWARD mở phần thưởng, PROMO mở gói sử dụng. Loại lạ về cài đặt. Thử URL ngoài và tham số thừa. Việc có hộp thư chưa chứng minh push hoạt động.
- **WEB-20, 23** · [Nhiệm vụ](../../apps/mobile/src/features/progress/mission-actions.ts) mở Learn, Learn lọc Shadowing, từ vựng hoặc Practice đúng miền. [Luyện bù](../../apps/mobile/src/features/progress/weakness-action-router.ts) còn phân biệt từ điển với thẻ đến hạn, bài từ có MIXED với bài chỉ xem, phần thi với nhóm kỹ năng. Thử dữ liệu cũ, không còn đủ câu hoặc ID không hợp lệ.

## Lần theo dữ liệu và test

Đường dẫn ngắn tính từ [features](../../apps/mobile/src/features). Tên test Mobile tra trong [test](../../apps/mobile/src/test), [tests](../../apps/mobile/src/tests) và từng tính năng.
Tìm tên lớp Java trong [modules](../../modules) và [kiểm thử tích hợp](../../apps/core-service/src/test). Mỗi hàng nêu điểm bắt đầu để kiểm tra lại khi triển khai.

| WEB | Mobile → Core | Test liên quan |
| --- | --- | --- |
| 03–04, 19 | `account/api`, `onboarding/api`, `preferences/api` → MeController, LearnerController (OnboardingRequest, LearnerProfileService), LearnerEntitlementController | session-manager, onboarding, profile-api, entitlement, LearnerProfilesIT, LearnerEntitlementCapacityIT |
| 04–05, 30 | [API](../../apps/mobile/src/api) có hàng đợi revision, giới hạn tốc độ, dọn dữ liệu. Thử đổi tài khoản khi có ghi muộn và media đang tải | revision-queue, full-purge, learner-http-recovery, media-engine, audio-cache-native |
| 06–11 | `lexicon/api` → LexiconController, LexiconAudioController. `lessons/personal-api` → CommunityLessonController và PersonalLessonProgressFeed. `lessons/api`, `shadowing/shadowing-api` trong lessons → LearnerLessonController, LessonPracticeController (DictationAttemptRequest, LessonPracticeService), LearnerShadowingController | lexicon-screens, personal-youtube-flow, lesson-library-and-switcher, dictation-logic, lesson-shadowing, PublishedLexiconIT, LearnerLessonPracticeIT, LearnerShadowingIT |
| 12–14 | `vocabulary/` có study-api, flashcard-api, practice-api, collections-api, saved-vocabulary-api → VocabularyCatalogController, VocabularyStudyController (SwitchModeRequest, VocabularyStudyService), VocabularyCollectionController, VocabularyController | flashcard-pending-store, guess-screens, practice-session-store, due-review-coordinator, VocabularyStudyIT, SavedVocabularyCollectionIT |
| 15–17 | `grammar/grammar-api`, `toeic/toeic-api`, `assessment/assessment-api` → GrammarCatalogController, ToeicCatalogController, AssessmentSessionController (Answers, Check, Submit và AssessmentSessions) | assessment-draft-store, grammar-session, toeic-session-parts15, toeic-session-parts67-timer, toeic-study-recovery, AssessmentSessionIT, GrammarToeicPracticeIT |
| 18, 21 | `curriculum/curriculum-api`, `home/home-model` → CurriculumController và CurriculumService cho lộ trình | home-data-lifecycle, curriculum-launcher, curriculum-transition, CurriculumUnlockIT |
| 19–20, 23 | `notifications/notification-api` → LearnerNotificationController (Announcement, LearnerNotificationService). `study-time/` → AnalyticsController (StudyTimeRequest). `progress/gamification-api` → GamificationController và MissionProgressService | rewards-inbox, study-time, weakness-routing, mission-actions, LearnerPlatformIntegrationIT, AnalyticsAndChatIT, GamificationIdempotencyIT |

WEB-22 và WEB-24–29 có phần mở rộng ngoài các route trên. Đối chiếu sổ từ, avatar, gói sử dụng, nguồn và phần thưởng trước khi nối chức năng mới. WEB-32 kiểm tra lại toàn bộ đường vào trên bản dựng tích hợp.
