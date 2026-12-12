# Lyreo · Từ một câu tiếng Anh đến một lượt luyện nói

**Báo cáo đồ án cuối kỳ CS2028 · AI Product Development: End to End**

Trường Đại học Công nghệ Thông tin và Truyền thông Việt – Hàn (VKU) · Lớp AI Product Development (3) · Học kỳ I, 2026–2027

Giảng viên phụ trách ThS. Lê Thành Công · Nguyễn Văn Rin (23IT231), Hồ Văn Sơn (23IT235), Huỳnh Tuấn Tú (23IT293)

[Video bài học và phát âm](../assets/demos/demo-ai-authoring-pronunciation.mp4) · [Nhật ký AI](ai-usage-log.md) · [Phân tích yêu cầu](chapter-03.md) · [Bảo vệ](defense-guide.md) · [CI của bản báo cáo](https://github.com/nrin31266/lyreo-platform/actions/runs/48912244820)

## Tóm tắt

Khi nghe *We called off the meeting*, người học có thể nhận ra từng từ mà vẫn hiểu sai cả câu. Nếu phần mềm chỉ dịch *called* và *off* riêng lẻ, người học mất cơ hội nhận ra cụm *call off* mang nghĩa hủy. Lyreo giữ câu gốc làm điểm nối giữa nghe, tra nghĩa, chép chính tả và nói nhại. Đây là câu minh họa lấy từ [kiểm thử prompt](../../modules/lesson/src/test/java/com/lyreo/lesson/LessonPromptFactoryTest.java).

Câu hỏi thiết kế xuyên suốt đồ án là **AI được phép đề xuất điều gì và hệ thống phải tự kiểm chứng điều gì?** Khi soạn bài, AI có thể đề xuất chú thích. Khi học, hệ thống cần giữ đúng câu, đúng phiên bản và đúng người sở hữu bản thu. Nhóm trình bày cách phân chia trách nhiệm này qua ba tình huống có thể kiểm tra độc lập trong mã nguồn, kiểm thử và video.

Mốc đối chiếu là [main tại 95da63e](https://github.com/nrin31266/lyreo-platform/tree/95da63ea283f77db4ce1caf1de5ed16e87ccd748) ngày 12/12/2026, đã gồm [PR #67](https://github.com/nrin31266/lyreo-platform/pull/67). Video minh họa luồng Admin. Bằng chứng cho Mobile được ghi riêng. Hai PR [#65](https://github.com/nrin31266/lyreo-platform/pull/65) và [#66](https://github.com/nrin31266/lyreo-platform/pull/66) nằm ngoài mốc này.

## Đối chiếu tiêu chí học phần

Theo bảng 6.1 của đề cương CS2028, đồ án chiếm 70% điểm học phần. Mục 10 quy định trọng số bên trong phần đồ án.

| Tiêu chí | Câu hỏi kiểm chứng | Nơi đối chiếu |
|---|---|---|
| CLO2 · 30% | Vì sao chọn công cụ và ngữ cảnh đó? | [Nhật ký, quy trình và 12 cặp prompt](ai-usage-log.md) |
| CLO2 | Có thể tái tạo đầu vào AI và phát hiện vi phạm không? | [Hai prompt chạy từ Java](ai-usage-log.md#hai-prompt-từ-mã-nguồn), mục 4 |
| CLO3 · 35% | Yêu cầu bắt nguồn từ đâu, điều gì còn là giả định? | [Phân tích, tiêu chí chấp nhận và truy vết](chapter-03.md) |
| CLO3 | Kiến trúc bảo vệ dữ liệu và xử lý lỗi ra sao? | Mục 3–4, [quyết định kiến trúc](../DECISIONS.md) |
| CLO4 · 35% | Luồng nào vận hành được và nhóm kiểm tra ra sao? | Mục 5, [video tổng quan](../assets/demos/demo-platform-walkthrough.mp4), [CI](https://github.com/nrin31266/lyreo-platform/actions/runs/48912244820) |
| CLO4 | Ai thực hiện, ai giải thích và minh chứng ở đâu? | Mục 6, [phân vai và câu hỏi bảo vệ](defense-guide.md) |

## 1. Vấn đề và phạm vi

Người soạn bài cần biến nguồn có sẵn thành nội dung có thể duyệt và sửa. Người học cần biết mình nghe sai ở đâu và nghe lại đúng đoạn đó. Hai nhu cầu dẫn đến một lựa chọn chung là tách **nội dung câu**, **chú thích** và **hoạt động học**. Một câu có thể dùng để nghe mà chưa cần chú thích IPA. Một bản dịch được tạo lại cũng không tự trở thành câu hỏi được phép chấm điểm.

Nhóm chọn luồng soạn bài, xem trước, thử phát âm và luyện tập làm trọng tâm đánh giá. Từ điển, từ vựng, Grammar và TOEIC cho thấy các cách dùng lại dữ liệu trong những ngữ cảnh khác nhau. [Phân tích yêu cầu](chapter-03.md) giải thích thứ tự ưu tiên. Các giả thuyết về hiệu quả học tập cần được kiểm tra với người dùng.

## 2. AI trong phát triển và trong sản phẩm

| Giai đoạn | Đầu ra được đề xuất | Quyết định cần người phụ trách kiểm tra |
|---|---|---|
| Khám phá và đặc tả | Nhóm nhu cầu, dự thảo user story | Tách giả định khỏi quan sát, viết điều kiện bác bỏ được |
| Thiết kế | Ranh giới module, thứ tự bước xử lý | Xác định bên sở hữu dữ liệu và điểm có thể ghi sai sau retry |
| Lập trình | Thay đổi theo phạm vi, ví dụ đầu vào | Đọc diff, đối chiếu quyền truy cập, kiểm tra hành vi khi lỗi |
| Kiểm thử | Ca biên và dữ liệu giả lập | Kiểm tra assertion thực sự quan sát kết quả cần bảo vệ |
| Tài liệu | Sơ đồ, bảng số liệu, hướng dẫn | So commit, trạng thái, log và ảnh với nhận định trong báo cáo |

Trong sản phẩm, [LessonPromptFactory](../../modules/lesson/src/main/java/com/lyreo/lesson/application/build/LessonPromptFactory.java) mô tả sáu tác vụ gồm dịch, phát hiện từ vựng, ngữ pháp, ngắt cụm, gợi ý học và IPA câu. Lời nhắc đánh số câu từ 0 để gắn kết quả với đầu vào. Với *called off*, cần kiểm tra cả cụm từ và nghĩa theo câu. JSON hợp lệ vẫn có thể chứa cách dịch sai. [Nhật ký AI](ai-usage-log.md) trình bày cách phân biệt kiểm tra cấu trúc với đánh giá ngữ nghĩa.

## 3. Thiết kế và triển khai

```mermaid
flowchart LR
  A[Admin Web] --> C[Core Spring Boot]
  M[Mobile] --> C
  C --> P[(PostgreSQL)]
  C --> R[Kho tệp riêng]
  C --> F[FastAPI]
  F --> L[Mô hình cục bộ]
  F --> E[Nhà cung cấp AI]
```

Core gồm [17 module nghiệp vụ](../../modules/) và [7 module kỹ thuật](../../platform/). Core quản lý quyền, nội dung, prompt và trạng thái. FastAPI thực thi tác vụ được giao. PostgreSQL giữ trạng thái công việc để có thể tiếp tục sau gián đoạn. Chi tiết nằm trong [kiến trúc](../ARCHITECTURE.md), [giao thức AI](../architecture/ai-execution.md) và [thiết kế công việc nền](../architecture/background-jobs.md).

### Các lựa chọn và chi phí

Bảng phân tích các phương án đối chiếu dựa trên [ADR](../DECISIONS.md). Đây là đánh giá thiết kế, chưa có phép đo hiệu năng so sánh giữa các phương án.

| Lựa chọn | Lợi ích trong Lyreo | Chi phí và lúc cần xem lại |
|---|---|---|
| Modular Monolith thay cho nhiều microservice nghiệp vụ (D-001) | Giữ giao dịch trong Core, triển khai chung cho nhóm ba người | Phải kiểm tra phụ thuộc. Xem lại khi một miền cần phát hành hoặc mở rộng riêng |
| Core điều phối, Python xử lý AI (D-004, D-015) | Dùng thư viện tiếng nói Python mà vẫn giữ quyết định nghiệp vụ ở Java | Phát sinh lỗi mạng, cần quản lý timeout và hợp đồng |
| Hàng đợi PostgreSQL (D-002–005) | Ghi công việc cùng trạng thái nghiệp vụ, chưa cần vận hành broker | Theo dõi thời gian chờ và tranh chấp trước khi cân nhắc broker |
| Quan hệ và khóa dữ liệu cho ví | Đối soát số dư với giao dịch, phát hiện số dư âm | Phải lập kế hoạch sửa dữ liệu cũ khi siết ràng buộc |
| Flyway và Hibernate validation (D-007) | Đọc được thứ tự thay đổi schema qua SQL | Mỗi lần đổi schema phải kiểm tra đường nâng cấp |
| OIDC và PKCE trên client | Tách đăng nhập khỏi API nghiệp vụ | Core vẫn phải kiểm tra chủ sở hữu trên từng thao tác |
| Định tuyến nhà cung cấp ở Core | Có thể thay đổi cấu hình mà không đưa khóa xuống client | Phải đối chiếu ý nghĩa trường kết quả giữa nhà cung cấp |
| Expo và React Native | Dùng chung luồng học giữa các nền tảng di động | Vẫn phải thử quyền microphone, phát và thu trên thiết bị đích |
| Chấm ở server | Không trao quyền quyết định điểm cho client | Phải xử lý gửi lặp, mất mạng và phiên cũ |
| Ngân hàng câu hỏi duyệt trước | Giữ nguồn câu hỏi tách biệt với gợi ý của mô hình | Cần công sức biên tập và kiểm tra độ phủ |

### Một lượt soạn và thử bài

```mermaid
sequenceDiagram
  actor A as Người soạn
  participant C as Core
  participant D as PostgreSQL
  participant F as FastAPI
  A->>C: Chọn nguồn và hoạt động
  C->>D: Lưu bản nháp và công việc
  C->>D: Nhận quyền xử lý có thời hạn
  opt Cần xử lý tiếng nói hoặc chú thích
    C->>F: Gửi tác vụ theo kế hoạch
    F-->>C: Trả kết quả từng tác vụ
  end
  C->>D: Kiểm tra quyền ghi và lưu checkpoint
  A->>C: Xem trước và chọn câu thử
  C->>D: Gắn lượt thử với chủ sở hữu và phiên bản
  C->>F: Yêu cầu đánh giá phát âm
  F-->>C: Kết quả đánh giá
  A->>C: Đọc kết quả của lượt thử
```

Sơ đồ lược bỏ các lần đọc trạng thái. Khi văn bản không có hoạt động âm thanh, [bộ lập kế hoạch](../../modules/lesson/src/main/java/com/lyreo/lesson/application/build/LessonBuildPlanner.java) có thể bỏ qua tổng hợp giọng nói và căn thời gian. Cùng nguồn văn bản nhưng bật Shadowing sẽ thay đổi các bước cần chạy.

```mermaid
stateDiagram-v2
  [*] --> QUEUED
  QUEUED --> RUNNING
  RUNNING --> RETRY_WAIT
  RETRY_WAIT --> RUNNING
  RUNNING --> CANCEL_REQUESTED
  CANCEL_REQUESTED --> CANCELLED
  RUNNING --> SUCCEEDED
  RUNNING --> FAILED
```

Đây là các nhánh tiêu biểu. Worker có thể tính xong khi quyền xử lý đã hết hạn. Vì vậy, kiểm tra quyền khi nhận công việc chưa đủ. Trước khi ghi kết quả cần kiểm tra lại quyền ghi và đầu vào còn hiệu lực. SSE báo thay đổi để giao diện đọc lại trạng thái lưu trong cơ sở dữ liệu.

### Dữ liệu của một lượt luyện nói

```mermaid
erDiagram
  app_user ||--o{ learner_pronunciation_attempt : owns
  lesson ||--o{ learner_pronunciation_attempt : references
  lesson_activity ||--o{ learner_pronunciation_attempt : scopes
  lesson_sentence ||--o{ learner_pronunciation_attempt : anchors
  background_job |o--o| learner_pronunciation_attempt : processes
  learner_pronunciation_attempt {
    uuid id PK
    uuid learner_id FK
    uuid idempotency_key
    bigint revision
    uuid job_id FK
    jsonb result_json
  }
```

Trích từ [Flyway V010](../../apps/core-service/src/main/resources/db/migration/V010__learner_platform_core.sql). Cặp `(learner_id, idempotency_key)` là duy nhất. Nếu kết nối ngắt sau khi đã gửi bản thu, dùng lại khóa cho cùng yêu cầu giúp nhận diện lần gửi lặp. Khóa này khác `revision`, trường dùng để xác định phiên bản bài. [Kiểm thử Mobile](../../apps/mobile/src/features/lessons/__tests__/lesson-shadowing.test.tsx) có cả tình huống giữ khóa khi thử lại và nhận lỗi phiên bản cũ.

## 4. Phản biện và kiểm chứng

### Một trường dữ liệu, hai chính sách

[FR-LSN-006A](../requirements/lesson.md) cho phép Admin tạo lượt thử xem chi tiết từ nhà cung cấp. Nếu áp dụng cùng cách hiển thị cho người học, dữ liệu kỹ thuật có thể đi theo kết quả cá nhân. Nếu chỉ ẩn trên giao diện, dữ liệu vẫn có thể tồn tại trong cơ sở dữ liệu.

1. [LearnerShadowingIT](../../modules/speech-assessment/src/test/java/com/lyreo/speechassessment/LearnerShadowingIT.java) đưa vào kết quả giả lập có điểm tổng 92 và trường `providerRaw`.
2. [Handler](../../modules/speech-assessment/src/main/java/com/lyreo/speechassessment/application/LearnerPronunciationJobHandler.java) gọi [sanitizeResult](../../modules/speech-assessment/src/main/java/com/lyreo/speechassessment/application/LearnerPronunciationAttempts.java) trước khi lưu. Bước dựng kết quả cho người học cũng áp dụng bộ lọc.
3. Kiểm thử đọc cả `scoredView.result()` lẫn `storedDetail`. Truy vấn SQL kiểm tra trực tiếp `lesson_practice_attempt.detail_json`. Đây là bản ghi luyện tập, khác cột `learner_pronunciation_attempt.result_json` trong sơ đồ. Không nên dùng assertion này để kết luận đã kiểm tra mọi nơi lưu dữ liệu.
4. Phạm vi bảo đảm là trường cấp cao nhất trong ca kiểm thử. Nếu nhà cung cấp đổi tên hoặc lồng dữ liệu sâu hơn, cần đánh giá lại bộ lọc. [AdminPronunciationIT](../../apps/core-service/src/test/java/com/lyreo/database/AdminPronunciationIT.java) kiểm tra quyền chủ sở hữu, phiên bản và thời hạn ở luồng Admin.

### Từ đề xuất đến bằng chứng

Bảng ghi nhận thay đổi trong quá trình phát triển có AI hỗ trợ. Git xác nhận nội dung sửa. Tác giả của từng dòng do AI gợi ý không thể suy ra chỉ từ commit.

| Tình huống và cách phát hiện | Quyết định sửa và cách kiểm tra | Điều cần lưu ý |
|---|---|---|
| Số dư đã đưa về 0 có thể vẫn lệch sổ giao dịch | Đọc [V020](../../apps/core-service/src/main/resources/db/migration/V020__pr47_integrity_hardening.sql) cùng [V021](../../apps/core-service/src/main/resources/db/migration/V021__reconcile_wallets_and_seed_lesson_audio.sql). Đối chiếu giao dịch bù tại [ab64f9a](https://github.com/nrin31266/lyreo-platform/commit/ab64f9a) | Kiểm tra số dư riêng lẻ chưa chứng minh khớp sổ |
| Dữ liệu mẫu có bài học nhưng thiếu điều kiện phát audio | Kiểm tra phần seed trong V021 và [bài kiểm thử nạp seed hai lần](../../apps/core-service/src/test/java/com/lyreo/database/LearnerPlatformIntegrationIT.java) | Kiểm thử fixture không chứng minh mọi tệp ngoài hệ thống tồn tại |
| Điều hướng và phiên đăng nhập có nhiều đường quay lại | Đọc các thay đổi sau review tại [cb953ba](https://github.com/nrin31266/lyreo-platform/commit/cb953ba), kiểm tra màn hình đích sau đổi phiên | Cần thử cả khởi động lại |
| Phát âm từ điển và trạng thái giao diện lệch nhau | Đối chiếu [4e7324f](https://github.com/nrin31266/lyreo-platform/commit/4e7324f) với [kiểm thử phát âm](../../apps/mobile/src/features/lexicon/__tests__/pronunciation-playback.test.tsx) | Mô phỏng phát không đo chất lượng âm thanh |
| Luyện từ và cập nhật lịch ôn dễ bị gộp | So [9c04497](https://github.com/nrin31266/lyreo-platform/commit/9c04497) và [5124276](https://github.com/nrin31266/lyreo-platform/commit/5124276) với [kiểm thử sáu chế độ](../../modules/vocabulary/src/test/java/com/lyreo/vocabulary/VocabularyStudyIT.java) | Gửi lại cùng lượt phải giữ nguyên hiệu ứng |
| Tua bài nghe cần đọc một phần tệp | Rà soát xử lý luồng tại [5124276](https://github.com/nrin31266/lyreo-platform/commit/5124276) và [kiểm thử Range cho bài học](../../modules/lesson/src/test/java/com/lyreo/lesson/LearnerLessonPracticeIT.java) | Test bài học không thay cho đo tải TOEIC |
| Chép đúng tiền tố nhưng thừa từ cuối | [Matcher](../../modules/lesson/src/main/java/com/lyreo/lesson/domain/practice/DictationProgressiveMatcher.java) và [ca từ thừa](../../modules/lesson/src/test/java/com/lyreo/lesson/DictationProgressiveMatcherTest.java) phân biệt khớp một phần và hoàn tất | Chuẩn hóa dấu câu không được nuốt từ thừa |
| Quảng cáo làm lệch mốc câu | Xem thay đổi cầu nối iframe và [test media](../../apps/mobile/src/test/media-components.test.tsx) tại [5a812ad](https://github.com/nrin31266/lyreo-platform/commit/5a812ad) | Kiểm tra lại khi player bên ngoài thay đổi |
| Con trỏ karaoke cập nhật thường xuyên | Thu hẹp phần giao diện theo dõi con trỏ tại [e6c0ee9](https://github.com/nrin31266/lyreo-platform/commit/e6c0ee9) | Chưa đo FPS trước và sau |
| Lượt thu thứ hai nhận trạng thái cũ | [Test media](../../apps/mobile/src/test/media-components.test.tsx) mô phỏng `isRecording=false` và thời lượng cũ ngay khi bắt đầu lượt mới | Phải thử thêm trên thiết bị thật |

### Khi chính báo cáo cần được kiểm chứng

Bản [trước khi rà soát](https://github.com/nrin31266/lyreo-platform/blob/95da63e/docs/coursework/final-report.md) mô tả `PENDING → CLAIMED` và gắn nhãn “đã tối ưu & kiểm chứng” cho prompt. Đối chiếu với giao thức job và hai phương thức trong [LessonPromptFactoryTest](../../modules/lesson/src/test/java/com/lyreo/lesson/LessonPromptFactoryTest.java) dẫn đến hai sửa đổi. Sơ đồ dùng tên trạng thái thật. Phần đánh giá phân biệt kiểm tra chuỗi trong prompt với kiểm tra đầu ra mô hình. Đây cũng là cách nhóm rà soát một bản thảo do công cụ AI hỗ trợ tổng hợp.


## 5. Kết quả và cách kiểm tra lại

| Từ bản xem trước đến lượt thử | Kết quả quan sát |
|---|---|
| ![Xem trước câu và chú thích](../assets/screenshots/04a-learner-preview.png) | ![Kết quả một lần thử phát âm của Admin](../assets/screenshots/04b-pronunciation-scored.png) |

Điểm trong ảnh thuộc một lượt thử. Để đánh giá độ tin cậy của công cụ chấm, cần nhiều bản thu có đánh giá độc lập từ người có chuyên môn. [Video soạn bài](../assets/demos/demo-ai-authoring-pronunciation.mp4) cho thấy thao tác, còn [kiểm thử Shadowing Mobile](../../apps/mobile/src/features/lessons/__tests__/lesson-shadowing.test.tsx) kiểm tra một giao diện khác.

### Kết quả theo phiên bản

[GitHub Actions 48912244820](https://github.com/nrin31266/lyreo-platform/actions/runs/48912244820) trên `95da63e` ghi nhận bốn job thành công. Tổng cộng **1.764 ca đạt, 8 ca bỏ qua** theo các dòng tổng kết. Không cộng số bộ kiểm thử, tác vụ build hay kiểm tra kiểu vào số ca.

| Job | Lệnh trong [workflow](../../.github/workflows/ci.yml) | Đạt | Bỏ qua |
|---|---|---:|---:|
| repository-policy | `make validate`, `make test-tooling` | 60 | 0 |
| java | `make verify-java` | 682 | 0 |
| python | `make test-ai` | 88 | 6 |
| python | `make test-data-import` | 152 | 2 |
| frontend | `make test-frontend` · Admin | 328 | 0 |
| frontend | Mobile Jest | 229 | 0 |
| frontend | Mobile logic | 225 | 0 |

Với Java, cộng các dòng tổng kết theo module và giai đoạn, bỏ các dòng theo lớp có `-- in` để tránh đếm hai lần. Frontend còn chạy `make typecheck` và `make build-web`. Có thể đọc lại log bằng `gh run view 48912244820 --log` khi GitHub còn lưu bản ghi.

[Nhật ký local](ai-usage-log.md) cùng ngày ghi 1.769 ca đạt, gồm 92 AI, 154 importer và 228 Mobile Jest. So với local, CI có ít hơn 4 ca AI, 2 ca importer đạt và nhiều hơn 1 ca Jest đạt. Không suy diễn nguyên nhân bỏ qua từ màu xanh của pipeline.

### Tái lập và vận hành

Theo [hướng dẫn phát triển](../DEVELOPMENT.md), chuẩn bị môi trường cục bộ, dùng `make init-env` và `make setup` theo điều kiện của máy. Đối chiếu [hướng dẫn kiểm thử](../TESTING.md) trước khi chạy `make check`. Mở [Admin](../../apps/admin-web/README.md) với tài khoản đúng quyền. Chọn bài đã chuẩn bị, kiểm tra trạng thái job và câu trước khi thu thử. Nếu nhà cung cấp không sẵn sàng, trình bày bản ghi đã lưu và nêu rõ bước chưa chạy trực tiếp. [Cấu hình Docker](../../infra/docker/README.md) mô tả cách đóng gói. Nhóm chưa dùng kết quả CI để kết luận về tải production.

## 6. Phân công và phối hợp

| Thành viên | Sản phẩm bàn giao có thể kiểm tra | Điểm phối hợp và nội dung bảo vệ |
|---|---|---|
| Nguyễn Văn Rin · 23IT231 | Luồng luyện tập, backend và tích hợp Shadowing tại [5124276](https://github.com/nrin31266/lyreo-platform/commit/5124276), [e6c0ee9](https://github.com/nrin31266/lyreo-platform/commit/e6c0ee9), [5a812ad](https://github.com/nrin31266/lyreo-platform/commit/5a812ad) | Giải thích ranh giới Core và AI, cách kiểm tra quyền, dữ liệu trả về và lưu trữ |
| Hồ Văn Sơn · 23IT235 | Tra từ [b1c6b17](https://github.com/nrin31266/lyreo-platform/commit/b1c6b17), phát âm và phản hồi review [4e7324f](https://github.com/nrin31266/lyreo-platform/commit/4e7324f), flashcard [d5a713a](https://github.com/nrin31266/lyreo-platform/commit/d5a713a), [9c04497](https://github.com/nrin31266/lyreo-platform/commit/9c04497), Guess Word [6eef3f2](https://github.com/nrin31266/lyreo-platform/commit/6eef3f2) | Từ câu sang tra từ, lưu nghĩa và ôn. Giải thích xử lý khi phát âm hoặc thao tác thử lại gặp lỗi |
| Huỳnh Tuấn Tú · 23IT293 | Điều hướng [06437e1](https://github.com/nrin31266/lyreo-platform/commit/06437e1), thư viện bài học, karaoke và chép chính tả [794dbed](https://github.com/nrin31266/lyreo-platform/commit/794dbed) trong [PR #55](https://github.com/nrin31266/lyreo-platform/pull/55) | Dẫn luồng chọn bài và chép câu. Giải thích liên hệ giữa tiến độ nghe và kết quả server |

Một ví dụ phối hợp là luồng bài học Mobile. Thư viện và chép chính tả của Tú cung cấp điểm vào, thay đổi matcher và transport của Rin xử lý tiến độ. Khi người học cần tra thêm, phần từ điển của Sơn phục vụ nhu cầu tra và phát âm. Lịch sử sửa sau review cho thấy nội dung được chỉnh. Không dùng số commit để suy ra tỷ lệ công sức hoặc tự gán người duyệt. [Kịch bản bảo vệ](defense-guide.md) phân vai để từng người giải thích cả quyết định và giới hạn của phần mình.

## 7. Trách nhiệm, giới hạn và kết luận

Không đưa khóa dịch vụ, bản thu cá nhân hoặc payload riêng vào prompt, ảnh và log công khai. Chỉ dùng dữ liệu minh họa được phép sử dụng. Khi AI gợi ý một cách hiểu, người soạn cần kiểm tra ngữ cảnh trước khi phát hành. Khi AI hỗ trợ viết code, người phụ trách cần xác định trường hợp nào làm giải pháp sai và kiểm tra nó.

Kết quả có thể trình diễn là một chuỗi từ chọn nguồn, duyệt câu đến nhận phản hồi phát âm. Kết quả có thể kiểm tra bằng phần mềm gồm điều kiện lập kế hoạch, cách xử lý đầu vào bất thường và ranh giới dữ liệu. Câu hỏi còn mở là người học có nhận ra và dùng lại *call off* trong một câu mới hay không. [Kế hoạch đánh giá](chapter-03.md) đề xuất cách đo, cùng các [quyết định còn mở](../requirements/open-questions.md).

## Tài liệu đối chiếu

- VKU, *AI Product Development: End to End*, CS2028, đề cương tiếng Anh, bảng 6.1 và mục 10, bảng tiêu chí đồ án.
- [PRD](../product/prd.md), [hồ sơ khám phá](../product/discovery.md), [thiết kế Lesson Build](../features/lesson-build.md) và [yêu cầu phi chức năng](../requirements/non-functional.md).
- [Spring Modulith · Verifying Application Module Structure](https://docs.spring.io/spring-modulith/reference/verification.html) và [kiểm thử kiến trúc của Lyreo](../../apps/core-service/src/test/java/com/lyreo/ArchitectureTest.java).
