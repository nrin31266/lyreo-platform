# Lyreo

Lyreo is an end-to-end AI-assisted English learning platform covering real-world listening & speaking lessons (Dictation, Shadowing, karaoke word alignment, contextual notes), a 1.4M+ headword Lexicon dictionary, CEFR-organized Vocabulary with SRS flashcards & Guess Word practice, Grammar & TOEIC L&R question banks, curriculum learning paths, and server-authoritative gamification.

## CS2028 · Project evidence

[Report and assessment map](docs/coursework/final-report.md) · [Development conversations](docs/coursework/evidence/conversations/README.md) · [AI Usage Log](docs/coursework/ai-usage-log.md) · [Learner research](docs/product/discovery.md#khảo-sát-trải-nghiệm-học-nghe-qua-bài-viết-công-khai) · [Requirements and tests](docs/coursework/chapter-03.md)

The [speech recognition study](docs/coursework/ai-usage-log.md#nhận-dạng-tiếng-nói-trên-48-mẫu-tổng-hợp) and [192-utterance noise robustness benchmark](docs/coursework/evaluation.md#3-độ-bền-nhận-dạng-tiếng-nói-dưới-nhiễu-nền-và-tốc-độ-nói-192-lượt) quantify ASR error modes before translation begins. The [translation experiment](docs/coursework/ai-usage-log.md#đối-chứng-prompt-dịch-câu) and [400-generation OPUS-100 evaluation](docs/coursework/evaluation.md#1-đối-chứng-trên-100-cặp-câu-anhviệt-400-lượt-sinh) package all raw outputs (including rejected JSONs) alongside a [deterministic surface anomaly audit](docs/coursework/evidence/translation-auto-audit.json) and a [live full-stack E2E smoke report](docs/coursework/evidence/fullstack-e2e-smoke.json). Verify all evidence checksums and metrics offline in one command: `python3 tools/research/verify_coursework_evidence.py`.

## Platform Status

| Component | Stack | Current Status |
|---|---|---|
| **Core Service** (`apps/core-service`, `modules/*`, `platform/*`) | Java 25, Spring Boot Modular Monolith, PostgreSQL, Flyway (`V001`–`V024`) | **Operational** — 17 business modules & 7 platform modules enforcing durable jobs, OIDC/RBAC, server-side scoring, and AI orchestration |
| **AI Service** (`apps/ai-service`) | Python 3.12, FastAPI, WhisperX, Kokoro TTS, eSpeak-ng, Azure Speech, LLM routing | **Operational** — Multi-provider routing (`LOCAL_WHISPERX`, `LOCAL_KOKORO`, `LOCAL_NLP`, `AZURE_SPEECH`, `DEEPSEEK`, `GROQ`, `GEMINI`) |
| **Admin Web** (`apps/admin-web`) | React, Vite, TypeScript, TanStack Query, shadcn/ui, SSE realtime | **Operational** — 18 operational workspaces including AI Lesson Authoring, Learner Preview, Pronunciation Assessment Pilot, Library & Jobs |
| **[Learner Web](apps/learner-web/README.md)** (`apps/learner-web`) | React, Vite, TypeScript, React Router, TanStack Query | **WEB-01** · EN/VI shell, direct navigation and Core connectivity. Sign-in and learning flows are [planned](docs/learner-web/TASKS.md). |
| **Mobile App** (`apps/mobile`) | React Native, Expo Router, TypeScript | **Core learning flows implemented** · [Mobile walkthrough & evidence](docs/coursework/final-report.md#5-kết-quả-và-cách-kiểm-tra-lại) · Core-brokered Keycloak authentication (`/api/v1/auth/*` via Core confidential client), 3-step onboarding, 5-tab shell, Real-world Lessons (Watch & Listen karaoke, DailyDictation progressive check, Shadowing `.m4a` + AI word/IPA scoring), Lexicon dictionary & audio, Vocabulary SRS flashcards / Guess Word / 6 practice modes & collections, Grammar & TOEIC L&R Parts 1–7 runner, learning paths, missions, progress, notifications and contextual Tutor. [Mobile QA](apps/mobile/QA.md) |

## Architecture Overview

```mermaid
flowchart TB
  classDef client fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#0f172a
  classDef auth fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#0f172a
  classDef core fill:#e0e7ff,stroke:#4f46e5,stroke-width:2px,color:#0f172a
  classDef ai fill:#d1fae5,stroke:#059669,stroke-width:2px,color:#0f172a
  classDef data fill:#ffe4e6,stroke:#e11d48,stroke-width:2px,color:#0f172a

  subgraph EDGE["1. Clients & Identity Edge"]
    Mobile["Mobile App\nExpo · React Native"]:::client
    Learner["Learner Web\nReact · Vite"]:::client
    Admin["Admin Workspace\nReact · Vite · SSE"]:::client
    KC["Keycloak Identity\nOIDC · JWKS · RBAC"]:::auth
  end

  subgraph CORE["2. Core Service — Spring Boot Modular Monolith (apps/core-service)"]
    CoreAPI["Core API & Realtime Gateway\nREST (RFC 9457) · SSE Job Stream"]:::core
    BizMods["17 Business Modules\nIdentity · Lesson · Speech · Lexicon · Vocab\nGrammar · TOEIC · Curriculum · Gamification · AI"]:::core
    Kernel["Platform Kernel & Contracts (platform/* · libs/contracts)\nSecurity · Durable Jobs · Storage · Cache · Modulith Events"]:::core
    CoreAPI --> BizMods --> Kernel
  end

  subgraph BACKING["3. AI Execution Cluster & Durable Data Plane"]
    AI["AI Service (FastAPI)\nWhisperX · Kokoro · eSpeak\nAzure Speech · LLM Routing"]:::ai
    PG["PostgreSQL 18 + Flyway (V001-V024)\nState · Job Queue · Audit Ledger\n1.4M+ Lexicon · 7.9K Vocab · 75 TOEIC"]:::data
    R2["Cloudflare R2 / Local Blob\nLesson Audio · Recordings"]:::data
  end

  Mobile -->|"Auth & REST (JWT)"| CoreAPI
  Learner -->|"Health check"| CoreAPI
  Admin -->|"OIDC PKCE"| KC
  Admin -->|"REST + SSE"| CoreAPI
  CoreAPI -->|"Confidential Client + JWKS"| KC
  Kernel -->|"Normalized AI Calls"| AI
  Kernel -->|"ACID & Lease Fencing"| PG
  Kernel -->|"Presigned Blobs"| R2
```

Core owns business intent, prompts, routing policies, and durable PostgreSQL state; FastAPI executes stateless technical AI inference and returns normalized outputs audited by Core.

## Demo Videos & Screenshots

### Short Walkthrough Demos

| AI Lesson Authoring, Learner Preview & Live Pronunciation Scoring | Platform Overview, Language Library & Learner Management | Mobile End-to-End Learning Journey (Android Emulator) |
|---|---|---|
| ![AI Lesson Authoring and Pronunciation Pilot Demo](docs/assets/demos/demo-ai-authoring-pronunciation.gif) | ![Platform Walkthrough Demo](docs/assets/demos/demo-platform-walkthrough.gif) | ![Mobile Learning Journey Demo](docs/assets/demos/demo-mobile-learning-journey.gif) |
| [Watch MP4 (1.2 MB)](docs/assets/demos/demo-ai-authoring-pronunciation.mp4) | [Watch MP4 (1.1 MB)](docs/assets/demos/demo-platform-walkthrough.mp4) | [Watch MP4 (483 KB)](docs/assets/demos/demo-mobile-learning-journey.mp4) |

### Mobile Learner App Screenshots

Captured on an Android emulator in Vietnamese with dark mode enabled. Expand a section to explore each flow, or select an image to view it at full size.

| Home | Learning paths | Path overview |
|:---:|:---:|:---:|
| [![Daily review, level and missions](docs/assets/screenshots/mobile/home.png)](docs/assets/screenshots/mobile/home.png) | [![Available English and TOEIC learning paths](docs/assets/screenshots/mobile/paths.png)](docs/assets/screenshots/mobile/paths.png) | [![Chapters and required activities for A2–B1 daily conversation](docs/assets/screenshots/mobile/path.png)](docs/assets/screenshots/mobile/path.png) |

<details>
<summary><strong>Lessons and English Tutor</strong></summary>

| Lesson library | Practice options | Watch & Listen |
|:---:|:---:|:---:|
| [![Audio and video lessons with practice progress](docs/assets/screenshots/mobile/lessons.png)](docs/assets/screenshots/mobile/lessons.png) | [![Lesson mode picker with completion counts](docs/assets/screenshots/mobile/modes.png)](docs/assets/screenshots/mobile/modes.png) | [![Timed transcript with Vietnamese translations](docs/assets/screenshots/mobile/watch.png)](docs/assets/screenshots/mobile/watch.png) |

| Dictation | Shadowing | English Tutor |
|:---:|:---:|:---:|
| [![Sentence input, playback controls and hints](docs/assets/screenshots/mobile/dictation.png)](docs/assets/screenshots/mobile/dictation.png) | [![Reference audio and voice recording controls](docs/assets/screenshots/mobile/shadowing.png)](docs/assets/screenshots/mobile/shadowing.png) | [![Suggested questions about the word hello](docs/assets/screenshots/mobile/tutor.png)](docs/assets/screenshots/mobile/tutor.png) |

</details>

<details>
<summary><strong>Vocabulary and dictionary</strong></summary>

| Vocabulary library | Vocabulary pack | Unit word list |
|:---:|:---:|:---:|
| [![Themed vocabulary packs and words due for review](docs/assets/screenshots/mobile/vocabulary.png)](docs/assets/screenshots/mobile/vocabulary.png) | [![Daily life units and study options](docs/assets/screenshots/mobile/pack.png)](docs/assets/screenshots/mobile/pack.png) | [![Illustrated words with pronunciation and translation](docs/assets/screenshots/mobile/unit.png)](docs/assets/screenshots/mobile/unit.png) |

| Word details | Dictionary search | Dictionary meanings |
|:---:|:---:|:---:|
| [![Pronunciations, meanings and examples for hello](docs/assets/screenshots/mobile/entry.png)](docs/assets/screenshots/mobile/entry.png) | [![Matching words and phrases for quarterly](docs/assets/screenshots/mobile/search.png)](docs/assets/screenshots/mobile/search.png) | [![English–Vietnamese definitions and save buttons for each sense](docs/assets/screenshots/mobile/lexicon.png)](docs/assets/screenshots/mobile/lexicon.png) |

</details>

<details>
<summary><strong>Flashcards and vocabulary practice</strong></summary>

| Personal notebook | Flashcard prompt | Answer and recall rating |
|:---:|:---:|:---:|
| [![Saved words and due reviews](docs/assets/screenshots/mobile/notebook.png)](docs/assets/screenshots/mobile/notebook.png) | [![Illustration and pronunciation for reader](docs/assets/screenshots/mobile/review.png)](docs/assets/screenshots/mobile/review.png) | [![Revealed meaning and four recall ratings](docs/assets/screenshots/mobile/flashcard.png)](docs/assets/screenshots/mobile/flashcard.png) |

| Practice modes | Guess Word | Choose the meaning |
|:---:|:---:|:---:|
| [![Flashcards, Guess Word and six practice formats](docs/assets/screenshots/mobile/practice-modes.png)](docs/assets/screenshots/mobile/practice-modes.png) | [![Word clues and an example sentence with a blank](docs/assets/screenshots/mobile/guess.png)](docs/assets/screenshots/mobile/guess.png) | [![Multiple-choice vocabulary question with audio](docs/assets/screenshots/mobile/practice.png)](docs/assets/screenshots/mobile/practice.png) |

</details>

<details>
<summary><strong>Grammar and TOEIC</strong></summary>

| Grammar topics | Session setup | Part 5 warm-up |
|:---:|:---:|:---:|
| [![Grammar catalog and daily Part 5 warm-up](docs/assets/screenshots/mobile/grammar.png)](docs/assets/screenshots/mobile/grammar.png) | [![Feedback mode, question count and subtopics](docs/assets/screenshots/mobile/grammar-topic.png)](docs/assets/screenshots/mobile/grammar-topic.png) | [![Sentence completion with four answer choices](docs/assets/screenshots/mobile/part-5.png)](docs/assets/screenshots/mobile/part-5.png) |

| TOEIC library | Practice by part | Full mock test |
|:---:|:---:|:---:|
| [![Practice tests filtered by year](docs/assets/screenshots/mobile/toeic.png)](docs/assets/screenshots/mobile/toeic.png) | [![Listening and reading parts available for selection](docs/assets/screenshots/mobile/parts.png)](docs/assets/screenshots/mobile/parts.png) | [![Seven-part test structure and time limits](docs/assets/screenshots/mobile/test.png)](docs/assets/screenshots/mobile/test.png) |

</details>

<details>
<summary><strong>Missions, progress and rewards</strong></summary>

| Missions | Study progress | Level rewards |
|:---:|:---:|:---:|
| [![Daily learning tasks and rewards](docs/assets/screenshots/mobile/missions.png)](docs/assets/screenshots/mobile/missions.png) | [![Activity summary and skill breakdown](docs/assets/screenshots/mobile/progress.png)](docs/assets/screenshots/mobile/progress.png) | [![XP progress, streak and level milestones](docs/assets/screenshots/mobile/rewards.png)](docs/assets/screenshots/mobile/rewards.png) |

| Achievements | Notifications | Plan and usage |
|:---:|:---:|:---:|
| [![Milestones to unlock and their rewards](docs/assets/screenshots/mobile/achievements.png)](docs/assets/screenshots/mobile/achievements.png) | [![Learner inbox and unread filter](docs/assets/screenshots/mobile/inbox.png)](docs/assets/screenshots/mobile/inbox.png) | [![Daily limits and features available on the free plan](docs/assets/screenshots/mobile/plan.png)](docs/assets/screenshots/mobile/plan.png) |

</details>

<details>
<summary><strong>Profile and settings</strong></summary>

| Learning goals | Avatar picker | App settings |
|:---:|:---:|:---:|
| [![Profile editor with level, daily study time and TOEIC target](docs/assets/screenshots/mobile/edit-profile.png)](docs/assets/screenshots/mobile/edit-profile.png) | [![Photo options and built-in avatars](docs/assets/screenshots/mobile/avatar.png)](docs/assets/screenshots/mobile/avatar.png) | [![Pronunciation voice, playback speed and local storage controls](docs/assets/screenshots/mobile/settings.png)](docs/assets/screenshots/mobile/settings.png) |

</details>

### Admin Workspace Screenshots

| Screen | Preview |
|---|---|
| **Platform Operations Overview** — Live learner metrics, study volume, content inventory, cohort weaknesses | ![Platform Overview](docs/assets/screenshots/01-overview.png) |
| **Real-World Lessons Catalog** — Published YouTube/Text/Audio lessons with CEFR & activity filters | ![Lessons Catalog](docs/assets/screenshots/02-lessons.png) |
| **AI Lesson Builder** — Multi-source lesson creation with translation, IPA, notes & activity presets | ![AI Lesson Builder](docs/assets/screenshots/03a-lesson-builder.png) |
| **Lesson Authoring Editor** — Interactive word/sentence timing, Reference IPA, Vietnamese translation & notes | ![Lesson Editor](docs/assets/screenshots/03b-lesson-editor.png) |
| **Learner Preview Drawer** — End-user View/Dictation/Shadowing preview with karaoke playback & annotations | ![Learner Preview](docs/assets/screenshots/04a-learner-preview.png) |
| **Live Pronunciation Assessment Scoring** — Kokoro audio scored via Azure Speech (`Overall 98`, `Accuracy 97`, `Fluency 100`, `Completeness 100`) with phoneme-level IPA breakdown | ![Pronunciation Scored](docs/assets/screenshots/04b-pronunciation-scored.png) |
| **Lexicon Dictionary** — 1.4M+ headwords with POS tags, sense curation & visibility controls | ![Lexicon Dictionary](docs/assets/screenshots/05-lexicon.png) |
| **Vocabulary Catalog** — 20 collections, 305 CEFR units & 7,917 curated entries | ![Vocabulary Catalog](docs/assets/screenshots/06-vocabulary.png) |
| **Grammar Question Bank** — 14 structured topics & 752 curated grammar questions | ![Grammar Bank](docs/assets/screenshots/07-grammar.png) |
| **TOEIC L&R Bank** — 75 full-length 200-question Listening & Reading practice tests | ![TOEIC Bank](docs/assets/screenshots/08-toeic.png) |
| **AI Providers & Routing** — Priority-ordered multi-provider model routing with masked credentials | ![AI Settings](docs/assets/screenshots/09-ai-settings.png) |
| **Background Processing Jobs** — Durable job history & SSE realtime status stream | ![Background Jobs](docs/assets/screenshots/10-jobs.png) |
| **Learner Profiles** — Onboarding status, TOEIC targets, study streaks & account governance | ![Learner Profiles](docs/assets/screenshots/11-learners.png) |

## Verification & Quality Gates

[CI snapshot at 95da63e](https://github.com/nrin31266/lyreo-platform/actions/runs/48912244820) recorded 1,764 passed and 8 skipped. See the [coursework report](docs/coursework/final-report.md) for the breakdown. The counts below describe the separate local verification recorded on 2026-12-12.

Automated verification runs locally via `Makefile` and on CI via [ci.yml](.github/workflows/ci.yml). The historical results cover the following suites.

- **Repository & Docs Guardrails (`make validate`, `make test-tooling`)**: Markdown link/ID integrity (`159` Markdown files), codebase invariants (`607` Java, `119` Python, `660` TS/TSX, `30` SQL), and `60` Python tooling tests.
- **Java Modular Monolith (`make verify-java`)**: `682` tests (`526` unit + `156` integration with Testcontainers) passing across `27` Maven reactor modules (`ArchitectureTest`, `FlywayMigrationIT`, `LearnerShadowingIT`, HTTP/OpenAPI contracts, domain policies).
- **AI Service & Data Importers (`make test-ai`, `make test-data-import`)**: `92` AI capability/runtime tests (`2` live-credential tests skipped offline) and `154` dataset pipeline tests passing.
- **Admin Web & Mobile (`make typecheck`, `make test-frontend`, `make build-web`)**: `328` Admin Web Vitest tests (`64` files), `228` Mobile Jest tests (`33` suites) plus `225` Mobile logic tests (`tsx --test`), full TypeScript typecheck, and Vite production bundle build passing.

## Repository map

| Path | Owner |
|---|---|
| `apps/` | Deployable Core, AI, Admin Web, Learner Web, and Mobile applications |
| `modules/` | Java business capabilities |
| `platform/`, `libs/` | Technical building blocks and shared Java contracts |
| `packages/` | Shared design tokens and translations |
| `tools/` | Data import utilities and retained research manifests |
| `infra/` | Local/deploy infrastructure assets |
| `docs/` | Product intent, requirements, architecture, and development guidance |

Start task-specific reading at [docs/README.md](docs/README.md). [AGENTS.md](AGENTS.md) is the engineering contract.

## First clone

Use the versions in `.java-version`, `.nvmrc`, and `package.json#packageManager`, plus Docker Compose and `uv` for Python projects. `make doctor` reports local readiness. The Maven Wrapper is included.

```bash
make init-env
# Add the team's R2 endpoint and credentials to apps/core-service/.env and tools/data-import/.env.
make setup
```

New environment files select the shared R2 bucket. Setup checks the storage settings, syncs dependencies,
starts PostgreSQL and Keycloak, imports all frozen datasets and seeds demo data. For isolated development
without R2 credentials, set `STORAGE_MODE=local` in both files before running `make setup` to seed demo
data with filesystem storage. `SKIP_DATA=1 make setup` skips the dataset import in R2 mode.

To install datasets separately:

```bash
make setup-data DATASET=lexicon        # Dictionary
make setup-data DATASET=grammar-toeic  # Grammar and TOEIC L&R
make setup-data DATASET=vocabulary     # Curated Vocabulary packs
make setup-data                        # Import all three frozen releases + run make seed
```

The second and third commands verify or reuse the shared R2 media if both environments select R2.
See the [Data Import guide](tools/data-import/README.md).
Application source runs on the host. With `make dev-infra` running, start Core, AI and Admin in one
terminal with prefixed logs, or start each process in its own terminal:

```bash
make dev                      # Core + AI + Admin by default
APPS="core learner" make dev  # Core + Learner Web
make core
make ai
make admin
make learner                  # http://localhost:5174
make mobile
```

`make dev` keeps each service's reload behavior. Ctrl+C or closing the terminal stops all of them;
Docker infrastructure keeps running until `make down`. Run `make mobile` separately when you need
Expo's interactive keys.

Local login details: [Development accounts](docs/ACCOUNT.md).

`make core` rebuilds saved Java/resources and requests a DevTools restart, including changes in
business modules. It follows your editor's save behavior; it does not change autosave settings.
See [Core development](apps/core-service/README.md#local-run-and-verification) for setup and reload details.

`make mobile` starts Metro. Install the Expo development build first using the [Mobile guide](apps/mobile/README.md).
With R2 configured, sample lessons and their audio are ready to use after setup. Use `make ai-local`
for tasks that need local models to generate audio or transcripts.

## Common commands

| Command | Purpose |
|---|---|
| `make init-env`, `make doctor`, `make deps` | Initialize and inspect local dependencies |
| `make dev-infra` | Start local PostgreSQL and Keycloak after initial `make setup` |
| `make db-shell`, `make db-reset` | Inspect DB or preview lesson-only reset; [scope and confirmation](docs/DEVELOPMENT.md) |
| `make db-recreate`, `make down-v` | Guarded destructive DB/volume operations; see the same guide |
| `make migrate`, `make seed` | Apply schema and seed reference data, learners, lessons, curriculum paths, and demo media |
| `make setup-data`, `make data-storage-check` | Import frozen datasets (+ `make seed` for `all`) or check media storage alignment |
| `make data-check`, `make data-fetch` | Verify or acquire the clean Grammar/TOEIC release |
| `make setup-media` | Install the Core YouTube downloader; FFmpeg/ffprobe required on the host |
| `make validate`, `make check` | Offline guards or full verification |
| `make validate-docs`, `make validate-repo`, `make test-tooling` | Target repository policy checks |
| `make test-java`, `make verify-java` | Java unit or integration verification |
| `make test-ai`, `make test-data-import` | Python project tests |
| `make lint-frontend`, `make typecheck`, `make test-frontend`, `make build-web` | Frontend checks and both web builds |
| `make e2e-learner` | [Playwright against live Core](docs/TESTING.md#8-learner-web) after `make build-web`, separate from `make check` |

The [development guide](docs/DEVELOPMENT.md) explains the local loop; [testing](docs/TESTING.md) explains evidence and test ownership.

## Local guides

[Core](apps/core-service/README.md) · [AI Service](apps/ai-service/README.md) · [Admin Web](apps/admin-web/README.md) · [Learner Web](apps/learner-web/README.md) · [Mobile](apps/mobile/README.md) · [Data Import](tools/data-import/README.md) · [Docker](infra/docker/README.md) · [Keycloak](infra/keycloak/README.md) · [Mobile UI](apps/mobile/README.md#ui-theme-ownership) · [i18n](packages/i18n/README.md) · [CS2028 Report](docs/coursework/final-report.md) · [AI Usage & Prompts](docs/coursework/ai-usage-log.md) · [Defense Guide](docs/coursework/defense-guide.md)
