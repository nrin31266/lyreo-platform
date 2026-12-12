# Lyreo · Từ một câu tiếng Anh đến một lượt luyện nói

**Báo cáo đồ án cuối kỳ CS2028 · AI Product Development: End to End**

Trường Đại học Công nghệ Thông tin và Truyền thông Việt – Hàn (VKU) · Lớp AI Product Development (3) · Học kỳ I, 2026–2027

Giảng viên phụ trách ThS. Lê Thành Công · Nguyễn Văn Rin (23IT231), Hồ Văn Sơn (23IT235), Huỳnh Tuấn Tú (23IT293)

[Video Admin](../assets/demos/demo-ai-authoring-pronunciation.mp4) · [Video Mobile](../assets/demos/demo-mobile-learning-journey.mp4) · [Nhật ký AI & Hội thoại gốc](ai-usage-log.md) · [Thực nghiệm & Độ bền ASR](evaluation.md) · [E2E Smoke xuyên stack](evidence/fullstack-e2e-smoke.json) · [Phân tích yêu cầu](chapter-03.md) · [Bảo vệ](defense-guide.md) · [CI](https://github.com/nrin31266/lyreo-platform/actions/runs/48912244820)

> **Kiểm chứng nhanh toàn bộ minh chứng thực nghiệm (offline, < 1s):** `python3 tools/research/verify_coursework_evidence.py` đối chiếu SHA-256 của 18 tệp trong [`docs/coursework/evidence/`](evidence/prompts-manifest.json) và tính lại toàn bộ bảng số liệu từ dữ liệu thô.

## Tóm tắt

Lyreo là nền tảng học tiếng Anh AI end-to-end gồm **Core Service** (Spring Boot Modular Monolith, 17 module nghiệp vụ, 7 module nền tảng, 24 Flyway migrations), **AI Service** (FastAPI điều phối WhisperX, Kokoro, eSpeak-ng, Azure Speech và LLM), **Admin Web** (18 workspace) và **Mobile App** (React Native / Expo). Toàn bộ hệ thống gắn kết quanh một câu tiếng Anh xuyên suốt — từ nghe, tra đúng nghĩa theo ngữ cảnh, chép chính tả kiểm tra tiến độ phía server đến nói nhại chấm phát âm từng từ/IPA.

**Trọng tâm học thuật CS2028:** *AI có thể sinh câu trả lời đúng định dạng, nhưng hệ thống phần mềm và người chịu trách nhiệm mới đảm bảo câu đó đúng nghĩa và an toàn dữ liệu.* Báo cáo chứng minh ba quyết định kiểm soát đã triển khai và kiểm thử:
1. **Bảo vệ dữ liệu đã duyệt khi gọi lại AI:** Gán và giữ nguyên ID câu nguồn thay vì cho mô hình đánh số lại từ 1 (`AuthoringContentGeneratorTest`).
2. **Kiểm soát luồng học ở server:** Chấm tiền tố, phát hiện từ thừa (`DictationProgressiveMatcher`) và ngăn chặn gửi lặp/đọc trộm bản thu bằng khóa idempotency kết hợp lọc `providerRaw` (`LearnerShadowingIT`, xác nhận lại trên stack sống tại [fullstack-e2e-smoke.json](evidence/fullstack-e2e-smoke.json)).
3. **Phân tách đo cấu trúc với đo nghĩa & độ bền âm thanh:** Lưu trọn 400 phản hồi thô OPUS-100 (cả ca lỗi), 192 mẫu ASR dưới 4 mức nhiễu nền và 5 trích đoạn hội thoại đa lượt ngay trong repository để kiểm tra độc lập.

Mốc đối chiếu mã nguồn & CI chính là [main tại 95da63e](https://github.com/nrin31266/lyreo-platform/tree/95da63ea283f77db4ce1caf1de5ed16e87ccd748) (`1.764` test đạt trên GitHub Actions [48912244820](https://github.com/nrin31266/lyreo-platform/actions/runs/48912244820)). Các phép đo thực nghiệm bổ sung, đóng gói dữ liệu thô, video walkthrough Mobile và live E2E smoke test được thực hiện ngày 13/12/2026 trên cùng kiến trúc ứng dụng mà không thay đổi logic sản phẩm.

## Đối chiếu tiêu chí học phần

Theo bảng 6.1 của đề cương CS2028, đồ án chiếm 70% điểm học phần; mục 10 quy định trọng số ba nhóm tiêu chí:

| Tiêu chí | Câu hỏi kiểm chứng | Minh chứng kiểm tra trực tiếp trong repository |
|---|---|---|
| **CLO2 · 30%** | Vì sao chọn công cụ, ngữ cảnh đó và phản hồi AI qua nhiều vòng ra sao? | [40 trích đoạn nhật ký](ai-usage-log.md#trích-đoạn-trao-đổi-trong-quá-trình-phát-triển) · [5 phiên hội thoại gốc đa lượt](evidence/conversations/README.md) |
| **CLO2** | Cải tiến prompt tác động gì đến cấu trúc và lỗi ngữ nghĩa? | [400 phản hồi thô OPUS-100](evidence/translation-opus100-400.jsonl) · [Kiểm toán bề mặt](evidence/translation-auto-audit.json) · [Thay đổi prompt trong Git](ai-usage-log.md#một-thay-đổi-prompt-có-lịch-sử-git) |
| **CLO3 · 35%** | Yêu cầu bắt nguồn từ đâu, giả định nào được kiểm chứng bằng thực nghiệm? | [9 bài học nghe thực tế](../product/discovery.md#khảo-sát-trải-nghiệm-học-nghe-qua-bài-viết-công-khai) · [192 lượt ASR đa mức nhiễu](evaluation.md#3-độ-bền-nhận-dạng-tiếng-nói-dưới-nhiễu-nền-và-tốc-độ-nói-192-lượt) · [Truy vết Chapter 3](chapter-03.md) |
| **CLO3** | Kiến trúc bảo vệ ranh giới module, quyền sở hữu và retry ra sao? | `ArchitectureTest`, `LearnerShadowingIT`, [quyết định ADR](../DECISIONS.md) |
| **CLO4 · 35%** | Sản phẩm chạy xuyên stack và trên thiết bị thật ra sao? | [Video Admin](../assets/demos/demo-ai-authoring-pronunciation.mp4) · [Video Mobile](../assets/demos/demo-mobile-learning-journey.mp4) · [Smoke E2E 6/6](evidence/fullstack-e2e-smoke.json) · [CI 1.764 tests](https://github.com/nrin31266/lyreo-platform/actions/runs/48912244820) |
| **CLO4** | Phân công, phối hợp và sẵn sàng phản biện của từng thành viên? | Mục 6 bên dưới · [Kịch bản bảo vệ & 4 câu hỏi trọng tâm](defense-guide.md) |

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

[Phiên hội thoại gốc](evidence/conversations/03-youtube-ad-timing-repro.md) · [Thay đổi trình phát và kiểm thử trong cùng commit](https://github.com/nrin31266/lyreo-platform/commit/5a812ad) · [Test xử lý tiến độ và vị trí dừng](../../apps/mobile/src/test/media-components.test.tsx)

Nhật ký còn ghi lại các phiên phản biện trực tiếp kết quả của agent: trang Curriculum của [Claude Code](evidence/conversations/01-curriculum-false-completion.md), 5 vòng chỉnh vùng chạm flashcard với [Codex](evidence/conversations/02-flashcard-gesture-iteration.md), kiểm toán pipeline âm thanh & công thức chấm phát âm (`91/100` dù âm vị `/dʒ/` chỉ đạt `43`) với [Codex](evidence/conversations/04-audio-pipeline-and-scoring-audit.md), và nghiên cứu UX bằng `agent-reach` với [Antigravity](evidence/conversations/05-mob13-14-ux-research-and-handoff.md). Toàn bộ [40 trích đoạn tóm tắt](ai-usage-log.md#trích-đoạn-trao-đổi-trong-quá-trình-phát-triển) và 5 bản hội thoại đa lượt đã ẩn thông tin nhạy cảm nằm trực tiếp trong repository.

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

### Kiểm tra lại trên dữ liệu ngoài dự án và lỗi ngữ nghĩa ẩn sau JSON hợp lệ

[Phép đo thứ hai](evaluation.md#1-đối-chứng-trên-100-cặp-câu-anhviệt-400-lượt-sinh) dùng 100 cặp Anh–Việt từ OPUS-100 (`400` phản hồi thô đóng gói tại [translation-opus100-400.jsonl](evidence/translation-opus100-400.jsonl)). Tỷ lệ đúng cấu trúc và ID tăng từ `0/100` (`B`, `I`) lên `66/100` (`E`) và `74/100` (`C`). Trên 60 câu cùng hợp lệ, `chrF++` nghiêng về `E` (26,60 vs 25,99) còn MiniLM cosine nghiêng về `C` (0,699 vs 0,679), khẳng định chỉ số tự động không đủ để kết luận chất lượng dịch.

Kiểm toán bề mặt trên các phản hồi **đã đạt 100% chuẩn JSON & ID** ([translation-auto-audit.json](evidence/translation-auto-audit.json)) cho thấy `24/74` câu của `C` vẫn mang lỗi: `23` câu sót từ tiếng Anh và `2` câu lẫn chữ Hán (như `sample_id=389` trả `"Justin đã缺席了两天。"`), còn biến thể `E` bịa thông tin `"VĐQG Đà Nẵng năm 2023"` ở `sample_id=676`. Nhóm cũng đã chuẩn bị sẵn bộ [chấm mù song ngữ 30 câu](evidence/human-eval-blind-sheet.csv) để bổ sung đánh giá độc lập của con người.

### Độ bền nhận dạng tiếng nói theo giọng nói, tốc độ và mức nhiễu (192 lượt)

Mở rộng phép thử [48 mẫu sạch](ai-usage-log.md#nhận-dạng-tiếng-nói-trên-48-mẫu-tổng-hợp) (`4,92%` WER thô → `2,87%` sau chuẩn hóa số, phát hiện *called off* biến thành *coiled off*), nhóm đo thêm **192 lượt** `faster-whisper-small.en` qua 4 điều kiện nhiễu trắng (`clean`, `20 dB`, `10 dB`, `5 dB`) và 2 giọng × 2 tốc độ ([asr-noise-robustness.jsonl](evidence/asr-noise-robustness.jsonl)). WER sau chuẩn hóa số tăng từ **2,87%** (`clean`) lên **10,25%** (`20 dB`), **34,43%** (`10 dB`) và **56,97%** (`5 dB`, riêng `en-gb 210 wpm` tới **70,49%**). Bằng chứng này giải thích lý do Lyreo giữ quy trình duyệt transcript thủ công và thông báo *"Lượt chấm chưa bị trừ"* khi bản thu không nhận ra lời nói.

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
| Admin dùng OIDC PKCE; Mobile qua Core confidential client | Tách đăng nhập khỏi API nghiệp vụ, không lộ client secret xuống thiết bị | Core vẫn phải kiểm tra chủ sở hữu trên từng thao tác |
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


### Phân tách Kiểm thử logic hệ thống và Đánh giá chất lượng AI

| Tầng kiểm chứng | Đối tượng đo | Minh chứng cụ thể | Điều khẳng định được |
|---|---|---|---|
| **1. Unit, Modulith & Testcontainers IT** | Ranh giới module, SQL constraints, lease/fencing, idempotency, lọc `providerRaw` | `ArchitectureTest`, `AuthoringIT`, `LearnerShadowingIT` (`682` ca Java) | Toàn vẹn nghiệp vụ, quyền sở hữu dữ liệu và hành vi khi retry/lỗi |
| **2. Live Full-Stack E2E Smoke** | HTTP thật xuyên Core ↔ PostgreSQL ↔ Keycloak ↔ FastAPI | [fullstack-e2e-smoke.json](evidence/fullstack-e2e-smoke.json) (`6/6` bước đạt) + [Video Mobile](../assets/demos/demo-mobile-learning-journey.mp4) | Giao thức xác thực, streaming Byte-Range `206`, idempotency và UX thật hoạt động liên thông |
| **3. Thực nghiệm AI định lượng cục bộ** | Tuân thủ schema JSON/ID, tốc độ NLP, độ nhạy WER theo nhiễu/giọng | [400 lượt OPUS-100](evidence/translation-opus100-400.jsonl), [192 lượt ASR](evidence/asr-noise-robustness.jsonl), [8.640 req NLP](evidence/nlp-load-trials.json) | Tác động cô lập của cấu trúc prompt, ngưỡng gãy WER khi SNR thấp, độ nhạy socket |
| **4. Kiểm toán lỗi & Đánh giá con người** | Sai nghĩa dù hợp lệ JSON, giá trị học tập trên người học thật | [Kiểm toán bề mặt](evidence/translation-auto-audit.json), [Bảng chấm mù](evidence/human-eval-blind-sheet.csv), [Quy trình pilot](evidence/usability-pilot-protocol.md) | Phát hiện lỗi ngữ nghĩa ẩn và thiết lập quy trình đo lường thực chứng không tự suy diễn |

## 5. Kết quả và cách kiểm tra lại

### Minh họa trực quan trên cả hai nền tảng (Admin Web & Mobile App)

| Admin · Xem trước câu và kết quả chấm mẫu | Mobile · Chọn bài, nghe karaoke, chép, nói nhại (kèm retry) và tra từ |
|---|---|
| [![Admin Pronunciation Scored](../assets/screenshots/04b-pronunciation-scored.png)](../assets/demos/demo-ai-authoring-pronunciation.mp4) | [![Mobile Learning Journey Demo](../assets/demos/demo-mobile-learning-journey.gif)](../assets/demos/demo-mobile-learning-journey.mp4) |
| [Xem video Admin MP4 (1,2 MB)](../assets/demos/demo-ai-authoring-pronunciation.mp4) · [Xem trước Learner](../assets/screenshots/04a-learner-preview.png) | [Xem video Mobile MP4 (483 KB)](../assets/demos/demo-mobile-learning-journey.mp4) · Ảnh từng bước: [Thư viện](../assets/screenshots/mobile-01-lessons.png) · [Xem & nghe](../assets/screenshots/mobile-02-watch-listen.png) · [Dictation](../assets/screenshots/mobile-03-dictation.png) · [Shadowing Retry](../assets/screenshots/mobile-04-shadowing.png) · [Lexicon](../assets/screenshots/mobile-05-lexicon.png) |

Trên Mobile chạy thật với stack Core + PostgreSQL + Keycloak + AI Service (`emulator-5554`), luồng đã quay ghi nhận đầy đủ: chuyển thẳng vào câu `0:15` với chú thích *a slice of toast*; gợi ý từng bước `3/6 từ` khi nhập thiếu từ trong Dictation; cơ chế thu âm Shadowing báo *"Không nhận ra giọng nói · Lượt chấm chưa bị trừ"* kèm nút **Thu lại** khi bản thu không có giọng; và tra cứu/lưu nghĩa cụ thể của từ *meeting* trong Lexicon.

### Phạm vi kiểm tra và Đe dọa tính hợp lệ (Threats to Validity)

| Thành phần | Bằng chứng đã xác minh | Phạm vi hiệu lực (chưa tự động suy rộng) |
|---|---|---|
| **Backend & Full-Stack** | `682` test Java (gồm Testcontainers thật) + `6/6` bước [Live E2E Smoke](evidence/fullstack-e2e-smoke.json) | Smoke test chạy với AI Service ở `runtime_mode=mock` và chưa đo tải cao đầu-cuối qua Core/PostgreSQL |
| **Admin & Mobile UI** | `328` Vitest + `229` Jest + `225` `tsx` + video thao tác trên Android Emulator & Admin Browser | Chưa chạy farm E2E tự động (Playwright/Detox) trên nhiều thiết bị vật lý/iOS |
| **Mô hình AI & Học thuật** | `400` lượt OPUS-100 + `192` lượt ASR đa nhiễu + `8.640` req NLP đóng gói đủ dữ liệu thô | Qwen 0.5B và eSpeak NG cô lập hành vi prompt/ASR cục bộ, không đại diện độ chính xác tiếng nói tự nhiên hay Azure/Gemini production |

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
