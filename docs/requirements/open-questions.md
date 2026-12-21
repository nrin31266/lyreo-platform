# Open questions

Only unresolved product or architecture decisions belong here. Implementation tasks and test gaps belong in the work tracker. Historic `gap-*` anchors preserve inbound links; `OQ-*` is the canonical ID.

<a id="gap-001--youtube-p0-hay-sau-lesson-mvp"></a>
## OQ-001 — YouTube in the first Lesson release

- **Status**: resolved, 2026-10-25
- **Decision**: YouTube-first Admin authoring; Text/Audio UI and mobile playback/practice deferred.
  See [D-024](../DECISIONS.md#d-024--integrated-youtube-lesson-authoring-and-free-only-research-2026-10-25).

<a id="gap-002--nguong-hoan-thanh-dictation-70"></a>
## OQ-002 — Dictation completion threshold

- **Status**: open
- **Type**: decision-needed

[Lesson requirements](lesson.md#dictation) distinguish attempt score from completion, but do not approve a passing threshold. Product ownership must define the threshold or policy before completion events and rewards rely on it. The current scaffold value is implementation evidence only.

<a id="gap-007--kpi-va-nguong-nfr-chua-duoc-chot"></a>
## OQ-003 — NFR targets and success metrics

- **Status**: open
- **Type**: decision-needed

The [PRD](../product/prd.md) and [non-functional requirements](non-functional.md) do not set measurable latency, availability, learning outcome, or model quality targets. Collect a baseline and decide targets before claiming compliance.

<a id="gap-008--toeic-scaled-score-conversion-table"></a>
## OQ-004 — TOEIC scaled score conversion

- **Status**: open
- **Type**: decision-needed

[TOEIC requirements](grammar-toeic.md#toeic) allow explicitly labeled estimates for complete Full Tests. Select the provenance and versioning policy for any official conversion table.

<a id="gap-011--ingestion-portable-lesson-source"></a>
## OQ-005 — Portable Lesson source ingestion policy

- **Status**: closed, 2026-10-25
- **Decision**: integrated Admin authoring replaces the standalone ZIP workflow; portable package
  ingestion is outside this phase. The standalone source and hooks were retired on 2026-10-26 after
  replacement regression coverage and functional OIDC publication/read-only verification; remaining
  local workstation artifacts were purged at the owner's request on 2026-10-31. Human teaching/timing
  quality and independent billing checks remain
  separate unverified gates. See [Lesson Build](../features/lesson-build.md).

## OQ-006 — Production versus deploy terminology

- **Status**: open
- **Type**: question

`compose.prod.yml` and `scripts/verify-prod-env.sh` imply a production contract. Decide whether they describe true production or a deployable baseline before renaming or documenting production guarantees.

## OQ-007 — Lesson exercise selection and publication

**Status:** Admin authoring/publication resolved; learner experience remains open.

Accepted Admin behavior includes optional full-transcript support, budgeted notes, enum profile,
keep-by-default independent practice selection, deterministic Dictation support preview and atomic
immutable publication. No checkbox fabricates listening or pronunciation review. Editable copies
preserve originals; published deletion is recoverable and retains learner history. See
[FR-LSN-008](lesson.md#fr-lsn-008--contextual-generation-and-candidate-review).

Still decide learner presentation and dictation/shadowing feedback, missions/achievements and reward
abuse controls. This phase creates no learner attempts or per-sentence coins. Self-service subscription
entitlements/default policies are deferred.

<a id="oq-008"></a>
## OQ-008 — Bộ từ cá nhân

**Status:** open. Chủ sản phẩm cần chốt bộ mặc định cho thao tác lưu nhanh, một nghĩa có thuộc nhiều bộ, chính sách giữ từ khi xóa bộ cuối và phạm vi tùy chỉnh bìa. Bộ cá nhân phục vụ quản lý từ đã lưu. Luồng Học sở hữu phiên học và lịch ôn. [Yêu cầu Vocabulary](lexicon-vocabulary.md#fr-voc-001--save-and-review-card)

## OQ-009 — Dictionary TTS fallback acceptance

**Status:** deferred for MOB-10 by the owner in [PR #49](https://github.com/nrin31266/lyreo-platform/pull/49) (2026-12-01). FR-LEX-003 includes on-demand device/server TTS fallback. MOB-10 phase 3 explicitly
prioritizes real source recordings and defers TTS, with no AI provider integration. Missing/broken
recordings remain unavailable, never silently synthesized or substituted across regions/scopes.
Recording-only behavior is accepted for this milestone. Full FR-LEX-003 TTS acceptance remains open;
before implementing it, product must specify supported locales/regions, explicit
reading scope, synthetic labeling, privacy and server cost/quota policy if applicable.
See [pronunciation strategy](lexicon-vocabulary.md#fr-lex-003--pronunciation-audio-strategy).

## OQ-010 — Vocabulary session entitlement revocation

**Status:** open, Owner confirmation required. MOB-12 phases 0–2 retain the existing learner-owned
session snapshot behavior: creation checks Pack entitlement; session reads/hint/check/submit do not
re-evaluate catalog visibility or membership. Protected media and saved-word operations continue
to enforce their own current access checks. The mobile handoff describes snapshot continuation,
but does not explicitly settle mid-session membership revocation versus catalog hiding. Confirm
whether an already-created text practice session may finish after Plus expires, or whether a
new server-side session gate is required. Do not silently substitute the MOB-11 catalog gate for
that decision. See the [session contract](../architecture/http-api-contract.md#guess-word-session-recovery-mob-12).

## OQ-011 — Guess Word retry semantics

**Status:** resolved by sonhv's explicit implementation approval, 2026-12-03. New opt-in GUESS_WORD
v2 sessions allow unlimited wrong attempts under existing rate limits/expiry; only correct/Give Up
locks and reveals a question. Legacy sessions retain their behavior and unknown attempt metrics.
Check uses a durable idempotency receipt, revision per accepted intent and server-owned counters.

Preserve eventual-correct `correctCount`/`accuracyPercent`, existing Submit/Curriculum coverage and
reward/event consumers. Add separate first-attempt, assisted/unassisted, retried, Give Up and unfinished
statistics; do not alter SRS or reward rules. Confirm unfinished Submit in Mobile. Exact projection,
receipt recovery, counter definitions and compatibility are owned by the
[HTTP contract](../architecture/http-api-contract.md#guess-word-session-recovery-mob-12).
OQ-010 remains open; this decision does not extend Plus access.

## OQ-012 — Public Learner Web discovery

**Status:** open. Which public pages, if any, need search indexing at scale, and what rendering
strategy would meet that need? [D-044](../DECISIONS.md#d-044--learner-web-application-2026-12-21)
covers the learner application. Public discovery can be decided independently.

## OQ-013 — Learner Shop and owned items

**Status**: open. Before WEB-24–27 can ship, product and architecture owners must define the
catalog and item types, diamond pricing and sale windows, ownership and expiry semantics, inventory
quantities, purchase receipt and atomic wallet/ledger behavior. Core currently exposes gamification
balance and ledger only. Do not infer purchase policy from Admin diamond adjustment.

## OQ-014 — Learner support and public content ownership

**Status**: open. Define the owner and HTTP contract for generic learner reports, ratings, feedback,
attachments, ticket lifecycle, learner notifications, public help/changelog content and voluntary
donation configuration. Until then, Learner Web may show static help and an explicitly unconfigured
Donate state, but must not display a recipient, QR, payment method or claim a resolved ticket.

## OQ-015 — Cross-client draft recovery

**Status**: open. Define which open drafts are recoverable across Web, Mobile and devices, how a
learner chooses among concurrent sessions, and which server revision is authoritative. Assessment
sessions already support server reads by ID, so Web exposes a resume URL for Grammar and TOEIC.
Lesson, Vocabulary, Shadowing and private notes need their owners to document equivalent contracts.

### WEB-24 implementation decision (2026-12-21)
The first vertical slice seeds three non-currency catalog items with fixed diamond prices. Purchases are learner-owned inventory quantities, recorded in `shop_purchase`, and debit the existing diamond ledger atomically using the required `Idempotency-Key`. The seed has no sale windows, stock cap, gifting, or payment gateway. Theme rental expiry and consumable semantics are implemented by the WEB-25–27 follow-up migration. Prices are illustrative until product owners close OQ-013.

### WEB-26 Streak Freeze decision (2026-12-22)

`streak-freeze` is a consumable. A learner may spend one item on one past UTC calendar day
that has no study fact and sits between the two adjacent effective study days. The request
must include `protectedDate` and a UUID `Idempotency-Key`. The server serializes by learner,
rejects future/today, studied, duplicate, or non-bridging dates, decrements inventory and
records an immutable `streak_freeze_use` row atomically. A retry with the same key and payload
returns the original use. The item does not create XP, Diamonds, mission progress, or a study
fact. Admin sale configuration, price and replacement of a broken multi-day streak remain
under OQ-013 and are deliberately out of this slice.
