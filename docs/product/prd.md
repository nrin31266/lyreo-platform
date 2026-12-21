# PRD — Lyreo Platform

Mục đích: owner của mục tiêu, giá trị, scope, ưu tiên và non-goals. Nghĩa vụ chi tiết nằm trong
[requirements](../README.md), workflow nằm trong [Lesson Build](../features/lesson-build.md).
Implementation status belongs to current code and fresh verification.


## 1. Tóm tắt

Lyreo giúp learner biến nội dung tiếng Anh thực thành Lesson có Dictation, Shadowing, annotation,
Vocabulary/Grammar practice và lộ trình học có cấu trúc. Admin quản lý nội dung và AI policy, trong
khi Core giữ quyền quyết định nghiệp vụ và AI service chỉ thực thi capability.

Mobile là trải nghiệm chính của người học. Admin Web phục vụ operator và content manager.
Learner Web bắt đầu với khung ứng dụng, điều hướng bằng URL và kiểm tra kết nối Core.
[Bảng tiến độ](../learner-web/TASKS.md#queue) ghi nhận từng chức năng đã nghiệm thu.

Mục tiêu của Learner Web là cho phép người học tiếp tục trên cùng tài khoản và dữ liệu với Mobile,
ưu tiên các buổi học dài trên laptop, hỗ trợ bàn phím, cảm ứng và màn hình hẹp. Phạm vi gồm các
luồng học đã kiểm chứng trên Mobile, kể cả tạo bài bằng AI và chấm phát âm. AI Tutor/Chat và
chat cộng đồng tạm hoãn riêng trên Learner Web.

## 2. Bối cảnh và người liên quan

| Vai trò | Trách nhiệm |
|---|---|
| Product owner / team | duyệt scope, policy học tập, KPI và open decisions |
| Learner | học, gửi evidence/attempt và xem tiến bộ cá nhân |
| Admin / Content Manager | tạo nội dung, cấu hình policy/provider và vận hành build |
| Engineering / Operations | bảo toàn boundary, dữ liệu, bảo mật và workflow durable |

Tên cá nhân/người duyệt chưa được ghi nhận trong repository; không tự gán approval.

## 3. Mục tiêu và giá trị

- Rút ngắn đường từ Text/Audio/YouTube tới trải nghiệm nghe–nhận biết–luyện tập–nói–ghi nhớ.
- Duy trì một learning record có ownership rõ cho Lesson, Vocabulary, Grammar, TOEIC, Curriculum
  và Gamification.
- Cho phép thay provider/model mà không chuyển business orchestration khỏi Java/Core.
- Tạo trải nghiệm Mobile hiện đại, ít bước, audio-first; AI chỉ xuất hiện khi tạo giá trị rõ.
- Cho Admin xây và quan sát nội dung dài mà không giữ HTTP request mở hoặc phụ thuộc UI để durable.

Kết quả định lượng chưa được quyết định. Không có baseline hợp lệ để đặt SMART KPI; xem
[OQ-003](../requirements/open-questions.md#oq-003--nfr-targets-and-success-metrics).

## 4. Phân khúc theo nhu cầu

- Learner muốn luyện nghe/nói bằng nội dung có ngữ cảnh thay vì chỉ flashcard/chatbot.
- Learner luyện Grammar/TOEIC cần question bank, chấm điểm phía server và lịch sử attempt.
- Content manager cần biến nguồn thành Lesson theo option và theo dõi lỗi/retry/cancel.
- Operator cần mock/local runtime, dữ liệu lớn tách khỏi Git và trạng thái workflow có thể phục hồi.

Các nhóm này là phân loại nhu cầu từ đặc tả, chưa phải market segmentation đã được nghiên cứu.

## 5. Giá trị cốt lõi

- Một Lesson thống nhất content, annotation và nhiều activity nhưng không làm lẫn ownership.
- Lexicon toàn cục tách khỏi Vocabulary SRS cá nhân; note ngữ cảnh tách khỏi practice loop.
- Curriculum tham chiếu content thay vì copy, còn Analytics dựng projection từ event.
- Server giữ quyền scoring/reward; learner nhận feedback có thể truy vết.
- AI routing có audit và fallback, trong khi provider/model có thể thay đổi.

<a id="6-scope-va-uu-tien"></a>
## 6. Scope và ưu tiên

| Mức | Scope sản phẩm |
|---|---|
| P0 Foundation | auth/Keycloak, config, AI routing, PostgreSQL/Flyway, object storage, jobs, module boundary, cache/rate-limit/resilience, khung ứng dụng cho Admin Web, Learner Web và Mobile |
| P0 Core Lesson | source và canonical content, conditional build plan, Dictation, Shadowing, contextual annotations |
| P0/P1 | Lexicon toàn cục và lesson lexical linking |
| P1 | Vocabulary SRS, Grammar bank/practice, TOEIC, Curriculum, rule-based onboarding |
| P2 | Analytics/Progress projection, Level/Diamond/Mission |
| P3 | English tutor Chat và speaking scenarios mở rộng |

Phase authoring hiện tại ưu tiên YouTube: Admin chọn một đoạn liên tục, duyệt transcript/karaoke,
sinh contextual content và candidates rồi publish. Tối ưu bài 2–10 phút; Text/Audio UI, mobile
playback/practice, TTS/IPA, standalone Vocabulary/Grammar Practice và SRS nằm ngoài phase này.
Published content bất biến trong V1. Chỉ dùng free-tier đã xác minh hoặc local inference;
không tự bật billing hay chuyển paid provider. Quyết định: [D-024](../DECISIONS.md#d-024--integrated-youtube-lesson-authoring-and-free-only-research-2026-10-25).

## 7. Solution outline

### Trải nghiệm learner

Login → onboarding lần đầu → Home/Curriculum → Lesson/Grammar/TOEIC/Vocabulary → attempt được chấm
phía server → progress/reward/projection cập nhật qua contract/event. Mobile ưu tiên audio controls,
karaoke/thought groups và context note đúng thời điểm theo preference.

### Trải nghiệm admin

Admin chọn source, activity, enrichment, pronunciation strategy và preset; preset chỉ pre-fill,
request cuối cùng tạo snapshot và durable build job. Admin xem trạng thái, cancel/retry theo protocol,
quản AI provider/routing và các content areas theo từng giai đoạn.

### Phụ thuộc và assumptions

- Keycloak là identity/role authority; PostgreSQL là workflow/product state authority.
- Grammar/TOEIC dùng dataset bên ngoài; Lexicon dùng Kaikki/Wiktextract khi nguồn được chuẩn bị.
- Normal dev/CI dùng mock AI; mock không chứng minh chất lượng provider/model thật.
- Learner-facing YouTube playback ưu tiên official player là giả định hiện hành, cần policy review.

<a id="8-release-direction-va-non-goals"></a>
## 8. Release direction và non-goals

Hướng release kế thừa: Platform → Lesson MVP → Learning Data → TOEIC/Curriculum → Retention →
Intelligence → Speaking expansion. Đây là thứ tự tương đối, không phải cam kết ngày hoặc trạng thái
“done”.

Non-goals hiện tại:

- microservices hóa core domain, Kafka/Redis mặc định hoặc business orchestration trong FastAPI;
- guest mode ở phase đầu;
- payment gateway và purchasable Diamond;
- full distributed tracing/HA stack trước nhu cầu vận hành;
- LLM-generate toàn bộ dictionary/Grammar questions hoặc pre-generate synthetic audio đại trà;
- final mascot artwork hay một UI implementation dùng chung Web/Mobile.

Open decisions: [open questions](../requirements/open-questions.md).
