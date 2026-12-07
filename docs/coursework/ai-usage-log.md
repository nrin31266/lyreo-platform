# AI usage log — documentation setup

> Coursework/report evidence only. Product, architecture, implementation, and test truth live in their canonical owners.

Mục đích: bằng chứng trung thực về AI hỗ trợ trong đợt migration docs đầu tiên. Không phải transcript
đầy đủ, đánh giá chất lượng model hay human approval.

## 2026-09-09 — Setup documentation ownership and drift checks

- Công cụ: Codex coding agent; model name/version cụ thể không được giao diện task cung cấp để xác nhận.
- Nhiệm vụ: đọc execution plan do người dùng cung cấp, kiểm kê repository ở commit
  `58ca5e7e6f960b4e3f15ddb165fb3169027d7e20`, chuyển master spec sang owner docs, tạo routing,
  requirements/stories/features/coursework, traceability/gaps và offline docs validator.
- Input: root `AGENTS.md`, 21 project docs, code/test/config entrypoints liên quan và execution plan
  ngoài repository. Plan ngoài repo không được biến thành tài liệu bắt buộc đọc về sau.
- Output: `AGENTS.md`, `docs/README.md`, `docs/DOCUMENTATION.md`, `docs/product/`,
  `docs/requirements/`, `docs/features/`, `docs/architecture/`, `docs/coursework/`, compatibility page,
  validator/tests và CI/Makefile wiring.
- Kiểm tra của AI: `make validate-docs` (`Markdown=62`), `make validate`
  (`Java=208 Python=24 TS/TSX=49 SQL=8`), 6 checker fixtures, `git diff --check`, master heading
  comparison `68/68`, alias/CI wiring checks và sáu routing simulations đều chạy exit 0 trong đợt
  setup. Các gate này không bao gồm Java suite, frontend build/typecheck, native/Docker hay live AI.
- Human review còn cần: product scope/YouTube, Dictation threshold, KPI/NFR thresholds, privacy/
  retention, TOEIC score source, Shadowing UX/wiring và mọi mục open trong gaps register.

AI đã hỗ trợ tổ chức, đối chiếu và draft. AI không thực hiện user research, không gọi paid model,
không tải dataset, không chạy native/live-provider integration và không có quyền tự ký approval sản phẩm.

## 2026-10-25 đến 2026-11-28 — Core Modular Monolith, AI Service & Admin Web Authoring (PR #31–#47)

- Công cụ: AI coding agents (Codex / Claude Code / Antigravity) kết hợp `AGENTS.md`, `.agents/skills/`, MCP và `codegraph.json`.
- Nhiệm vụ: Xây dựng kiến trúc 17 business modules + 7 platform modules (`V001`–`V021`), dịch vụ AI FastAPI (`WhisperX`, `Kokoro TTS`, `eSpeak-ng`, `Azure Speech`, LLM routing), công cụ import dữ liệu (`Lexicon`, `Vocabulary`, `Grammar`, `TOEIC`), và toàn bộ Admin Web (bao gồm AI Lesson Authoring, Learner Preview và Pronunciation Assessment Pilot).
- Kiểm chứng của con người: Rà soát PR `#31`–`#47`, bổ sung `V020__pr47_integrity_hardening.sql` và `V021__reconcile_wallets_and_seed_lesson_audio.sql` để khóa toàn vẹn dữ liệu, chạy `ArchitectureTest` và bộ test Core/AI/Admin.

## 2026-11-29 đến 2026-12-03 — Mobile Wave 1, Lexicon & Vocabulary Practice (PR #48–#54)

- Công cụ: AI coding agents hỗ trợ triển khai UI/state theo tài liệu bàn giao `docs/mobile/HANDOFF_AND_BACKLOG.md` và kiểm tra giao diện bằng Playwright/emulator.
- Nhiệm vụ: Hoàn thiện Mobile Wave 1 (5-tab navigation, OIDC PKCE, 3-step onboarding), Lexicon + phát âm (`MOB-10`), Vocabulary SRS Flashcards (`MOB-11`) và Guess Word (`MOB-12`).
- Kiểm chứng của con người: Xử lý strict PR review findings (`cb953ba`, `4e7324f`, `9c04497`), sửa lỗi script Android (`2a8abcf`) và retry UX (`6eef3f2`), pass 20 Jest test suites (`165` tests).

## 2026-12-08 — Final Verification, Media Showcase & Coursework Packaging

- Công cụ: Coding agent thực thi kiểm thử thực tế, Playwright/browser automation chụp 13 màn hình Admin Web live tại `localhost:5173`, `ffmpeg` dựng 2 video demo walkthrough (`.gif`/`.mp4`).
- Kiểm chứng: Chạy đầy đủ `make validate`, `make test-tooling` (`60` passed), `make test-java` (`506` passed across `27` Maven modules), `make test-ai` (`92` passed, `2` skipped), `make test-data-import` (`141` passed), `make typecheck`, `make test-frontend` (Admin `328` passed + Mobile `165` passed), `make build-web` tại commit `6922094`. Tổng hợp báo cáo cuối kỳ tại [final-report.md](final-report.md).
