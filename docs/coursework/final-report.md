# Báo cáo Tổng hợp Đồ án Cuối kỳ — Lyreo Platform

> Tài liệu hồ sơ học phần (Coursework Evidence). Nguồn chuẩn về sản phẩm, yêu cầu, kiến trúc và kiểm thử nằm tại các owner docs trong [`docs/README.md`](../README.md).

---

## Thông tin Học phần & Nhóm thực hiện

| Thông tin | Chi tiết |
|---|---|
| **Trường / Khoa** | Trường Đại học Công nghệ Thông tin và Truyền thông Việt - Hàn (VKU) — Khoa Khoa học Máy tính |
| **Học phần** | Chuyên đề 4 — *AI Product Development: End to End* (`CS2028`) · Lớp `AI Product Development (3)` · HK I (2026–2027) |
| **Giảng viên phụ trách** | ThS. Lê Thành Công |
| **Tên đề tài** | **Lyreo — Phát triển nền tảng học tiếng Anh** |
| **Repository** | `lyreo-platform` (Branch `main` tại `d575b82`, `223+` commits) |

### Danh sách thành viên & Tuyên bố phạm vi hoàn thành (Scope Clarity)

| MSSV | Họ và tên | Vai trò & Phân công chính (theo module & PR thực tế) | Tỷ lệ đóng góp |
|---|---|---|---|
| `23IT231` | **Nguyễn Văn Rin** | Kiến trúc hệ thống (Spring Modulith), Backend Core (17 business modules, 7 platform modules, 24 Flyway migrations `V001`–`V024`), AI Service (FastAPI, WhisperX, Kokoro TTS, eSpeak-ng, Azure Speech, LLM routing), Admin Lesson Authoring & Pronunciation Pilot, Mobile Core Learning Flows (`MOB-13..17`, `MOB-06..09`: Vocabulary 6 modes/Notebook, Grammar, TOEIC Parts 1–7, Watch Karaoke, DailyDictation progressive check & Shadowing `.m4a`/IPA), Data Pipelines, CI/CD & Docs Governance | Tích cực / Chủ trì kiến trúc, Core/AI/Admin & Mobile Learning |
| `23IT235` | **Hồ Văn Sơn** | Admin Web Foundation (theme tokens, layout, OIDC PKCE), Mobile Lexicon & Pronunciation Playback (`MOB-10`, PR `#49`), Mobile Vocabulary & SRS Flashcards (`MOB-11`, PR `#50`), Mobile Guess Word (`MOB-12`, PR `#54`) | Tích cực / Admin & Mobile Learning Flows |
| `23IT293` | **Huỳnh Tuấn Tú** | Mobile Root Navigation & Home Screen Layout (`tu-setupmobile`), Mobile FCM setup (`pr-8`), Mobile Learning Paths, Progression & Home (`MOB-18..23`, PR `#65`, `#66`), khởi tạo quy tắc tài liệu dự án | Tích cực / Mobile Shell, Paths, Home & Docs |

**Phạm vi hoàn thành cho Chuyên đề 4 (`CS2028`):**
- **Hoàn thành đầy đủ phạm vi Chuyên đề 4:** Toàn bộ **Backend Core** (`apps/core-service`, `17` business modules, `7` platform modules, `24` Flyway migrations), **AI Service** (`apps/ai-service` với WhisperX, Kokoro TTS, eSpeak-ng, Azure Speech Pronunciation, multi-provider LLM routing), và **Admin Web** (`apps/admin-web` với `18` phân hệ vận hành, bao gồm **AI Lesson Authoring**, **Learner Preview** và **Pronunciation Assessment Pilot**) đã hoàn thiện và vận hành end-to-end.
- **Phần mở rộng Mobile App (`apps/mobile`):** Đã hoàn tất toàn bộ luồng học lõi (OIDC PKCE auth, 3-step onboarding, 5-tab navigation, Bài học thực tế Watch/Dictation/Shadowing `.m4a` + chấm phát âm IPA, Từ điển Lexicon, Từ vựng Flashcard SRS + Guess Word + 6 mode + Sổ từ, Grammar & TOEIC Parts 1–7 full runner với `33` Jest suites / `228` tests + `225` Node/tsx logic tests pass) và đang hợp nhất các PR Lộ trình/Home/Gamification (`PR #65`, `#66`) cùng Analytics & AI Tutor cho đợt bảo vệ và học phần Mobile kế tiếp.

---

## 1. Khám phá sản phẩm, PRD & Phân tích yêu cầu (Chương 1 & 3)

Lyreo giải quyết bài toán học tiếng Anh thiếu ngữ cảnh thực tế: giúp người học chuyển hóa nội dung nghe–nhìn (YouTube, Audio, Text) thành bài học tương tác có **Dictation**, **Shadowing**, phiên âm **IPA**, **dịch nghĩa theo ngữ cảnh**, **từ vựng SRS** và **luyện thi Grammar / TOEIC L&R**, đồng thời tách bạch quyền kiểm soát nghiệp vụ tại Backend Core.

- **Product Discovery & Assumption Separation:** [`docs/product/discovery.md`](../product/discovery.md)
- **Product Requirement Document (PRD):** [`docs/product/prd.md`](../product/prd.md)
- **Domain Requirements, User Stories & Acceptance Criteria (9 lĩnh vực):** [`docs/README.md`](../README.md) và [`docs/coursework/chapter-03.md`](chapter-03.md)

---

## 2. Prompt Engineering, Context Engineering & Responsible AI — CLO1 & CLO2 (30%)

### 2.1 Context Engineering trong quy trình phát triển (Chương 2 & 9)

Thay vì dùng prompt rời rạc, dự án thiết lập kiến trúc ngữ cảnh nhiều tầng để mọi AI coding agent tuân thủ kỷ luật kỹ thuật:
1. **Contract Layer (`AGENTS.md` + symlinks `CLAUDE.md`, `GEMINI.md`, `AGENT.md`):** Quy định ranh giới Spring Modulith, Flyway ownership, server-side scoring, bảo mật credential và gate kiểm thử (`make validate`, `make check`).
2. **Task-Routed Documentation ([`docs/README.md`](../README.md) & [`docs/DOCUMENTATION.md`](../DOCUMENTATION.md)):** Ánh xạ từng intent đến đúng canonical owner, tránh nhồi toàn bộ docs vào context window (giảm nhiễu và tiết kiệm token).
3. **Reusable Skills & Code Intelligence:** Thư mục `.agents/skills/` (Spring Boot Modulith, TDD, FastAPI, shadcn, Expo Router, Verification before completion) kết hợp `codegraph.json` và `.mcp.json`.

### 2.2 Prompt Engineering & Structured Outputs trong mã nguồn thực tế (Chương 2 & 6)

Các business prompt của sản phẩm được quản lý tập trung bằng code Java tại [`LessonPromptFactory.java`](../../modules/lesson/src/main/java/com/lyreo/lesson/application/build/LessonPromptFactory.java) (có unit test kiểm chứng tại [`LessonPromptFactoryTest.java`](../../modules/lesson/src/test/java/com/lyreo/lesson/LessonPromptFactoryTest.java)) và [`EnglishTutorPrompt.java`](../../modules/chat/src/main/java/com/lyreo/chat/application/EnglishTutorPrompt.java):

- **6 tác vụ Lesson Enrichment có Structured JSON Output:** `translation`, `lexicalDetection`, `grammarDetection`, `thoughtGroups`, `learningTips`, `sentenceIpa`.
- **Ràng buộc chống Hallucination trích trực tiếp từ `LessonPromptFactory`:**
  - *Groundedness & Boundary:* `"Do not invent dictionary senses"`, `"Do not generate practice questions; Lyreo uses its curated Grammar Bank"`, `"Do not rewrite words. Preserve the original order and punctuation"`.
  - *Strict JSON Schema:* Ép schema đầu ra rõ ràng (`{"items":[{"sentence_index":0,"translation_vi":"..."}]}`) và enum cụ thể (`WORD|PHRASE|PHRASAL_VERB|IDIOM|COLLOCATION`, `LOW|MEDIUM|HIGH`).

### 2.3 Vòng lặp cải tiến Prompt (Prompt Iteration)

| Giai đoạn | Prompt v1 (Sơ khai) | Vấn đề phát hiện | Prompt v2 (Đã tối ưu & kiểm chứng) |
|---|---|---|---|
| **Product Prompt (`LessonPromptFactory`)** | *"Phân tích ngữ pháp và từ vựng cho các câu sau."* | AI tự bịa nghĩa từ điển, sinh thêm câu hỏi ngoài ngân hàng dữ liệu, output văn xuôi khó parse. | Bổ sung role, danh sách câu đánh số (`0..N`), enum cố định, ràng buộc không tự bịa sense/câu hỏi và ép JSON schema chuẩn hóa; kiểm chứng bằng `LessonPromptFactoryTest`. |
| **SDLC Prompt (Feature & UI)** | *"Làm màn hình từ vựng và flashcards cho Mobile."* | Dễ lệch theme token giữa Admin/Mobile hoặc gọi sai API contract. | Đính kèm context contract từ `AGENTS.md`, `docs/mobile/HANDOFF_AND_BACKLOG.md`, `docs/architecture/http-api-contract.md` và tiêu chí chấp nhận cụ thể (`MOB-10`, `MOB-11`, `MOB-12`). |

### 2.4 Responsible AI & Kiểm soát rủi ro (CLO1)

- **Human-in-the-loop:** Mọi transcript, word timing, bản dịch và ghi chú do AI sinh ra đi qua trạng thái Draft trên Admin Lesson Builder để biên tập viên rà soát trước khi Publish ([`docs/features/lesson-build.md`](../features/lesson-build.md)).
- **Server-Side Authority:** Điểm Dictation, Shadowing/Pronunciation, TOEIC, XP và ví Diamond do Core Service quyết định ([`BR-AI-001`](../requirements/ai.md#br-ai-001--java-s%E1%BB%9F-h%E1%BB%AFu-business-ai-intent)).
- **Bảo mật & Audit:** API key provider được mã hóa phía server, không lộ ra `VITE_*` / `EXPO_PUBLIC_*` hay màn hình UI ([`BR-AI-003`](../requirements/ai.md#br-ai-003--provider-credential-confidentiality)); tách raw output và normalized output ([`BR-AI-004`](../requirements/ai.md#br-ai-004--raw-versus-normalized-output)); mọi lời gọi AI được ghi vết (`AiInvocationAuditIT`). Xem nhật ký chi tiết tại [`ai-usage-log.md`](ai-usage-log.md).

---

## 3. Thiết kế Hệ thống, Mô hình hóa & Phản biện AI — CLO3 (35%)

### 3.1 Kiến trúc Modular Monolith, Bounded Contexts & Hexagonal Kernel (Chương 5)

Hệ thống tổ chức thành `17` business modules độc lập trong `modules/*`, giao tiếp liên module qua Public/Named APIs và Domain Events tại `libs/contracts`, chia sẻ hạ tầng kỹ thuật tại `platform/*` và được bảo vệ tự động bởi `ArchitectureTest` (Spring Modulith + ArchUnit):

```mermaid
flowchart TB
  classDef ctxA fill:#e0e7ff,stroke:#4f46e5,stroke-width:2px,color:#0f172a
  classDef ctxB fill:#d1fae5,stroke:#059669,stroke-width:2px,color:#0f172a
  classDef ctxC fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#0f172a
  classDef ctxD fill:#fae8ff,stroke:#a21caf,stroke-width:2px,color:#0f172a
  classDef kernel fill:#f1f5f9,stroke:#334155,stroke-width:2px,color:#0f172a
  classDef guard fill:#fee2e2,stroke:#dc2626,stroke-width:2px,color:#0f172a

  ARCH["ArchitectureTest.java (Spring Modulith + ArchUnit)\nEnforces inward dependencies & zero cross-module repository leaks"]:::guard

  subgraph BC["4 Bounded Contexts (17 Business Modules)"]
    C1["Identity & AI Policy\nidentity · learner · entitlement · ai · chat"]:::ctxA
    C2["Authoring & Speech\nlesson · speech-assessment · dataset"]:::ctxB
    C3["Language Practice\nlexicon · vocabulary · grammar · toeic · assessment"]:::ctxC
    C4["Growth & Realtime\ncurriculum · gamification · analytics · notification"]:::ctxD
  end

  HEX["Hexagonal Layer & Contracts (libs/contracts)\napi -> application -> domain <- infrastructure · Modulith Events"]:::kernel

  subgraph PLAT["Platform Kernel (platform/* — 7 Technical Modules)"]
    P1["security & config\nOIDC · RBAC · Encrypted Keys"]:::kernel
    P2["jobs & observability\nDurable Queue · Lease Fencing"]:::kernel
    P3["storage, content & cache\nR2 Blobs · Media Guard"]:::kernel
  end

  ARCH -.-> C1
  ARCH -.-> C2
  ARCH -.-> C3
  ARCH -.-> C4
  C1 --> HEX
  C2 --> HEX
  C3 --> HEX
  C4 --> HEX
  HEX --> P1
  HEX --> P2
  HEX --> P3
```

### 3.2 Sequence Diagram — Pipeline AI Lesson Authoring & Chấm điểm phát âm (Chương 4 & 5)

Luồng xử lý bất đồng bộ đảm bảo HTTP request không bị block, có lease-fencing chống ghi đè đồng thời và ghi nhận đầy đủ `ai_invocation` audit:

```mermaid
sequenceDiagram
  autonumber
  actor Admin as Admin Web
  participant Core as Core Service
  participant DB as PostgreSQL & R2
  participant AI as AI Service (FastAPI)
  participant Cloud as Cloud AI (LLM / Azure)

  Note over Admin,DB: 1. Enqueue Durable Authoring Job
  Admin->>Core: POST /api/v1/admin/lessons (Source + AI Presets)
  Core->>DB: Save draft + background_job (PENDING)
  Core-->>Admin: 202 Accepted (lessonId, jobId)

  Note over Core,Cloud: 2. Lease Claim & Parallel AI Pipeline
  Core->>DB: Claim job + monotonic fence_token
  Core->>AI: /v1/stt & /v1/align (WhisperX + Wav2Vec2)
  AI-->>Core: Sentence & word timestamps
  par Parallel Enrichment
    Core->>AI: /v1/ipa (eSpeak-ng US/UK)
  and
    Core->>AI: /v1/llm (6 prompts from LessonPromptFactory)
    AI->>Cloud: DeepSeek / Groq / Gemini (Structured JSON)
    Cloud-->>AI: Translations, notes & thought groups
  end
  AI-->>Core: Normalized JSON + usage diagnostics

  Note over Admin,DB: 3. Fence-Verified Commit & SSE Push
  Core->>DB: Verify fence_token -> save sentences & ai_invocation
  Core-->>Admin: SSE push (Checkpoint saved) -> Review & Publish

  Note over Admin,Cloud: 4. Live Pronunciation Pilot Scoring
  Admin->>Core: Upload WAV (16kHz mono) for sentence
  Core->>DB: Store private audio key in R2
  Core->>AI: /v1/pronunciation (Azure Speech Assessment)
  AI->>Cloud: Score Accuracy, Fluency, Completeness & Phonemes
  Cloud-->>AI: Word & phoneme IPA scores
  AI-->>Core: Normalized PronunciationResult
  Core->>DB: Persist attempt + ai_invocation audit
  Core-->>Admin: Return Overall 98 + Phoneme breakdown
```

### 3.3 State Machine — Durable Background Job & Lease-Fencing Recovery

```mermaid
stateDiagram-v2
  [*] --> PENDING: Enqueue job
  PENDING --> CLAIMED: Acquire lease & fence
  CLAIMED --> RUNNING: Start step
  CLAIMED --> PENDING: Lease expired
  RUNNING --> RETRY: Transient error
  RETRY --> PENDING: Backoff elapsed
  RUNNING --> CANCELLED: Cancel verified
  RUNNING --> SUCCEEDED: Fence valid -> commit
  RUNNING --> FAILED: Max retries / fatal
  SUCCEEDED --> [*]
  CANCELLED --> [*]
  FAILED --> [*]
```

### 3.4 Relational Database Schema cốt lõi (Flyway `V001`–`V024`)

```mermaid
erDiagram
  app_user ||--|| learner_profile : "has"
  app_user ||--o{ vocabulary_card : "reviews"
  app_user ||--o{ diamond_transaction : "earns"
  lesson ||--o{ lesson_sentence : "contains"
  lesson ||--o{ background_job : "runs"
  lesson_sentence ||--o{ admin_pronunciation_attempt : "scores"
  ai_capability_route ||--o{ ai_invocation : "audits"

  app_user {
    uuid id PK
    string keycloak_sub UK
    string role
  }
  learner_profile {
    uuid user_id PK,FK
    string onboarding_status
    int toeic_target
  }
  lesson {
    uuid id PK
    string source_type
    string cefr_level
    string status
  }
  lesson_sentence {
    uuid id PK
    uuid lesson_id FK
    int sentence_index
    text content_en
    text translation_vi
  }
  background_job {
    uuid id PK
    uuid lesson_id FK
    string status
    bigint fence_token
  }
  ai_capability_route {
    uuid id PK
    string capability
    string provider_code
    int priority
  }
  ai_invocation {
    uuid id PK
    uuid route_id FK
    string status
    int latency_ms
  }
  admin_pronunciation_attempt {
    uuid id PK
    uuid sentence_id FK
    int overall_score
    int accuracy_score
  }
  vocabulary_card {
    uuid id PK
    uuid user_id FK
    timestamp next_review_at
  }
  diamond_transaction {
    uuid id PK
    uuid user_id FK
    int delta
    string idempotency_key UK
  }
```

- **Design Patterns & ADRs ([`docs/DECISIONS.md`](../DECISIONS.md) — 40 ADRs):** Hexagonal / Ports & Adapters trong từng module; Policy/Strategy Pattern cho Dictation/Speech Scoring & SRS Scheduler; Durable PostgreSQL Job Queue with Lease Fencing ([`D-005`](../DECISIONS.md#d-005--postgresql-job-queue)); RFC 9457 Problem Details ([`D-021`](../DECISIONS.md#d-021--rfc-9457-problem-details-and-core-http-foundation-2026-09-09)); OpenAPI Contract ([`API_DOCS.md`](../API_DOCS.md)).

### 3.5 Quy trình AI-Assisted SDLC & Multi-Layer Quality Gate (Chương 1–9)

```mermaid
flowchart LR
  classDef ctx fill:#e0f2fe,stroke:#0284c7,stroke-width:2px,color:#0f172a
  classDef build fill:#eef2ff,stroke:#4f46e5,stroke-width:2px,color:#0f172a
  classDef review fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#0f172a
  classDef gate fill:#ecfdf5,stroke:#059669,stroke-width:2px,color:#0f172a

  CTX["Context Engineering\nAGENTS.md · docs/README.md\n.agents/skills · CodeGraph"]:::ctx
  BUILD["AI-Assisted Authoring\nDiscovery & PRD · UI & UML\nModular Code · Prompts"]:::build
  CRITIQUE["Human Critique & PR Review\nPR #47-#62+ Fixes\nPrompt v1 -> v2 Iteration"]:::review
  GATES["Automated Quality Gates\nArchitectureTest · validate_docs\n1,769 Tests · 4-Job CI"]:::gate

  CTX --> BUILD --> CRITIQUE --> GATES
  CRITIQUE -.->|"Refine context & prompt constraints"| CTX
```

### 3.6 Bảng Phản biện & Cải tiến kết quả do AI tạo ra (AI Critique Log — Chương 7)

Các kết quả do AI sinh ra trong quá trình code đều được kiểm chứng qua review, kiểm thử tự động và công cụ kiến trúc trước khi merge vào `main`:

| Nguồn / PR / Gate | Vấn đề trong kết quả AI sinh ra | Cách con người phát hiện | Biện pháp cải tiến & Bằng chứng sửa lỗi |
|---|---|---|---|
| **PR `#47`** (`V020`, `V021`) | Logic cập nhật số dư ví Diamond và dữ liệu seed audio bài học có nguy cơ sai lệch đối soát khi chạy thực tế. | Code review & kiểm thử tích hợp DB (`LearnerPlatformCoreIT`). | Bổ sung migration `V020__pr47_integrity_hardening.sql` và `V021__reconcile_wallets_and_seed_lesson_audio.sql` để khóa toàn vẹn dữ liệu ở tầng PostgreSQL. |
| **PR `#48`** (`cb953ba`) | Code UI Mobile Wave 1 còn thiếu xử lý edge case navigation/session và chưa đồng bộ UX polish theo thiết kế. | Strict PR review checklist trên `feat/mobile-wave-1`. | Commit `cb953ba` khắc phục toàn bộ strict review findings, chuẩn hóa flow 5-tab & onboarding, pass 100% Mobile Jest. |
| **PR `#49` & `#50`** (`4e7324f`, `9c04497`) | Bản nháp đầu của Lexicon (`MOB-10`) và Vocabulary Flashcards (`MOB-11`) cần tối ưu state/audio cache & review feedback. | Review chéo thành viên & đối chiếu với `docs/mobile/HANDOFF_AND_BACKLOG.md`. | Tái cấu trúc qua commits `4e7324f` và `9c04497`, bổ sung unit test cho `Lexicon` và `Vocabulary` trước khi merge. |
| **PR `#54`** (`2a8abcf`, `6eef3f2`) | Script cài đặt Expo Android sinh xung đột đối số CLI; luồng Guess Word thiếu retry UX. | Chạy thực tế trên Android emulator & test user flow. | Sửa script CLI (`2a8abcf`) và tinh chỉnh retry UX (`6eef3f2`) trước khi merge PR `#54`. |
| **PR `#58`, `#60` & `#62`** (`fab7465`, `c8311d1`, `5124276`) | Bài thi TOEIC còn thiếu audio tổng và hướng dẫn từng Part (`V023`, `V024`); streaming range & SRS lock cần gia cố cạnh tranh; luồng Dictation cần khớp tiến độ từng từ phía server (`check-progress`). | Đối chiếu chuẩn đề thi ETS TOEIC, test tải audio & review code đa tầng. | Bổ sung `V023__toeic_full_listening_audio.sql`, `V024__toeic_shared_directions.sql`, gia cố streaming/SRS (`5124276`), hợp nhất transport engine và chuyển Dictation sang progressive server matcher. |
| **MOB-09 Shadowing & Lesson UX** (`feat/mob-09-shadowing-and-lesson-ux`) | Payload `providerRaw` từ AI Speech có thể lọt vào `detail_json`; quảng cáo YouTube làm lệch vị trí highlight câu; re-render Karaoke/FlashList gây giật trên Android; `recorder` ghi đè state ở lần thu thứ hai. | Debug thực tế trên Android Emulator `Medium_Phone`, đọc log/trace `LearnerPronunciationJobHandler` & kiểm thử tích hợp. | Lọc sạch `providerRaw` qua `LearnerPronunciationAttempts.sanitizeResult()` (chứng minh bởi `LearnerShadowingIT`), chặn tiến độ khi gặp quảng cáo YouTube, cô lập subscriber `useKaraokeCursor` & memo hóa 3 chế độ học. |
| **Static & Arch Guardrails** | Nguy cơ AI import chéo repository nội bộ giữa các module hoặc làm gãy link/ID tài liệu. | Chạy tự động trong CI (`ArchitectureTest.java`, `tooling/validate_docs.py`, `tooling/validate_repo.py`). | `ArchitectureTest` verify Spring Modulith boundaries & ArchUnit; `validate_docs.py` kiểm tra `159` file Markdown không có link gãy hay trùng ID. |

---

## 4. Sản phẩm hoàn thiện, Kiểm thử, Triển khai & Phối hợp nhóm — CLO4 (35%)

### 4.1 Minh họa sản phẩm đang vận hành thực tế

| AI Lesson Authoring, Learner Preview & Pronunciation Pilot | Platform Overview, Language Library & Learners |
|---|---|
| ![AI Lesson Authoring & Pronunciation Pilot](../assets/demos/demo-ai-authoring-pronunciation.gif) | ![Platform Walkthrough](../assets/demos/demo-platform-walkthrough.gif) |

| Learner Preview (Karaoke, IPA & Annotations) | Live Azure Pronunciation Scoring (`Overall 98`) |
|---|---|
| ![Learner Preview](../assets/screenshots/04a-learner-preview.png) | ![Pronunciation Scored](../assets/screenshots/04b-pronunciation-scored.png) |

*(Đầy đủ 13 ảnh màn hình và MP4 walkthrough được trình bày tại [`README.md`](../../README.md).)*

### 4.2 Kết quả kiểm thử thực tế & CI/CD (Chương 8)

Toàn bộ lệnh kiểm thử dưới đây được chạy trực tiếp ngày `2026-12-12` trên cơ sở `origin/main` (`d575b82`) cùng nhánh `MOB-09`, tổng cộng **1.769 tests pass** (gồm `1.613` unit/logic tests và `156` Spring Boot Testcontainers integration tests) với **0 failures**:

| Lớp kiểm thử | Lệnh thực thi | Kết quả quan sát thực tế | Phạm vi kiểm chứng |
|---|---|---|---|
| **Repo & Docs Guardrails** | `make validate` | **PASS** (`Markdown=159`, `Java=607`, `Python=119`, `TS/TSX=660`, `SQL=30`) | Toàn vẹn link/ID docs, compile Python, bash syntax, cấu trúc env & frontend theme rules |
| **Tooling Scripts** | `make test-tooling` | **60 passed** (`3.78s`) | Validator docs, DB reset safety guards, storage consistency |
| **Core Service (Java)** | `make verify-java` | **682 passed** (`526` unit + `156` integration, `0` fail, `0` skip across `27` Maven modules) | `ArchitectureTest`, `FlywayMigrationIT` (`V001`–`V024`), `LearnerShadowingIT`, `GrammarToeicPracticeIT`, HTTP/OpenAPI contracts, domain policies |
| **AI Service (Python)** | `make test-ai` | **92 passed**, `2` skipped (`1.66s`) | FastAPI contracts, WhisperX/Kokoro/IPA runtimes, model residency (`2` test live Azure skip khi chạy offline) |
| **Data Importers** | `make test-data-import` | **154 passed** (`2.86s`) | Import & validate Lexicon (`1.4M+`), Vocabulary (`7,917`), Grammar (`752`), TOEIC (`75` tests + full audio/directions) |
| **Typecheck & Build** | `make typecheck`, `make build-web` | **PASS** (`vite build` in `1.11s`) | TypeScript strict check (Admin + Mobile) & Vite production bundle |
| **Admin Web Tests** | `make test-frontend` (Admin) | **328 passed** (`64` test files) | Vitest + RTL: Lesson Builder, Timing Editor, Pronunciation Pilot, Jobs SSE, Library |
| **Mobile App Tests** | `make test-frontend` (Mobile) | **453 passed** (`33` Jest suites / `228` tests + `225` `tsx --test` logic tests) | Jest + tsx: PKCE session, Media/YouTube engine, Watch/Dictation/Shadowing, Lexicon, Vocab SRS & 6 modes, Grammar, TOEIC 1–7 |

Pipeline CI tự động tại [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) chạy song song 4 jobs (`repository-policy`, `java`, `python`, `frontend`) trên mọi PR/push. Chi tiết đối chiếu yêu cầu xem tại [`traceability-snapshot.md`](traceability-snapshot.md) và [`docs/TESTING.md`](../TESTING.md).

### 4.3 Triển khai, Đóng gói & Tài liệu kỹ thuật (Chương 9)

- **Infrastructure as Code:** Docker Compose tách biệt cho phát triển và vận hành (`compose.dev.yml`, `compose.prod.yml`, `compose.gpu.yml`), Keycloak realm export tại `infra/keycloak`, và `Makefile` chuẩn hóa mọi thao tác từ `make init-env`, `make setup` đến `make check`.
- **Quản trị tri thức (Knowledge Transfer):** Mọi thành phần đều có README riêng (`apps/*/README.md`, `tools/data-import/README.md`, `infra/*/README.md`) và tài liệu OpenAPI sinh tự động tại [`docs/API_DOCS.md`](../API_DOCS.md).

### 4.4 Phối hợp nhóm & Lộ trình tiếp theo

- **Quy trình làm việc nhóm:** Branch theo feature (`feature/...`, `feat/...`, `codex/...`) → Pull Request → Review chéo & AI-assisted code review → CI gates xanh 100% → Merge vào `main`. Lịch sử git ghi nhận đóng góp xuyên suốt từ `09/2026` đến `12/2026` với `223+` commits trên `main` và hơn `62` Pull Requests.
- **Hạn chế & Hướng phát triển:** Các quyết định mở về ngưỡng KPI sản phẩm và vận hành production được theo dõi minh bạch tại [`docs/requirements/open-questions.md`](../requirements/open-questions.md). Các màn hình mở rộng còn lại của Mobile App (Curriculum/Home/Gamification trong PR `#65`, `#66`, cùng Analytics dashboard cá nhân và AI Tutor ngữ cảnh) đang được hợp nhất và hoàn tất cho đợt bảo vệ kế tiếp.
