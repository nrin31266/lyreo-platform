# Lyreo · Từ một câu tiếng Anh đến một lượt luyện nói

**Báo cáo đồ án cuối kỳ CS2028 · AI Product Development: End to End**

Trường Đại học Công nghệ Thông tin và Truyền thông Việt – Hàn (VKU) · Lớp AI Product Development (3) · Học kỳ I, 2026–2027

Giảng viên phụ trách ThS. Lê Thành Công · Nguyễn Văn Rin (23IT231), Hồ Văn Sơn (23IT235), Huỳnh Tuấn Tú (23IT293)

[Video bài học và phát âm](../assets/demos/demo-ai-authoring-pronunciation.mp4) · [Nhật ký AI](ai-usage-log.md) · [Đối chứng dịch và đo tải](evaluation.md) · [Phân tích yêu cầu](chapter-03.md) · [Bảo vệ](defense-guide.md) · [CI của bản báo cáo](https://github.com/nrin31266/lyreo-platform/actions/runs/48912244820)

## Tóm tắt

Khi nghe *We called off the meeting*, người học có thể nhận ra từng từ mà vẫn hiểu sai cả câu. Nếu phần mềm chỉ dịch *called* và *off* riêng lẻ, người học mất cơ hội nhận ra cụm *call off* mang nghĩa hủy. Lyreo giữ câu gốc làm điểm nối giữa nghe, tra nghĩa, chép chính tả và nói nhại. Câu này có trong [kiểm thử prompt](../../modules/lesson/src/test/java/com/lyreo/lesson/LessonPromptFactoryTest.java). Trong [lần chạy nhận dạng tiếng nói](ai-usage-log.md#nhận-dạng-tiếng-nói-trên-48-mẫu-tổng-hợp), một trong bốn bản tổng hợp của chính câu đó được nhận dạng thành *We coiled off the meeting*. Nếu người soạn không nghe lại, ngay cả phép so khớp hoàn hảo cũng có thể chấm theo một đáp án sai.

**AI có thể đề xuất nội dung. Ai chịu trách nhiệm khi câu trả lời đúng định dạng nhưng sai nghĩa?** Trong [phép thử dịch câu ngày 13/12](ai-usage-log.md#đối-chứng-prompt-dịch-câu), mô hình giữ nguyên tên Minh và số lượng ba, nhưng dịch *apples* thành *chuối*. Lỗi này qua được phép kiểm tra định dạng. Người soạn cần đối chiếu câu gốc trước khi duyệt.

Báo cáo theo dấu ba quyết định có thể kiểm tra độc lập. Khi tạo bài, hệ thống phải gắn kết quả vào đúng câu, kể cả sau khi thử lại. Khi người học chép câu, server xác định phần đã khớp. Khi người học gửi bản thu, hệ thống kiểm soát ai được xem và trường dữ liệu nào được lưu.

Mốc đối chiếu là [main tại 95da63e](https://github.com/nrin31266/lyreo-platform/tree/95da63ea283f77db4ce1caf1de5ed16e87ccd748) ngày 12/12/2026, đã gồm [PR #67](https://github.com/nrin31266/lyreo-platform/pull/67). Video minh họa luồng Admin. Bằng chứng cho Mobile được ghi riêng. Các PR [#65](https://github.com/nrin31266/lyreo-platform/pull/65), [#66](https://github.com/nrin31266/lyreo-platform/pull/66) và [#69](https://github.com/nrin31266/lyreo-platform/pull/69) nằm ngoài mốc này. Phép thử ngày 13/12 bổ sung minh chứng học thuật trên cùng mã ứng dụng, không thay đổi bản triển khai.

## Đối chiếu tiêu chí học phần

Theo bảng 6.1 của đề cương CS2028, đồ án chiếm 70% điểm học phần. Mục 10 quy định trọng số bên trong phần đồ án.

| Tiêu chí | Câu hỏi kiểm chứng | Nơi đối chiếu |
|---|---|---|
| CLO2 · 30% | Vì sao chọn công cụ và ngữ cảnh đó? | [Trao đổi gốc từ Antigravity, Codex và Claude Code](ai-usage-log.md#trích-đoạn-trao-đổi-trong-quá-trình-phát-triển) |
| CLO2 | Cải tiến prompt đã giúp gì, còn sai ở đâu? | [Đầu ra và mã tái lập](ai-usage-log.md#đối-chứng-prompt-dịch-câu), [thay đổi có lịch sử Git](ai-usage-log.md#một-thay-đổi-prompt-có-lịch-sử-git) |
| CLO3 · 35% | Yêu cầu bắt nguồn từ đâu, điều gì còn là giả định? | [Chín bài viết của người học](../product/discovery.md#khảo-sát-trải-nghiệm-học-nghe-qua-bài-viết-công-khai), [tiêu chí và truy vết](chapter-03.md) |
| CLO3 | Kiến trúc bảo vệ dữ liệu và xử lý lỗi ra sao? | Mục 3–4, [quyết định kiến trúc](../DECISIONS.md) |
| CLO4 · 35% | Luồng nào vận hành được và nhóm kiểm tra ra sao? | Mục 5, [video tổng quan](../assets/demos/demo-platform-walkthrough.mp4), [CI](https://github.com/nrin31266/lyreo-platform/actions/runs/48912244820) |
| CLO4 | Ai thực hiện, ai giải thích và minh chứng ở đâu? | Mục 6, [phân vai và câu hỏi bảo vệ](defense-guide.md) |

## 1. Vấn đề và phạm vi

Một người học [mô tả việc tua lại trên Netflix](https://www.reddit.com/r/languagelearning/comments/gmkggi/anyone_regularly_do_dictation_here/) để chép vài từ. Mỗi lần nhấn, video lùi tới mười giây. Trong [khảo sát tư liệu công khai](../product/discovery.md#khảo-sát-trải-nghiệm-học-nghe-qua-bài-viết-công-khai), nhóm chọn chín bài từ 16 kết quả để đối chiếu hai quyết định của Lyreo là phát lại theo câu và cho người học chọn lúc xem toàn bộ lời. Các bài phản ánh trải nghiệm với công cụ khác. Mức độ hữu ích trên Lyreo cần được đo trực tiếp.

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

### Một vòng phản hồi từ giao diện đến kiểm thử

Trong phiên Antigravity về MOB-09, người phát triển ban đầu báo phụ đề đôi lúc tô sáng sai câu. Sau đó họ chỉ ra lỗi xảy ra trong quảng cáo, rồi thu hẹp tiếp đến quảng cáo đầu video khiến câu chép hoặc nói nhại dừng trước khi kịp phát. Nhờ điều kiện cụ thể này, người đọc có thể kiểm tra bản sửa bằng cách tìm tình huống tín hiệu quảng cáo xuất hiện trong khi metadata vẫn thuộc video chính.

[Trích đoạn gốc](ai-usage-log.md#7-từ-nhận-xét-phụ-đề-lệch-đến-ca-tái-hiện-lỗi) · [Thay đổi trình phát và kiểm thử trong cùng commit](https://github.com/nrin31266/lyreo-platform/commit/5a812ad) · [Test xử lý tiến độ và vị trí dừng](../../apps/mobile/src/test/media-components.test.tsx)

Nhật ký còn ghi lại hai lần cần phản biện kết quả agent. Với Claude Code, lời báo hoàn thành trang lộ trình được đối chiếu lại bằng trường hợp chọn bộ câu hỏi. Với Codex, người phát triển phải phân biệt việc lật mặt thẻ với chuyển sang thẻ tiếp theo. [Các lượt giao việc, trả lời và phản hồi](ai-usage-log.md#trích-đoạn-trao-đổi-trong-quá-trình-phát-triển) được trích theo phiên và liên kết với mã nguồn.

### Hai cách tham chiếu cùng một câu

| Luồng | Quy ước | Lỗi cần phát hiện |
|---|---|---|
| [LessonPromptFactory](../../modules/lesson/src/main/java/com/lyreo/lesson/application/build/LessonPromptFactory.java) | Sáu tác vụ gồm dịch, từ vựng, ngữ pháp, ngắt cụm, gợi ý và IPA. Câu đầu có chỉ số 0 trong danh sách gửi đi | Không được dùng chỉ số ngoài danh sách. Xem [hai chuỗi xuất từ Java](ai-usage-log.md#hai-prompt-từ-mã-nguồn) |
| [AuthoringContentGenerator](../../modules/lesson/src/main/java/com/lyreo/lesson/application/authoring/AuthoringContentGenerator.java) | Trình soạn Admin dùng ID từ 1 theo vị trí trong bài. Dịch câu thứ hai vẫn phải trả ID 2 khi lô chỉ còn câu này | Đánh số lại từ 1 có thể gắn bản dịch vào câu đã duyệt |

Trong [kiểm thử gửi lại câu](../../modules/lesson/src/test/java/com/lyreo/lesson/AuthoringContentGeneratorTest.java), câu thứ nhất đã có bản dịch. Mô hình giả lập trả ID 1 khi chỉ câu thứ hai được gửi. Test kiểm tra thông báo thiếu bản dịch câu 2 và xác nhận câu 1 không bị ghi đè. Đếm số dòng trả về sẽ bỏ sót lỗi này.

### Đo tác động của việc sửa prompt

Để kiểm tra đầu ra thực tế ngoài các test giả lập, nhóm dùng Qwen2.5-0.5B-Instruct chạy cục bộ. Hai câu đầu dùng để nhận diện lỗi và soạn ví dụ. Tám câu khác được giữ riêng. Mỗi biến thể chạy một lần cho từng câu, cùng trọng số và cấu hình sinh.

| Chỉ dẫn | JSON đọc được | Đúng cấu trúc dịch và ID |
|---|---:|---:|
| A · Chỉ yêu cầu dịch và trả JSON | 8/8 | 0/8 |
| B · Nội dung prompt chỉ dịch của Admin | 8/8 | 0/8 |
| C · B bổ sung chỉ dẫn tên khóa và hai ví dụ | 6/8 | 6/8 |

Ở B, mô hình dùng tên trường `vi-VN` thay cho `tr`. Ở C, sáu phản hồi đúng cấu trúc nhưng hai phản hồi thiếu dấu ngoặc. Trong sáu phản hồi đúng cấu trúc có lỗi dịch *apples* nói trên. Vì vậy, nhóm giữ C ở mức thử nghiệm. Kết quả không đo chất lượng các nhà cung cấp đang tích hợp, cũng chưa tách được tác động của chỉ dẫn và ví dụ. [Nhật ký](ai-usage-log.md#đối-chứng-prompt-dịch-câu) công bố từng đầu ra C, cách chấm, trường hợp đổi ID và mã tái lập.

### Kiểm tra lại trên dữ liệu ngoài dự án

[Phép đo thứ hai](evaluation.md) dùng 100 cặp Anh–Việt được chọn tái lập từ tập test OPUS-100. Giữ cùng mô hình, nhóm tách riêng hai yếu tố từng thay đổi đồng thời. Với 400 lượt sinh, số phản hồi đúng cấu trúc và ID lần lượt là 0/100 khi dùng B, 0/100 khi chỉ thêm chỉ dẫn, 66/100 khi chỉ thêm ví dụ và 74/100 khi thêm cả hai. So với phương án chỉ có ví dụ, C giúp 14 câu chuyển sang đạt nhưng cũng làm 6 câu mất kết quả hợp lệ.

Trên 60 câu cả hai phương án cùng trả đúng cấu trúc, chrF++ cao hơn khi chỉ thêm ví dụ (26,60 so với 25,99), còn cosine từ một mô hình đối chiếu riêng cao hơn khi thêm cả hai (0,699 so với 0,679). Có thể khẳng định C trả được nhiều bản dịch đúng định dạng hơn trên mẫu này. Chưa thể khẳng định C dịch đúng nghĩa hơn. Việc duyệt nội dung vẫn cần người đọc song ngữ.

### Khi sai số đến từ cách chấm

Nhóm chạy faster-whisper với trọng số *small.en* trên 48 tệp tổng hợp từ 12 câu, hai giọng và hai tốc độ. Khi chỉ tách chữ cái, số phép sửa là 12 trên 244 từ tham chiếu (WER 4,92%). Đọc lại bản lời cho thấy *five dollars* và *$5* biểu thị cùng số tiền. Sau khi quy đổi hai dạng số đã quan sát, còn 7 phép sửa (2,87%). Đây là hai cách tính trên cùng phản hồi. Mô hình không được huấn luyện lại.

[Chín câu không khớp và mã đo](ai-usage-log.md#nhận-dạng-tiếng-nói-trên-48-mẫu-tổng-hợp) cho phép xem riêng lỗi chính tả, cách ghi số và lỗi thay từ. Phép đo đánh giá nhận dạng tiếng nói, không đo độ chính xác chấm phát âm của Azure.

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

### Phạm vi kiểm tra trên từng giao diện

| Luồng | Cách quan sát | Điều chưa thể kết luận |
|---|---|---|
| Admin tạo bài và thử giọng | [Video thao tác](../assets/demos/demo-ai-authoring-pronunciation.mp4), ảnh kết quả và kiểm thử quyền | Độ tin cậy của điểm trên nhiều người nói |
| Mobile nghe, chép và nói nhại | [Kiểm thử trình phát](../../apps/mobile/src/test/media-components.test.tsx), [Dictation](../../apps/mobile/src/test/lesson-dictation.test.tsx), [Shadowing](../../apps/mobile/src/features/lessons/__tests__/lesson-shadowing.test.tsx) và nhật ký emulator | Hoạt động trên mọi thiết bị vật lý, mạng và phiên bản player |
| Ôn từ, Grammar, TOEIC | [Các trao đổi và bộ test tương ứng](ai-usage-log.md#kiểm-tra-lại-sau-khi-đọc-lịch-sử) | Hiệu quả học dài hạn và độ ổn định khi tải cao |

Ngày 13/12, nhóm chạy lại 7 ca Admin và 74 ca Mobile liên quan đến nhật ký phát triển. Cả 81 ca đều đạt. Các số này là lượt kiểm tra lại, không cộng vào bảng CI.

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

### Kiểm tra tập trung vào các nhận định trong báo cáo

Ngày 13/12, bốn lớp kiểm thử chạy lại trên máy phát triển có **32 ca đạt, không lỗi, không bỏ qua**. Lệnh dưới đây dùng Maven Wrapper từ thư mục gốc. Số ca này trùng phạm vi bộ Java, không cộng vào tổng CI.

```bash
./mvnw -B -pl modules/lesson -am \
  -Dtest=AuthoringContentGeneratorTest,LessonPromptFactoryTest,LessonBuildPlannerTest,DictationProgressiveMatcherTest \
  -Dsurefire.failIfNoSpecifiedTests=false test
```

| Lớp kiểm thử | Số ca | Điều có thể kiểm tra |
|---|---:|---|
| [AuthoringContentGeneratorTest](../../modules/lesson/src/test/java/com/lyreo/lesson/AuthoringContentGeneratorTest.java) | 22 | Phản hồi mơ hồ, lô bị cắt, ID khi chạy lại, lựa chọn thủ công |
| [LessonPromptFactoryTest](../../modules/lesson/src/test/java/com/lyreo/lesson/LessonPromptFactoryTest.java) | 2 | Chỉ dẫn từ vựng và giới hạn sinh câu hỏi |
| [LessonBuildPlannerTest](../../modules/lesson/src/test/java/com/lyreo/lesson/LessonBuildPlannerTest.java) | 3 | Điều kiện chạy từng bước xử lý |
| [DictationProgressiveMatcherTest](../../modules/lesson/src/test/java/com/lyreo/lesson/DictationProgressiveMatcherTest.java) | 5 | Tiền tố, từ thừa, chuẩn hóa và thời điểm hiện câu |

Cờ cuối cho phép các module phụ thuộc không có lớp được chọn. Khi kiểm tra kết quả cần tìm đủ bốn tên lớp và số ca từng lớp trong log, tránh chỉ đọc dòng Maven thành công.

### Đo tải một tác vụ thực của AI Service

[Phép đo cục bộ](evaluation.md#2-đo-thời-gian-phản-hồi-của-ai-service) gửi 8.640 yêu cầu được tính vào thống kê cho tác vụ tách từ, ngoài phần làm nóng. Tất cả đều trả thành công, đúng runtime và số token. Ở cấu hình socket bật TCP_NODELAY, khi tăng từ 4 lên 16 tác vụ đồng thời, trung vị p95 tăng từ 7,14 lên 38,30 ms trong khi thông lượng giảm từ 631,6 xuống 611,8 yêu cầu/giây. Không chọn mức đồng thời cao chỉ vì có thể gửi nhiều yêu cầu cùng lúc. Cần đo lại với tải và môi trường triển khai thực tế trước khi quyết định cấu hình.

### Tái lập và vận hành

Theo [hướng dẫn phát triển](../DEVELOPMENT.md), chuẩn bị môi trường cục bộ, dùng `make init-env` và `make setup` theo điều kiện của máy. Đối chiếu [hướng dẫn kiểm thử](../TESTING.md) trước khi chạy `make check`. Mở [Admin](../../apps/admin-web/README.md) với tài khoản đúng quyền. Chọn bài đã chuẩn bị, kiểm tra trạng thái job và câu trước khi thu thử. Nếu nhà cung cấp không sẵn sàng, trình bày bản ghi đã lưu và nêu rõ bước chưa chạy trực tiếp. [Cấu hình Docker](../../infra/docker/README.md) mô tả cách đóng gói. Nhóm chưa dùng kết quả CI để kết luận về tải production.

## 6. Phân công và phối hợp

| Thành viên | Sản phẩm bàn giao có thể kiểm tra | Điểm phối hợp và nội dung bảo vệ |
|---|---|---|
| Nguyễn Văn Rin · 23IT231 | Luồng luyện tập, backend và tích hợp Shadowing tại [5124276](https://github.com/nrin31266/lyreo-platform/commit/5124276), [e6c0ee9](https://github.com/nrin31266/lyreo-platform/commit/e6c0ee9), [5a812ad](https://github.com/nrin31266/lyreo-platform/commit/5a812ad) | Giải thích ranh giới Core và AI, cách kiểm tra quyền, dữ liệu trả về và lưu trữ |
| Hồ Văn Sơn · 23IT235 | Tra từ [b1c6b17](https://github.com/nrin31266/lyreo-platform/commit/b1c6b17), phát âm và phản hồi review [4e7324f](https://github.com/nrin31266/lyreo-platform/commit/4e7324f), flashcard [d5a713a](https://github.com/nrin31266/lyreo-platform/commit/d5a713a), [9c04497](https://github.com/nrin31266/lyreo-platform/commit/9c04497), Guess Word [6eef3f2](https://github.com/nrin31266/lyreo-platform/commit/6eef3f2) | Từ câu sang tra từ, lưu nghĩa và ôn. Giải thích xử lý khi phát âm hoặc thao tác thử lại gặp lỗi |
| Huỳnh Tuấn Tú · 23IT293 | Điều hướng [06437e1](https://github.com/nrin31266/lyreo-platform/commit/06437e1), thư viện bài học, karaoke và chép chính tả [794dbed](https://github.com/nrin31266/lyreo-platform/commit/794dbed) trong [PR #55](https://github.com/nrin31266/lyreo-platform/pull/55) | Dẫn luồng chọn bài và chép câu. Giải thích liên hệ giữa tiến độ nghe và kết quả server |

### Dấu vết phối hợp trên cùng sản phẩm

- **Chép chính tả.** Tú thêm [kiểm thử giao diện Dictation](../../apps/mobile/src/test/lesson-dictation.test.tsx) trong `794dbed`. Rin tiếp tục sửa cùng tệp khi thống nhất phát lại và tiến độ ở `5124276`, rồi tích hợp trải nghiệm ba chế độ ở `e6c0ee9`.
- **Ôn từ.** Sơn cập nhật [kiểm thử flashcard](../../apps/mobile/src/features/vocabulary/__tests__/flashcard-screens.test.tsx) trong `9c04497` và `6eef3f2`. Rin tiếp tục sửa cùng tệp khi mở rộng vùng chạm lật thẻ ở [fb1a71d](https://github.com/nrin31266/lyreo-platform/commit/fb1a71d).

Có thể dùng `git log --no-merges --format="%h %an %s" 95da63e -- <đường-dẫn-tệp>` để kiểm tra tác giả và thứ tự thay đổi. Lịch sử này cho thấy cùng một luồng được nhiều thành viên tiếp tục phát triển. Nó không đo thời lượng làm việc hoặc chứng minh ai đã duyệt từng PR. [Kịch bản bảo vệ](defense-guide.md) là phần luyện tập bổ sung.

## 7. Trách nhiệm, giới hạn và kết luận

Không đưa khóa dịch vụ, bản thu cá nhân hoặc payload riêng vào prompt, ảnh và log công khai. Chỉ dùng dữ liệu minh họa được phép sử dụng. Khi AI gợi ý một cách hiểu, người soạn cần kiểm tra ngữ cảnh trước khi phát hành. Khi AI hỗ trợ viết code, người phụ trách cần xác định trường hợp nào làm giải pháp sai và kiểm tra nó.

Kết quả có thể trình diễn là một chuỗi từ chọn nguồn, duyệt câu đến nhận phản hồi phát âm. Kết quả có thể kiểm tra bằng phần mềm gồm điều kiện lập kế hoạch, cách xử lý đầu vào bất thường và ranh giới dữ liệu. Câu hỏi còn mở là người học có nhận ra và dùng lại *call off* trong một câu mới hay không. [Kế hoạch đánh giá](chapter-03.md) đề xuất cách đo, cùng các [quyết định còn mở](../requirements/open-questions.md).

## Tài liệu đối chiếu

- VKU, *AI Product Development: End to End*, CS2028, đề cương tiếng Anh, bảng 6.1 và mục 10, bảng tiêu chí đồ án.
- [PRD](../product/prd.md), [hồ sơ khám phá](../product/discovery.md), [thiết kế Lesson Build](../features/lesson-build.md) và [yêu cầu phi chức năng](../requirements/non-functional.md).
- [Spring Modulith · Verifying Application Module Structure](https://docs.spring.io/spring-modulith/reference/verification.html) và [kiểm thử kiến trúc của Lyreo](../../apps/core-service/src/test/java/com/lyreo/ArchitectureTest.java).
