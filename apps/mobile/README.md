# Lyreo Mobile

Expo SDK 57 + React Native 0.86 (New Architecture), Expo Development Client.

Mobile is the **learner experience**, providing dictation, shadowing, SRS vocabulary, TOEIC practice, and progress analytics.

Home links to the learner profile, paths, review queue, missions and progress. The other tabs
cover lessons, vocabulary, Grammar / TOEIC and notifications. The study tools dock provides
dictionary, Tutor and mission shortcuts on [eligible screens](src/features/chat/study-tools.ts).
See the [design system](DESIGN.md) for the active light and dark palettes.
Screens respect safe areas and keep the touch targets of compact controls accessible.
The `expo-font` plugin embeds regular through extra-bold Be Vietnam Pro, including Vietnamese
glyphs. Rebuild the development client after font, splash, icon or native dependency changes.

---

## 1. Quick Start Guide

Use Node.js 24+ and pnpm 12.3.1 through Corepack. The repository root `.nvmrc` pins the
recommended patch release used by CI, while other Node 24 patch releases remain supported.

> [!IMPORTANT]
> **Expo Go is NOT supported.** Lyreo requires native audio recording and background execution via `expo-dev-client`. You must have the **Lyreo Development Build** installed on your device or emulator before Metro is useful.
> **Metro Port**: Metro runs on port **8082** by default (to avoid port 8081 occupied by Keycloak).

### Environment Configuration

```bash
# From repository root:
cp apps/mobile/.env.example apps/mobile/.env
```

The Android emulator reaches Core at `http://10.0.2.2:8080`. For a physical Android device
connected by USB, use `adb reverse` and `http://localhost:8080`. Mobile uses Core for login,
registration and refresh. Core connects to Keycloak with the configured realm URL and issuer.

All four `EXPO_PUBLIC_*` values in `.env.example` are required. Mobile validates them at startup;
the Keycloak values are public metadata retained for browser-based flows. Keep secrets in Core.

---

## 2. Android Development (Linux CLI / No Android Studio needed)

### Prerequisites
- **JDK 17 LTS (canonical)** or 21 LTS for Android native compilation (matches EAS build image; Spring Boot 4 backend uses Java 25). `make android` automatically prioritizes JDK 17 when available.
- **Android Command-line Tools** (`adb`, `emulator`). If not installed yet:
  ```bash
  curl -fsSL https://dl.google.com/android/cli/latest/linux_x86_64/install.sh | bash
  ```
  Verify your environment:
  ```bash
  make android-check
  ```

### First-Time Android Setup (Run once)

```bash
# 1. Create the canonical emulator (Medium_Phone · Android 36.1 16KB)
make emu-create

# 2. Start the emulator in a dedicated terminal (Terminal 1)
make emu

# 3. Build & install the Lyreo Dev Build into the running emulator (Terminal 2)
make android

# 4. Start Metro bundler (Terminal 2; use `make mobile-c` to clear Metro cache)
make mobile
```

`make android` builds/installs without starting Metro. Expo does not allow `--port` together
with `--no-bundler`; select the development server separately using `make mobile`, then press
`a` in that terminal to open the Dev Client on port **8082**. If Expo's install step opened a
default server URL on 8081, reconnect through Metro; 8081 belongs to Keycloak in Lyreo.

### Daily Android Workflow

1. **Terminal 1** (Start emulator):
   ```bash
   make emu
   ```
2. **Terminal 2** (Start Metro):
   ```bash
   make mobile
   ```
   Press `a` in the Metro terminal or tap the **Lyreo** app on the emulator. Metro hot-reloads all TSX, components, and Tailwind styling instantly.

### Physical Android via USB (no emulator)

With USB debugging enabled and the device authorized, confirm `adb devices -l` lists it. Set
`EXPO_PUBLIC_API_BASE_URL=http://localhost:8080` in the ignored `apps/mobile/.env`, then run:

```bash
adb reverse tcp:8080 tcp:8080   # Core
adb reverse tcp:8082 tcp:8082   # Metro
make android                     # First install or native dependency change
make mobile                      # Start Metro; open Lyreo on the phone
```

Start PostgreSQL, Keycloak, and Core using the root development workflow before testing login.
Re-run `adb reverse` after reconnecting the phone. If multiple devices are listed, select the
physical device explicitly with `adb -s <serial>` (and `ANDROID_SERIAL=<serial>` for the install).

---

## 3. iOS Development (EAS Cloud / No macOS or Xcode needed on Linux)

### First-Time iOS Setup (Run once per physical iPhone)

```bash
# 1. Register your iPhone UDID (interactive EAS cloud flow)
make ios-device

# 2. Build the Development Build in EAS Cloud
make ios-build

# 3. Open the install URL printed by EAS in Safari on your iPhone and tap "Install"

# 4. Start Metro bundler on your PC
make mobile
```

### Daily iOS Workflow

1. Start Metro on your PC:
   ```bash
   make mobile
   ```
2. Open the **Lyreo** app on your iPhone (ensure your phone is on the same Wi-Fi network).

---

## 4. When to Rebuild vs When Metro Hot-Reloads

| Change Type | Action Needed |
|---|---|
| Editing `.tsx` screens, components, UI, styles | **Hot-reload** (`make mobile` is enough) |
| Updating translation strings in `@lyreo/i18n` | **Hot-reload** (`make mobile` is enough) |
| Changing `EXPO_PUBLIC_*` in `.env` | Restart Metro (`make mobile`) |
| Adding/removing npm packages with native code | Rebuild (`make android` or `make ios-build`) |
| Modifying Expo config plugins in `app.json` | Rebuild native app |
| Upgrading Expo SDK version | Rebuild native app |

---

## 5. Architecture & Native Code Policy

- **Continuous Native Generation (CNG)**: `apps/mobile/android/` and `apps/mobile/ios/` are **generated build artifacts** derived from `app.json` and `package.json`. They are intentionally git-ignored. Do not commit manual edits inside those folders; declare native changes via Expo config plugins instead.
- **UI Foundation**: Uses NativeWind v4 (Tailwind v3.4), consuming semantic light/dark tokens from its local `src/theme`.
- **Internationalization**: Uses `@lyreo/i18n` for shared EN/VI resources.
- **Navigation**: Expo Router route groups separate public and authenticated screens. Root
  `Stack.Protected` guards derive only from `SessionProvider` status.
- **Security & Storage**: The access token stays in memory. Mobile stores the refresh token in
  `expo-secure-store` and gets a fresh token pair from Core at session bootstrap. Logout ends the
  local session and asks Core to revoke the Keycloak refresh token. Theme and locale use `AsyncStorage`.
- **API**: Feature code uses the shared authenticated client in `src/api`. It refreshes once and
  retries once on `401`, then invalidates the session. Core RFC 9457 errors are normalized with
  their stable code, field violations and correlation ID.
- **Native authentication**: Sign in with an email or existing username. New learners enter an
  email, password and display name, then start three-step onboarding. The
  [Core auth contract](../../docs/architecture/http-api-contract.md#mobile-native-authentication)
  and [Keycloak setup](../../infra/keycloak/README.md#3-local-setup) cover the server-side flow.
- **Typecheck**:
  ```bash
  pnpm --filter @lyreo/mobile typecheck
  ```
- **Foundation tests**:
  ```bash
  pnpm --filter @lyreo/mobile test
  ```
- **MOB-27**: [Export checks and device QA worksheet (Vietnamese)](QA.md).

---

## 6. Common Troubleshooting

| Issue | Cause & Solution |
|---|---|
| **`/dev/kvm: Permission denied`** | Add your user to the KVM group: `sudo usermod -aG kvm $(whoami)`, then log out and back in. |
| **Port 8081 already in use** | Keycloak runs on 8081. Mobile Metro runs on port **8082** by default to avoid conflicts. `make mobile` automatically uses 8082. |
| **Android native build fails on Java 25** | Android Gradle Plugin (AGP) requires JDK 17 (or 21 LTS). Install JDK 17 via SDKMAN (`sdk install java 17.0.14-tem`). `make android` automatically prioritizes JDK 17. |
| **Emulator cannot reach backend services** | In the Android emulator, `localhost` refers to the emulator itself. Use `10.0.2.2` to access host services (e.g. `http://10.0.2.2:8080` for Core). |


## UI theme ownership

See [Mobile design system](DESIGN.md) for the palette, typography, gutters, icon rules, and native layouts used by the app.

Mobile owns its presentation foundation in `src/theme`:

- `primitives.ts` owns the primitive palette, brand metadata and foundation exports.
- `foundation.json` owns spacing, radius, motion and typography; NativeWind reads it directly.
- `semantic.ts` owns native-compatible Light and Dark roles. The theme provider publishes the solid
  colors as RGB channels for NativeWind opacity modifiers and keeps native color values available to components.
- `assets/brand` uses the Lyrebird head for the app icon, splash and authentication header. The
  transparent expressions in `assets/mascot` share a 320×320 frame across Light and Dark.

Feature code uses semantic roles for both Light and Dark. Repository validation restricts raw
colors and direct primitive access to the token owners. Profile offers quick theme and language
controls and, in development, direct links to the UI Kit Gallery and Media Lab. Open the gallery
from the Home avatar through Profile. Its Navigation category previews the Home header, Free and Plus
avatars, and the tab bar with unread notifications. The gallery also includes study patterns, Light
presets, type, controls, feedback states, and all 26 mascot expressions. Media Lab exercises playback,
recording, video and offline states. Learning Settings saves changes as learners make them.
The inset tab bar uses native blur on iOS. Android paints an opaque backdrop behind the dock
and system inset. Compact English labels keep full screen names available to screen readers.
Admin owns its theme CSS and status colors. Mobile and Admin share translations through `@lyreo/i18n`.

### Shared study components

Use [`src/components/study`](src/components/study) for presentation shared by study flows. The
calling feature supplies localized labels, selected states, and callbacks. Media playback, drafts,
scoring, and progress updates belong to the feature or its existing service.

| Upcoming learner work | Reuse |
| --- | --- |
| Lesson library, Home, collections, and notifications | `SearchInput`, `ListItem`, `Badge`, `EmptyState`, `ErrorState`, `Skeleton` |
| Watch/listen, dictation, and shadowing | `TranscriptCue`, `StudyPassage`, `WordBank`, `ActionFooter`, and the [media controls](src/media) |
| Vocabulary practice, grammar, and TOEIC | `ChoiceRow`, `StudyProgress`, `StudyPassage`, `WordBank`, and `QuestionGrid` for one question group or section at a time |
| Curriculum, rewards, and learner progress | `StudyProgress`, `ProgressRing`, `Badge`, `StatTile`, `AlertBanner` |
| Profile, settings, and plan | `Avatar`, `Input`, `Switch`, `Sheet`, and the [upgrade prompt](src/features/entitlement/upgrade-prompt-sheet.tsx) |
| Tutor context and history | `ListItem`, `Input`, `MarkdownText`, `LoadingState`, `ErrorState` |

## Dictionary navigation (MOB-10)

The Vocabulary tab opens the dictionary without adding a sixth tab. Route constants and
builders are owned by [`src/navigation/routes.ts`](src/navigation/routes.ts):

- `buildLexiconSearchRoute(query?)` opens `/(app)/lexicon`; `q` preserves query case.
- `buildLexiconEntryRoute({ entryId }, { senseId?, surface? })` opens a search result.
- `buildLexiconEntryRoute({ headwordId }, { senseId?, surface? })` opens a resolved Lesson link
  through `GET /api/v1/lexicon/by-headword/{headwordId}`. Pass exactly one identity; neither is
  a curated Vocabulary entry ID. Unresolved Lesson surfaces should open search instead.
- `senseId` selects a readable mode for the requested sense and highlights it; `surface` supplies the search
  recovery action if the link is unavailable. Back preserves the caller's navigation stack and
  falls back to Vocabulary when opened without history. The Lesson owner controls playback focus.

The implementation lives in `src/features/lexicon`. It reads live learner APIs, preserves search
ranking and separates source meanings by reading mode; see the
[Lexicon requirements](../../docs/requirements/lexicon-vocabulary.md).
Pronunciation buttons resolve a recording-specific Core playback descriptor on user intent, then
reuse MOB-04's authenticated file cache and one `file://` player. Source `audioUrl` is never passed
to the downloader. Preparing uses a 75-second JSON timeout, longer than Core's 60-second processing
budget; pronunciation file downloads opt into a 30-second cancellable native deadline. Switching
recording, leaving the screen or backgrounding stops playback and
invalidates pending autoplay. Attribution is recording-specific; source failures remain visible.

Core pronunciation bytes use the shared AssetStore selected by `STORAGE_MODE` (R2 for team dev).
Configure it as described in [Configuration](../../docs/CONFIGURATION.md#dictionary-recording-cache).
No new native dependency is required. Do not rebuild the Dev Client for this change.

Saved-state uses bounded `POST /vocabulary/saved-items/status` batches and the shared
`['vocabulary','saved-items']` invalidation prefix. It matches exact sense identity, not headword;
lookup failures are unknown and saving remains idempotent. Lesson callers use the existing route
builders and their own media-focus lifecycle; no route/tab contract changes are required.
TTS remains deferred under [OQ-009](../../docs/requirements/open-questions.md#oq-009--dictionary-tts-fallback-acceptance).
Device playback and shared R2 verification must be reported separately from fixture tests.

Pronunciation offers one-tap regional choices only for eligible protected recordings. Each IPA is
shown with its own source variant; additional recordings/readings remain available in disclosure.
Source/license links remain directly accessible after preparation. Raw file/revision metadata is
secondary. The search header stays stable while typing and clearing remains available during loading.
Signed-in searches use per-learner recents. Changing the query removes stale hits immediately.
Inside the study tools sheet, Back restores the search and its list after opening a definition.
Returning from Tutor history keeps an unsent draft. Choosing a conversation starts a separate thread view.

## Session recovery and study time

Grammar and TOEIC stop pending answer checks when the session unmounts. A stale revision triggers
a fresh read while the session is active. A checked answer from Core takes precedence over a retry.
Vocabulary practice checks expiry on resume and at the deadline. Due and flashcard reviews share
one countdown for server throttling and the retry time stored with a pending review.

[Study time](src/features/study-time/practice-store.ts) batches active practice in memory. A retry
reuses the exact seconds and idempotency key. New seconds wait for the next batch. The local
daily total survives restart, but unsent requests are in memory. Core assigns accepted batches
to the UTC day. See the [API contract](../../docs/architecture/http-api-contract.md).

## Curated Vocabulary (MOB-11)

Vocabulary keeps the Dictionary entry point and browses real Packs → Units → Entry detail through
`src/features/vocabulary`. Pack detail uses one catalog response with units and pack-wide mode
availability; Unit detail supplies entry content and five protected media URLs. No row-by-row detail
fetch or client eligibility calculation is needed. Pack progress comes from the server. Missing or
forbidden covers use the shared authenticated image fallback.

Routes/builders live in `src/navigation/routes.ts`: `buildVocabularyPackRoute`,
`buildVocabularyUnitRoute`, `buildVocabularyEntryRoute`. Each route validates UUID parameters.
Entries are selected within their fetched Unit; a curated entry ID is never used as a Lexicon ID.
The Dictionary action opens `buildLexiconSearchRoute(term)`. Sense saves use `ENTRY_SENSE` batch
status and `SaveWordButton`; existing saved-items cache invalidation remains shared with MOB-10/14.

Entry playback uses MOB-04's file cache and a single player. The cache identity includes entry ID,
revision and asset ID. Only matching Core endpoints receive auth. Selection, entry/revision changes,
navigation blur and app background invalidate pending autoplay. FEATURE content is hidden when
entitlements are no longer granted or a protected refetch fails; cached bytes cannot bypass that gate.

The eight practice modes display server question counts and honest unavailable states; their gameplay
belongs to MOB-12/13. Pack availability checks eligibility without building exercise payloads, using
the full Pack distractor pool. `MIXED` is the union of the six standard modes, excluding Guess Word.

Pack and Unit details open `buildVocabularyFlashcardRoute({ packId | unitId, scope, limit })`.
`vocabulary-flashcards` owns setup → a fixed queue snapshot → confirmed-review summary. Setup reads
`GET /vocabulary/flashcards`; `DUE_AND_NEW`/`ALL`, counts, order and interval previews come from Core.
The limit is 1..200; no pagination, `entryIds` filtering or whole-Pack-in-one-session promise is added.
Editing the limit keeps the last confirmed summary while the input is empty/invalid. A valid limit
is applied after 350 ms or on blur/submit; starting waits for the matching limit/scope query.
The front reveals no meaning before flipping. Back content reuses Entry detail and its single MOB-04
player. Leaving warns about the unreviewed queue. Only the pending review can be recovered after a
restart; a session queue is intentionally memory-only. `AGAIN` does not insert an extra queue item.

`flashcard-review-coordinator.ts` synchronously locks the rating handler and durably writes an intent
before POST. `flashcard-pending-store.ts` scopes one intent by normalized Core URL and learner UUID
in existing AsyncStorage. It stores identity, rating, expectedReviewCount, key and optional receipt;
no token, credentials or card content. The composition root registers its logout purge even when the
Flashcard route has never mounted. Serialized writes and a generation guard prevent late responses
from resurrecting purged state. Disk failure blocks submission. A success receipt is kept until UI
consumption, so receipt recovery needs no further POST. Recovery is explicit, never auto-replayed.
An already confirmed receipt or terminal rejection can be acknowledged from setup even if its old
Unit is hidden or access has changed. This clears only that known outcome, never an uncertain
request, and does not add it to the new session's review count. Large fonts and review-error states
use a single scrolling study surface so content, recovery controls and ratings cannot overlap.
A definitive 400/404/422 rejection during study also offers an explicit safe session end, even if
the old Entry/Unit/Pack can no longer be loaded. It acknowledges only the known rejection and keeps
confirmed counts unchanged. Storage acknowledgement failure leaves recovery blocked; an uncertain
timeout/network response never enables this action. Failed pending-store restoration has an explicit
retry action and blocks new ratings until restoration succeeds.
Rating controls use two columns normally and one column with wrapping labels at font scale 150%+.
Pack/Unit/Entry accessibility labels include available metadata and progress. Flipping preserves the
interactive target and announces the side; new-card announcements include position and word only.
Missing Entry images reserve no placeholder space; loading/failure of a valid protected image still
uses the shared media fallback. This behavior is shared by Flashcard backs.
An uncertain pending request can be explicitly confirmed from setup using its durable tuple without
first fetching the old card. Core still checks authentication/authorization; a rejected request can
then be cleared, while an uncertain result or access denial remains pending. Recovery never rebuilds
the old queue or counts a previous review as part of a new session.

Core retains idempotency receipts for 24 hours. Retry preserves the exact tuple/key, including after
that window; `expectedReviewCount` still protects a previously committed review. A `STALE_REVISION`
does not prove the old review succeeded: Mobile requires an explicit fresh read before allowing a
new rating and does not count it as confirmed. `IDEMPOTENCY_CONFLICT` also requires explicit reload;
429's Retry-After deadline survives remount. Uncertain network/server failures keep ratings locked.
401 refresh stays in the shared ApiClient. Logout intentionally purges pending state.

Confirmed reviews invalidate only affected Pack/Unit/deck and existing Gamification/Analytics keys.
They neither compute rewards nor report Unit/Curriculum completion. Curated SRS never uses personal
`vocabulary_card` review endpoints. Slice filtering, practice gameplay and cross-device session
continuation remain follow-ups. No native dependencies/configuration or Dev Client rebuild required.

### Saved word management (MOB-14)

A tap saves a new word; a long press opens the collection picker before saving. For a saved
card, both the bookmark and the toast action load [its current memberships](../../docs/architecture/http-api-contract.md#batch-saved-vocabulary-state)
on demand. Deploy the Core read endpoint before Mobile. If the read fails, retry it instead
of assuming the default collection. A one-to-one move uses Core's transaction; for multi-select,
destinations are added before removals and a partial failure reloads the actual selections.

Device QA: save one sense from a lesson, reopen it in the dictionary and use **Change**.
Move it to a second collection, close and reopen the picker, and verify only that collection
is checked. Try an offline read and retry, and confirm that leaving a save in flight does
not open the picker on the next word. Check the fixed action with a long list, keyboard,
large text and both themes. Use disposable test cards only for confirmed deletion.

## Guess Word (MOB-12)

`practice-types.ts`, `practice-api.ts`, `practice-session-coordinator.ts` and
`practice-session-store.ts` own the GUESS_WORD session engine. Pack/Unit detail open
`vocabulary-guess` for setup, one text-input question at a time, server feedback and submit summary.
Existing Dictionary and Flashcard rails remain available. No native dependency or Dev Client rebuild
is needed.

The coordinator owns a synchronous command lock for create/hint/check/give-up/submit. It writes a
learner/backend-scoped pending intent before POST, freezes the answer/revision/key and resolves it
through fresh GET session state before allowing another command. Only create, hint and submit send
idempotency keys. Hint retries preserve the exact key and do not infer success from hint count.
Check recovery consumes server `checkedFeedback`; no local answer comparison or reward is used.
Conflicting revisions require explicit refresh/acknowledgement, never automatic rebasing of a rating.
429 Retry-After is persisted across remount. A POST followed by a failing GET is still uncertain,
not a rejected mutation. Storage failures fail closed.

The existing AsyncStorage holds a session pointer and at most one command (including the learner's
typed answer when needed for check retry), not question content or answer keys. It is learner-private
device data, cleared on logout/401 through the existing purge registry; it is not encrypted secret
storage. Serialized writes and generation guards prevent late network/disk work from resurrecting
purged state. Call `suspend()` on blur/background and `restore()` on focus; a cancelled request
remains pending until reconciled. A create intent older than the 24-hour idempotency window cannot
be replayed: an explicit `abandonExpiredCreate()` can clear that expired pointer without claiming
success or reconstructing the old session. This is not a history browser or whole-session draft queue.

`vocabulary-guess-route.ts` reserves a validated create/resume contract, including Unit-only
`VOCABULARY_REVIEW` context on the implemented `/(app)/vocabulary-guess` route. Empty,
oversized or truncated slices are rejected. The coordinator verifies actual returned coverage;
an incomplete slice never becomes a playable Curriculum session. It does not mark any item complete.
`practice-queries.ts` supplies read-only session query options and invalidation after confirmed
submit for Vocabulary, Curriculum, Gamification and Analytics; projections may still be pending.

The API boundary rejects malformed Guess payloads, pre-check pronunciation/answer fields and
feedback for unchecked questions. `unitId` identifies the curated source Unit, not a Lexicon ID;
later saving must use an actual selected sense and the existing batch saved-state/SaveWordButton.
The [HTTP session contract](../../docs/architecture/http-api-contract.md#guess-word-session-recovery-mob-12)
owns exact DTO/revision semantics. Plus-revocation policy remains in
[OQ-010](../../docs/requirements/open-questions.md#oq-010--vocabulary-session-entitlement-revocation).

The screen suspends commands on blur/background and restores the server state on focus. Input
identity is stable across hints, revisions and refetches; unsent drafts stay in the mounted screen,
not a cross-restart draft queue. Navigation confirms leaving an open session, preserves uncertain
operations and never submits implicitly. Confirmations also guard Give Up and submitting unchecked
questions. The summary classifies actual server feedback into correct, wrong, gave-up and unanswered;
it neither estimates rewards nor updates SRS. A submitted Curriculum session reads its matching path
item up to three times per focus; only an explicit server COMPLETED status is displayed as complete.

Only a post-reveal action mounts the source-meaning picker. A shared Unit query deduplicates sources,
current entitlement gates protected content, and each actual sense supplies its own ENTRY_SENSE
identity/revision to SaveWordButton and batch saved-state. Current source content is labeled as such,
not asserted to equal the pinned question. Pronunciation is optional and uses the existing Media
Engine after reveal; source changes, navigation, background and loss of access stop playback.
Question images use only the question's protected entry/asset IDs with a generic clue label and a
current Pack/entitlement gate. No Unit or Lexicon answer data is read into an unrevealed question.
