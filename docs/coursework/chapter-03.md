# Chương 3 · Từ nhu cầu đến phép kiểm chứng

[Trở về báo cáo](final-report.md) · [Nhật ký AI](ai-usage-log.md) · [Yêu cầu theo miền](../README.md)

Chương này giải thích cách phân tích yêu cầu cho bản `95da63e`. Mã định danh dẫn về đặc tả được dự án quản lý. Bảng truy vết ở cuối chương chỉ rõ phần nào trong mỗi yêu cầu có bằng chứng.

## 3.1 Khám phá vấn đề

**Một nút lùi mười giây có thể quá dài cho một từ bị bỏ lỡ.** Trong [bài viết D2](https://www.reddit.com/r/languagelearning/comments/gmkggi/anyone_regularly_do_dictation_here/), người học muốn nghe một câu hoặc vài từ, nhưng mỗi lần lùi video phải nghe lại cả khoảng mười giây. [D1](https://www.reddit.com/r/languagelearning/comments/a8q10f/transcription_technique_pause_and_go_or_all_at/) lại cho thấy có người muốn nghe cả đoạn trước rồi mới quay lại chỗ trống. Hai cách học này cần hai phạm vi phát lại.

Ngày 13/12/2026, nhóm dùng Agent Reach sàng lọc 16 bài đăng và phân tích chín bài có mô tả trải nghiệm trực tiếp. [Bảng nguồn E1–E5, D1–D4](../product/discovery.md#khảo-sát-trải-nghiệm-học-nghe-qua-bài-viết-công-khai) ghi cách chọn, lý do loại và câu hỏi kiểm chứng. Đây là đối chiếu sau triển khai, không phải phỏng vấn người đã sử dụng Lyreo.

| Quan sát | Quyết định cần đánh giá | Cách kiểm tra phần mềm và phần còn phải quan sát |
|---|---|---|
| E1, D2 · Lặp câu, khó tua đúng đoạn | Cho phát lại câu và vẫn giữ luồng nghe toàn bài | [Test media](../../apps/mobile/src/test/media-components.test.tsx) kiểm tra giới hạn phát. Đo thêm số lần phải chỉnh tay |
| E2, E4, D4 · Phụ đề giúp hiểu nhưng có người muốn thử nghe trước | Tách gợi ý tiền tố khỏi xem cả câu | [Test Dictation](../../apps/mobile/src/test/lesson-dictation.test.tsx) kiểm tra hiện gợi ý trước khi mở đáp án. Đo lại bằng câu mới |
| E3, E5 · Giao tiếp tốt vẫn có thể gặp khó với lời phim | Giữ cùng nguồn khi so hai kiểu gợi ý | Tách lỗi bản lời máy tạo khỏi lỗi nghe của học viên bằng cách duyệt câu tham chiếu trước |

Ví dụ xuyên suốt là *We called off the meeting*. Thiếu *off* có thể làm mất nghĩa hủy cuộc họp. [Phép đo nhận dạng](ai-usage-log.md#nhận-dạng-tiếng-nói-trên-48-mẫu-tổng-hợp) còn ghi nhận một trường hợp hệ thống nghe nhầm *called* thành *coiled*. Nếu dùng thẳng câu đó làm đáp án, lỗi có thể nằm ở dữ liệu tham chiếu trước khi người học bắt đầu.

| Người liên quan | Mục tiêu | Xung đột cần xử lý |
|---|---|---|
| Người học tự luyện | Nhận gợi ý vừa đủ, giữ riêng bản thu | Càng hiển thị nhiều dữ liệu càng dễ lộ đáp án hoặc dữ liệu cá nhân |
| Người biên soạn | Sửa một câu mà giữ phần đã duyệt | Tạo lại toàn bài có thể ghi đè chỉnh sửa |
| Người vận hành | Tìm được bước lỗi, kiểm soát chi phí | Ghi mọi payload để debug có thể làm lộ nội dung riêng |
| Nhóm phát triển | Tái tạo lỗi khi nhà cung cấp không sẵn sàng | Fixture xác nhận logic ứng dụng nhưng không đo độ chính xác dịch vụ |

Các nhu cầu biên soạn và vận hành lấy từ [PRD](../product/prd.md) và quy trình phần mềm. Mẫu khảo sát công khai chỉ hỗ trợ phân tích việc nghe và chép lời, chưa xác nhận các nhu cầu của Admin.

## 3.2 PRD và ưu tiên

Ưu tiên dưới đây phục vụ buổi bảo vệ, không thay đổi lộ trình sản phẩm.

| Mức MoSCoW | Phạm vi | Cơ sở |
|---|---|---|
| Must | Chọn nguồn, duyệt câu, nghe, chép và thử phát âm | Chứng minh chuỗi tạo nội dung và nhận phản hồi |
| Should | Tra từ đúng nghĩa và lưu ngữ cảnh | Giúp người học quay lại cụm chưa hiểu |
| Could | Minh họa thêm Grammar hoặc TOEIC | Giải thích khác biệt giữa gợi ý và ngân hàng câu hỏi |
| Won’t trong buổi demo | Đánh giá hiệu quả học tập dài hạn, tải production | Cần dữ liệu quan sát riêng |

Hành trình cần quan sát đi từ chọn bài đến nghe, chép, nghe lại đoạn sai, tra cụm và nói nhại. Nếu microphone bị từ chối, người học vẫn có thể tiếp tục nghe. Nếu phần chú thích chưa tạo được, người biên soạn cần biết phần nội dung nào đã lưu và phần nào còn thiếu.

## 3.3 Từ yêu cầu mơ hồ đến điều kiện bác bỏ

| Bản nháp minh họa | Vấn đề khi nghiệm thu | Phát biểu kiểm tra được |
|---|---|---|
| “AI xử lý toàn bộ bài” | Không xác định tác vụ thừa | Với văn bản không cần âm thanh, kế hoạch không có TTS hay alignment |
| “Chấm chính xác” | Không có ví dụ phản chứng | Thêm một từ sau câu đúng phải ngăn kết luận khớp hoàn toàn |
| “Cho xem kết quả phát âm” | Thiếu chủ thể và đối tượng | Tài khoản khác không đọc được lượt thử của người tạo |
| “Tự động sửa lỗi” | Có thể ghi đè dữ liệu đã duyệt | Worker mất quyền ghi không được lưu checkpoint cũ |
| “Lưu từ đã học” | Một từ có thể có nhiều nghĩa | Hai nghĩa khác nhau của cùng mục từ vẫn phân biệt được sau khi lưu |

[Quy tắc phi chức năng](../requirements/non-functional.md) bổ sung những điều khó thấy trên màn hình. Ví dụ, ảnh chụp có thể chứng minh một tài khoản xem được điểm. NFR-SEC-003 đòi hỏi kiểm tra cả trường hợp tài khoản khác yêu cầu cùng tài nguyên. NFR-OPS-001 đòi hỏi xem kết quả khi tác vụ bị gián đoạn.

## 3.4 User story và tiêu chí chấp nhận

**US-LSN-002 · Người học muốn nghe và chép câu để biết mình cần nghe lại ở đâu.** Tách thao tác kiểm tra tiến độ khỏi nộp kết quả. Khi kiểm tra tiến độ, một gợi ý có thể giúp nghe tiếp. Khi nộp, Core kiểm tra câu thuộc bài và quyết định kết quả theo [AC-LSN-003 và AC-LSN-004](../requirements/lesson.md).

| Dữ kiện trên câu ví dụ | Thao tác | Điều cần quan sát |
|---|---|---|
| Bắt đầu chép | Kiểm tra khi ô còn trống | Có gợi ý đầu, phần sau vẫn bị che |
| Đã nhập *We called the meeting* | Kiểm tra tiền tố | Dừng ở chỗ thiếu *off*, không công nhận cả câu |
| Đã nhập *We called off the meeting today* | Kiểm tra câu | Phát hiện từ thừa dù mọi từ đầu đều khớp |
| Câu thuộc bài khác | Gửi kết quả | Từ chối thao tác, không nhận điểm do client đưa lên |

Các câu trên là bộ ví dụ để giải thích quy tắc. Dữ liệu và assertion chạy tự động nằm trong các test liên kết bên dưới. Với US-LSN-003, cần kiểm tra thêm ai sở hữu bản thu và điều gì xảy ra nếu kết quả về sau khi hủy.

## 3.5 Đặc tả tính năng và truy vết

Các hàng cùng miền dùng chung đặc tả [Lesson](../requirements/lesson.md), [Lexicon và Vocabulary](../requirements/lexicon-vocabulary.md), [Grammar và TOEIC](../requirements/grammar-toeic.md) hoặc [NFR](../requirements/non-functional.md). Cột cuối là cách kiểm tra khi bảo vệ. Những hàng lỗi và quyền truy cập nên mở assertion thay vì gây lỗi trên dữ liệu người dùng.

| Yêu cầu | Quyết định thiết kế và điểm kiểm tra trong mã | Bằng chứng và thao tác đối chiếu |
|---|---|---|
| AC-LSN-002 | [Planner](../../modules/lesson/src/main/java/com/lyreo/lesson/application/build/LessonBuildPlanner.java) chọn bước theo hoạt động | [PlannerTest](../../modules/lesson/src/test/java/com/lyreo/lesson/LessonBuildPlannerTest.java) · so văn bản thường và Shadowing |
| FR-LSN-007 | [Authoring](../../modules/lesson/src/main/java/com/lyreo/lesson/application/authoring/LessonAuthoringService.java) phân biệt nguồn phụ đề | [AuthoringIT](../../apps/core-service/src/test/java/com/lyreo/database/LessonAuthoringIT.java) · tìm trường hợp phụ đề tự động cần duyệt |
| NFR-OPS-001 | [Checkpoint](../features/lesson-build.md) bảo vệ nội dung đã xử lý | [AuthoringIT](../../apps/core-service/src/test/java/com/lyreo/database/LessonAuthoringIT.java) · tìm `contentCheckpointsSurviveIpaFailureAndRetryOnlyMissingFeatures` |
| FR-LSN-003 | [Dịch vụ bài học](../../modules/lesson/src/main/java/com/lyreo/lesson/application/practice/LearnerLessonService.java) và phát đoạn audio | [PracticeIT](../../modules/lesson/src/test/java/com/lyreo/lesson/LearnerLessonPracticeIT.java) · xem yêu cầu Range |
| FR-LSN-005 | [Matcher](../../modules/lesson/src/main/java/com/lyreo/lesson/domain/practice/DictationProgressiveMatcher.java) dừng khi sai | [MatcherTest](../../modules/lesson/src/test/java/com/lyreo/lesson/DictationProgressiveMatcherTest.java) · đối chiếu từ thừa |
| US-LSN-002 | [Practice](../../modules/lesson/src/main/java/com/lyreo/lesson/application/practice/LessonPracticeService.java) kiểm soát tiết lộ câu | [PracticeIT](../../modules/lesson/src/test/java/com/lyreo/lesson/LearnerLessonPracticeIT.java) · đối chiếu trước và sau khi khớp |
| FR-LSN-006A | Lượt Admin gắn người tạo và revision | [AdminPronunciationIT](../../apps/core-service/src/test/java/com/lyreo/database/AdminPronunciationIT.java) · so quyền truy cập và thời hạn với [ảnh](../assets/screenshots/04b-pronunciation-scored.png) |
| NFR-SEC-003 | [Lọc kết quả Learner](../../modules/speech-assessment/src/main/java/com/lyreo/speechassessment/application/LearnerPronunciationAttempts.java) | [ShadowingIT](../../modules/speech-assessment/src/test/java/com/lyreo/speechassessment/LearnerShadowingIT.java) · kiểm tra cả trường lưu và trả về |
| AC-LSN-006 | [Job chấm](../../modules/speech-assessment/src/main/java/com/lyreo/speechassessment/application/LearnerPronunciationJobHandler.java) xử lý vòng đời lượt thu | [ShadowingIT](../../modules/speech-assessment/src/test/java/com/lyreo/speechassessment/LearnerShadowingIT.java) · mở nhánh hủy và kiểm tra chủ sở hữu |
| BR-GRM-002 | [Prompt ngữ pháp](../../modules/lesson/src/main/java/com/lyreo/lesson/application/build/LessonPromptFactory.java) tách chú thích khỏi câu hỏi | [PromptTest](../../modules/lesson/src/test/java/com/lyreo/lesson/LessonPromptFactoryTest.java) · tìm chỉ dẫn Grammar Bank |
| FR-VOC-001 | [Khóa lưu](../../modules/vocabulary/src/main/java/com/lyreo/vocabulary/domain/SavedVocabularyKeys.java) giữ tham chiếu nghĩa | [CollectionIT](../../modules/vocabulary/src/test/java/com/lyreo/vocabulary/SavedVocabularyCollectionIT.java) · so hai nghĩa và hai tài khoản |
| BR-ASM-001 | Phiên luyện lưu phiên bản để xử lý nộp lặp | [GrammarToeicPracticeIT](../../modules/toeic/src/test/java/com/lyreo/toeic/GrammarToeicPracticeIT.java) · tìm `sessionResumeLookupStaleRevisionExpiredAndConcurrentSubmitIdempotency` |

<a id="36-đo-giá-trị-học-tập"></a>
## 3.6 Đo giá trị học tập và bằng chứng hành trình thực tế

**Chuẩn bị thực chứng người học và độ bền AI.** Để đưa việc kiểm chứng từ mức đặc tả ra thử nghiệm thực tế, nhóm đã hoàn thiện sẵn ba công cụ và bằng chứng nền:
- **Thử nghiệm khả dụng Mobile:** Quy trình 4 tác vụ (nghe & phát lại câu, Dictation gợi ý tiền tố, Shadowing thu âm + thử lại, tra & lưu nghĩa) cùng thang UMUX-Lite tại [usability-pilot-protocol.md](evidence/usability-pilot-protocol.md) và [usability_pilot_app.html](../../tools/research/usability_pilot_app.html).
- **Hành trình thiết bị & xuyên stack thật:** Toàn bộ chuỗi thao tác Mobile được ghi lại qua [video walkthrough Android Emulator](../assets/demos/demo-mobile-learning-journey.mp4) và kiểm chứng đầu-cuối 6 bước trên stack sống tại [fullstack-e2e-smoke.json](evidence/fullstack-e2e-smoke.json).
- **Độ bền giọng nói & tiếng ồn:** Phép đo 192 lượt trong [evaluation.md](evaluation.md#3-độ-bền-nhận-dạng-tiếng-nói-dưới-nhiễu-nền-và-tốc-độ-nói-192-lượt) chứng minh WER tăng từ 2,87% (âm sạch) lên 34,43% (SNR 10 dB) và 56,97% (SNR 5 dB), cung cấp cơ sở định lượng cho quy tắc kiểm duyệt transcript và cơ chế *"Lượt chấm chưa bị trừ"*.

**Thiết kế đo lường hiệu quả dài hạn.** Mời người học đồng ý tham gia, dùng hai nhóm câu có độ khó tương đương và đổi thứ tự giữa người tham gia (gợi ý theo tiền tố so với xem cả câu), giữ nguyên số lượt nghe, rồi kiểm tra hiểu lại cụm từ trong một câu mới sau một ngày để tách việc hiểu nghĩa khỏi trí nhớ nguyên văn.

| Chỉ số đề xuất | Cách đo | Dấu hiệu cần xem lại thiết kế |
|---|---|---|
| Hiểu lại cụm trong câu mới | Số nghĩa đúng theo đáp án duyệt trước chia số câu mới đã trả lời | Hoàn tất nhanh hơn nhưng hiểu sai nhiều hơn |
| Phụ thuộc vào hiện đáp án | Số câu mở đáp án trước khi khớp chia số câu bắt đầu | Tỷ lệ cao kèm phản hồi gợi ý không đủ |
| Độ trễ phản hồi | Phân vị 95 từ lúc gửi đến khi thấy phản hồi, tách theo thiết bị và mạng | Độ trễ tăng kèm nhiều lần gửi lại |
| Độ tin cậy khi tạo bài | Số job kết thúc thành công chia số job đã kết thúc, báo riêng hủy và retry | Nhiều lần chạy lại toàn bài khi chỉ một bước lỗi |

Ghi riêng số người bỏ dở và trường hợp không quay lại. Không thu bản ghi âm nếu chỉ đánh giá đọc hiểu. Các ngưỡng vận hành sẽ chốt sau khi thu đủ dữ liệu nền từ pilot, theo [danh sách câu hỏi mở](../requirements/open-questions.md).
