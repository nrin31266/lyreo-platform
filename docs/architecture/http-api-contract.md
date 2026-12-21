# Core HTTP API contract

Core public APIs use versioned `/api/v1/**` paths. Current endpoints and DTO schemas are owned by code and generated OpenAPI. Breaking wire changes require a new path version or an explicit compatibility plan.

## Successful responses

Return typed resources or DTOs directly, without a global success envelope. Use `200` for a successful query/update with body, `201` for synchronous creation, `202` for accepted asynchronous work, and `204` for successful work without body. Async acceptance includes a `Location` pointing to the durable status resource; clients may query that resource even when realtime updates are unavailable.

## Errors

Public failures use RFC 9457 Problem Details with `application/problem+json`. Include safe `type`, `title`, `status`, `detail`, `instance`, stable uppercase `code`, and `correlationId`. Validation failures may include field violations. Never expose stack traces, provider raw errors, credentials, or private storage references. Unexpected infrastructure failures return a safe `500` with `INTERNAL_ERROR`; generic Java exception classes are not globally mapped to client 4xx responses.

Bearer authentication failures on protected APIs return `401` with `AUTHENTICATION_REQUIRED` and the appropriate Bearer challenge. Authenticated requests lacking authority return `403` with `ACCESS_DENIED`. Rate limits return `429` with `RATE_LIMITED` and `Retry-After`. Intentional not-found and state-conflict outcomes use explicit application errors. Bean Validation checks transport shape; domain and application layers enforce business invariants.

## Correlation and DTO boundaries

Accept a bounded, sanitized `X-Correlation-Id` or generate one. Return the same value in the response header and Problem Details and propagate it through logs and downstream work. Clear request-local logging context after each request.

Domain/application models remain HTTP-agnostic. Public transport uses explicit API DTOs and does not expose persistence entities or internal workflow plans. Authorization checks stay server-side.

## OpenAPI ownership

Core generates OpenAPI from the implemented HTTP boundary. Development/test may expose the descriptor and Swagger UI; production disables them by default unless deliberately enabled in a controlled environment. The generated descriptor is the source for current endpoint and schema inventory.

## Mobile native authentication

Mobile sends JSON to the following Core endpoints without an `Authorization` header.
Successful token responses use `Cache-Control: no-store` and return
`{accessToken, refreshToken, expiresIn, tokenType}`. `expiresIn` is in seconds and
`tokenType` is `Bearer`. Store and send the new refresh token after each refresh.

| Method and path | Request | Result |
| --- | --- | --- |
| `POST /api/v1/auth/login` | `{identifier, password}`, where identifier is an email or username up to 254 characters | `200` with tokens |
| `POST /api/v1/auth/register` | `{email, password, displayName}` with email up to 254 characters, password 8–1024 characters and trimmed name 1–80 characters | `201` with tokens |
| `POST /api/v1/auth/refresh` | `{refreshToken}` | `200` with rotated tokens |
| `POST /api/v1/auth/logout` | `{refreshToken}` | `204` after best-effort Keycloak revocation |

Login accepts a non-blank password up to 1024 characters. Refresh and logout accept a non-blank
token up to 16,384 characters. Keycloak creates learner accounts using trimmed, lowercase email
as username and the display name as first name. Registration sets the email verified until
email verification is available. The first authenticated Learner request provisions Core's
user and profile as needed. If account creation succeeds and token issuance fails, the account
can sign in later with the registered credentials.

| HTTP | RFC 9457 code | Meaning |
| --- | --- | --- |
| `400` | `REQUEST_VALIDATION_FAILED` | Missing or invalid input, with field violations when available |
| `400` | `WEAK_PASSWORD` | Keycloak rejected the registration password policy |
| `401` | `INVALID_CREDENTIALS` | Keycloak rejected sign-in credentials |
| `401` | `INVALID_REFRESH_TOKEN` | Keycloak rejected a stale, revoked, or invalid session token |
| `403` | `ACCOUNT_LOCKED` | A validated learner account or session is blocked |
| `403` | `LEARNER_ROLE_REQUIRED` | A validated identity lacks the learner role |
| `409` | `EMAIL_ALREADY_REGISTERED` | The email is already in use |
| `429` | `RATE_LIMITED` | The request exceeded its bucket, with `Retry-After` in seconds |
| `503` | `SERVICE_UNAVAILABLE` | Authentication provider or verified token issuance is temporarily unavailable |

Login and register share a separate per-remote-IP bucket of 15 requests per minute by default
(`API_AUTH_RATE_LIMIT_TOKENS_PER_MINUTE`). Refresh and logout use the general Core API limiter.
Keycloak enforces its brute-force and refresh-token policies in addition to the Core limits.

## Job observation

`GET /api/v1/jobs` (Admin only) returns `{items,total,page,size}`, ordered by creation descending,
with optional `status` (state enum or `ACTIVE`) and exact `type` filter. Page is zero-based; size
is 1–100, default 20. Detail/list add nullable `nextRetryAt`, `errorCode`, safe `errorMessage`,
`ownerModule` and `ownerReferenceId`. Config snapshots, lease ownership and credentials remain private.

`GET /api/v1/jobs/{id}` and authoring job summaries expose additive `createdAt`, nullable `startedAt`
and nullable `finishedAt` timestamps from persisted state. Elapsed time semantics and the
Admin-only SSE event/snapshot boundary are owned by the [jobs protocol](background-jobs.md).

## Learner announcements

`GET /api/v1/notifications` requires `LEARNER` and accepts zero-based pagination and filter
parameters (`page`, `size`, `unreadOnly`), returning `{items, total, page, size, hasMore, unreadCount}`.
Items are filtered to active published announcements matching the learner's current Free/Plus tier,
global `ALL` announcements, or `SELECTED` announcements addressed to their ID. Each item contains
`id`, `title`, `body`, `category`, nullable `publishedAt`, `read`, nullable `readAt`, and nullable `actionRoute` (optional in-app route such as `/lessons/{lessonId}?mode=WATCH`).
`POST /api/v1/notifications/{id}/read` and `POST /api/v1/notifications/read-all` return `204 No Content`
and record multi-device read state in `learner_notification_read`.

Admin authoring uses `/api/v1/admin/notifications`. `targetAudience` accepts `ALL`, `FREE`,
`PLUS` or `SELECTED`. `SELECTED` requires `recipientIds` with 1–100 directory learners.
Creating without `status` saves a draft. Editing without `status` preserves it.
Creating or transitioning to `PUBLISHED` requires an explicit `targetAudience`.
Admin responses also include `recipientLabels` in the same order as `recipientIds`.
Publishing `STUDY_REMINDER` with `ALL` is rejected. Once the publication time has arrived,
the audience, selected recipients and original publication time are fixed.

`GET /api/v1/admin/notifications/activity` returns `{items,page,hasNext}` with 30 entries
per zero-based page. An optional `category` filters `MEMBERSHIP`, `ACCOUNT`,
`NOTIFICATION`, `REWARD` or `OTHER`. The feed presents membership transitions,
account changes, announcement edits, manual Diamond adjustments, global reward policy updates (`REWARD_POLICY_UPDATED`), and quota configuration changes.
`NOTIFICATION_SCHEDULED` entries include the planned timestamp in `scheduledFor`.
For accounts awaiting Keycloak sync, the feed includes the most recent lock or unlock request.
## Admin classification and source media

All endpoints below require ADMIN. `/api/v1/admin/lesson-channels/sync-configuration` returns
`{configured: boolean}` only; no credential is exposed. Channel listing includes `visible`, `lessonCount` (excluding deleted lessons) and
`linkedLessonCount` (including them). `DELETE /api/v1/admin/lesson-channels/{id}` returns 204 after
removing an empty channel, 404 if absent, or 409 if lessons or active synchronization prevent deletion.
It preserves source/media caches and job history; see [FR-LSN-009](../requirements/lesson.md#fr-lsn-009--admin-catalog-and-classification).
`PUT /api/v1/admin/lesson-channels/{id}/visibility` accepts `{visible: boolean}` independently of
lesson visibility. Catalog items retain `visible` for the individual setting and add `channelVisible`
and `effectiveVisible`; the latter also requires publication. Categories remain CRUD only.

Under `/api/v1/admin/lesson-authoring`:

- `GET /voices`: `{defaultVoice, voices: [{id, name, accent, gender, sampleAvailable}],
  sampleText, sampleJobId, sampleStatus, sampleProgress, sampleError}` from internal Kokoro discovery
  and the stored sample manifest. Gender is `FEMALE|MALE`, accent `US|UK`.
- `POST /voices/samples`: `202 {jobId}` for one idempotently active `VOICE_SAMPLE_PREPARE` job;
  retries reuse valid samples. No credentials or object keys are returned.
- `GET /voices/{voice}/sample`: stored `audio/wav`, Admin only, no-store; never invokes TTS.
  Missing/damaged samples return 404. The picker can request regeneration and surface job errors.
- `POST /text-drafts`: `{title?, text, voice, categoryIds, description?, imageUrl?, options?, startProcessing?}` → `201` review document; `startProcessing=true` atomically enqueues TTS and the chain, otherwise saves only.
- `PUT /{id}/voice`: `{revision, voice}` → updated review document with stale audio invalidated.
- `POST /{id}/synthesize`: `{revision}` → `202 {lessonId, jobId}` plus job Location.
- `POST /audio-sources`: multipart `file` → `201 {id, durationMs, contentType}`. Maximum file
  size is 30 MiB; malformed, unsupported or over-duration audio fails validation.
- `GET /audio-sources/{id}` returns the same source metadata for refresh/resume.
- `POST /audio-drafts`: `{title?, sourceId, startMs, endMs, categoryIds, description?, imageUrl?}` → `202 {lessonId, jobId}`.
- `GET /audio-sources/{id}/audio` and `GET /{id}/audio` serve private source/canonical audio to
  authenticated Admin, with `Cache-Control: no-store`. Storage keys are never API input/output.

Existing YouTube creation requests remain unchanged. Review documents add `sourceType`, nullable
`audioSourceId`, `ttsVoice`, `audioReady` and opaque `audioVersion`; `videoId` is nullable for non-YouTube drafts and `endMs`
is nullable until Text synthesis succeeds. Existing revision/job fences cover new operations too.
The browser uses the authenticated HTTP client to fetch media and revokes temporary object URLs.

Creation titles are optional for all source modes; Core supplies source-derived non-empty titles.
Category responses retain `name` and add `translations: {locale: name}`. Category POST/PUT accepts
`{name, translations?}`; omission preserves existing translations for legacy clients. UI falls back
to `name` when its locale has no translation. Invalid locale/name entries return validation errors.

## Lesson authoring and publication

Admin endpoints use `/api/v1/admin/lesson-authoring/{id}`. Source creation accepts optional options
before starting the explicit full chain. POST `/run` selects missing source preparation, alignment
or CONTENT and enables continuation. PREPARE/TTS/ALIGN checkpoints and successor enqueue share a
fenced transaction. Cancelled/lost leases/new revisions cannot commit or enqueue; completed inputs
prevent duplicate successors. Text never runs STT. No AI runs on GET, editing or save.

| Method/path | Request and result |
| --- | --- |
| `PUT /transcript` | `{revision,sentences:[{id?,text}]}` saves full transcript, no AI |
| `POST /cancel` | `{revision}` stops chain continuation and cancels its active job under the draft lock |
| `POST /run` | `{revision}` starts/continues affected chain; 202 `{lessonId,jobId}` |
| `PUT /changes` | `{changes:{revision,voice?,options?,profile?,sentences:[{id?,text,content?,cloze?,clozeManual}]},metadata?}` atomic batch save; returns draft |
| `PUT /content-options` | `{revision,options}` saves normalized capabilities/budget/accent, no AI |
| `POST /content` | `{revision}` CONTENT only, valid current timing required; 202 with job Location |
| `PUT /sentences/{sentenceId}/content` | `{revision,content}` manual translation/IPA/annotations/activity selections |
| `PUT /content-profile` | `{revision,cefr,contentType}` manual enum-validated profile |
| `GET /readiness` | `{ready,blockers:[code or sentence-specific detail]}` no writes |
| `POST /publish` | `{revision}` server-validated atomic immutable snapshot, publisher subject/time; idempotent after publication |
| `POST /duplicate` | `{revision}` new editable lesson/sentence IDs, shared media/current content, no AI |
| `GET /jobs/{jobId}/diagnostics` | scoped Admin-only expiring private artifacts and invocation IDs |

Draft job entries additionally expose `attemptCount` and nullable `result` (version 1: checkpoint
recording time/revision, sentence/word/audio totals, timed sentence count, feature coverage,
notes, selections and warnings). These are historical saved checkpoints, including reused results,
not counts of newly generated items. `usage` adds optional `invocationId`, `capability`, `status`
and `fallback`; absent legacy values remain unknown. Results are durable; raw diagnostics expire.

All mutations reject stale revisions and active conflicts; published learning content is immutable.
`content` contains translation/IPA/review-warning, vocabulary/grammar spans and independent activity
booleans. `cloze` contains easy/medium token indexes, version, original text and SHA-256 textHash;
manual targets are validated and supersede automatic ones until stale. No learner attempt is created.
Metadata inside `/changes` includes its separate `version`; the whole transaction rolls back on conflict.

Responses expose contentComplete/contentNeeded, budget caps, enum profile/stale markers, read-only
statistics, sentence raw/display IPA/version, exclusions/reasons, contentWarnings and cloze targets.
GET computes readiness/staleness without persisting normalization. Legacy hidden draft rows remain
visible and participate in full alignment. Explicit saves/alignment normalize old hidden flags.
Generated output never sets human-review revisions. Legacy `/approve`, `/karaoke-review` and
`/content-review` remain compatibility writes and are not publication prerequisites; content-review
validates data without pretending to record listening or pronunciation checks.

Missing translations/IPA block readiness at the affected sentence; invalid generated notes are
excluded with visible warnings, retaining other validated features. Malformed JSON and truncation
remain distinct failures. Retry only missing/stale data. Retired `generate`, `ipa`, `options`,
`replace-generated` and `candidates` writes remain unmapped; SEMANTIC/IPA jobs cannot execute/commit.
Timing errors retain sentence=N prefixes where available and all existing window/coverage checks.

Diagnostics return real recorded job/invocation evidence, sanitized and size/retention bounded.
Expired/old jobs return an empty list, not fabricated server logs. There is no arbitrary log-file API.

### Admin Shadowing pronunciation pilot

Under `/api/v1/admin/lesson-authoring/{lessonId}/sentences/{sentenceId}/pronunciation-attempts`,
`GET ?revision=N` returns the saved reference range plus `maxDurationSeconds` and
`maxUploadBytes`. `POST` accepts multipart `revision` and `audio` with a UUID
`Idempotency-Key`. It returns `202 {attemptId,jobId,expiresAt}` and an attempt Location.
The same owner, key and payload replay the accepted attempt. A stale revision on a new submission
or reuse of a key with a different payload returns 409.

Owners can read `GET /api/v1/admin/pronunciation-attempts/{id}`, fetch its private WAV via `/audio`,
and request cancellation via `POST /cancel`. Status comes from the background job. A successful job
returns a v1 result with `SCORED` or `NO_SPEECH`, nullable scores, and optional word and phoneme
intervals. A reference word carries a zero-based `referenceIndex` into the tokenized
`referenceText`. Insertions carry a null index and appear in alignment order. Reads require the
Admin role and the creating JWT subject. Unknown, expired and other
Admins' attempts return 404. An accepted attempt keeps its reference text and revision through
later edits. The UI can play the reference while its saved revision remains current.

Catalog `/api/v1/admin/lessons` accepts status/source/category/channel/cefr/activity filters.
`status=DELETED` includes only soft-deleted lessons; AI_FAILED identifies current failed processing.
Items include metadata version, draft revision, deleted/processing/aiFailed flags and profile/activities.
Metadata/visibility writes carry version, DELETE uses `?version=N`, and POST `/{id}/restore` takes
`{version}`. Draft deletion is permanent only without active jobs/history; published deletion is soft
and restoration is hidden. Shared source/media and learning history are retained.

`PUT /{id}/text` accepts `{revision, text}` for an existing TEXT draft. Core validates the same
10,000-character/1,000-sentence limits, splits the source consistently and preserves unchanged
sentence identities. Source edits invalidate generated audio/timing/review; saving never invokes AI.
The source action may save and then explicitly enqueue `/synthesize` with the returned revision.

## Admin vocabulary catalog

Admin routes under `/api/v1/admin/vocabulary` operate on the imported study catalog.

| Method and route | Contract |
| --- | --- |
| `GET /packs` | Ordered packs, bilingual titles, unit and entry counts, visibility and revision. |
| `GET /packs/{id}/units` | Ordered units, CEFR level, entry count, visibility and revision. |
| `GET /entries` | Optional `packId`, `unitId`, and literal, case-insensitive `q` of at most 120 characters for word or meaning. Zero-based `page` defaults to 0. Returns `{items,total}` with 30 rows per page. |
| `GET /entries/{id}` | Bilingual definitions, examples and collocations, optional TOEIC context notes, opaque media IDs, visibility and revision. Load media through the authorized content-media file endpoint. |
| `PUT /packs/{id}`, `PUT /units/{id}`, `PUT /entries/{id}` | Replace editable fields with the read revision. Returns 204 when saved and 409 if the revision conflicts. After editing an example, its prior recording is detached. |

The catalog endpoints require Admin authorization. The Learner SRS API keeps its existing contract.

The entry list accepts `review` values `ALL`, `NEEDS_REVIEW`, `MISSING_VI`,
`MISSING_SYNONYMS`, `MISSING_ANTONYMS`, and `HIDDEN`. Entries are ready for study by
default; `NEEDS_REVIEW` filters items explicitly flagged by an administrator for
follow-up. The entry summary reports pronunciation preview, sense count, and effective
visibility, including its parent pack and unit. Unit edits accept an optional CEFR level
and preserve the existing level when omitted.


## Library administration and learner cutover

Admin library roots are `/admin/lexicon`, `/admin/grammar/{topic|subtopic|bank}`,
`/admin/assessment-items` and `/admin/toeic` under `/api/v1`. They support list/detail and corrections to existing content,
`PUT /{id}/draft {revision,content}`, publish `{revision}` (optional `reason`, at most 2,000 characters), status `{revision,status}`,
history/audit and restore `{revision,publicationId}`. Stale mutations return 409. Restore creates a
new immutable publication. `DELETE /{id}?revision=N` permits unpublished unreferenced drafts only.

Grammar/assessment/TOEIC `/page` returns `{items,total,page,size}` (zero-based page, size 1–100);
array list routes remain available for existing callers. Lexicon `/count` returns the exact filtered
total and `/browse` uses opaque `after`/`before` cursors. `tail=true` reads the final page, with
bounded `skip` (0–90) for its neighbouring pages; no deep offset is used. Admin uses one numbered
paginator with first/last pages and ellipses across catalogs. Search debounces 300 ms and resets
pagination; filters and page anchors are encoded in the URL.
Admin document DTOs include `hasUnpublishedChanges`; unchanged publication requests return the
current document without allocating another revision. Visibility changes do not count as content edits.
TOEIC accepts only FULL_TEST content with 200 placements in the standard Part ranges.
Restoring a TOEIC publication also validates its structure and current publication blockers.
`GET /admin/toeic/source-review` returns active-source passage issue locations for review deep links.
`GET /admin/toeic/{id}/preview` returns the saved test and its published question content keyed
by placement ID. The Admin can filter this read-only preview by section or Part without
opening a learner session. An unavailable question is omitted from the question map.
`GET /admin/grammar/review` lists current structural issues (`id,title,kind,code,parentId`), separate
from immutable import reports. `GET /admin/grammar/{kind}/{id}/check` validates saved metadata and
pinned question revisions, returning `{code,questionId,number}` issues without changing content.

Lexicon filters include type/POS/translation/state, Grammar access/state, TOEIC access/year/state
and current quality-report status. `POST /bulk-preview` accepts `{items:[{id,revision}]}` and reports current
revisions/usages. `/bulk-status` applies `{items,status}` atomically for 1–100 unique targets.

Content enters these catalogs through the offline dataset pipeline. Export is `GET /{id}/export?format=json|csv`; CSV is a lossy
simple-field interchange, rejected for known complex annotation/media cases. Formula-leading CSV
cells are escaped. TOEIC export uses versioned JSON; it retains complete related groups.

Question/Lexicon `/{id}/ai` list/start durable suggestions. Async responses include job Location.
Accept checks base/accepted revision and only selected fields, with per-suggestion idempotency.
Dictionary requests include `{revision,senseIds,brief,operation}` with MATCH, TRANSLATE or EXAMPLE
(legacy SUGGEST remains readable). Accept is `{revision,index,mode}`; translation mode must be
REPLACE or APPEND. Suggestions include senseId/field/value and nullable candidateId plus reason.
Admin translation DTOs retain sourceContext/origin for review; learner translations omit them. Learner senses expose only the source name, language-keyed definitions and stable sense ID, without raw source locators.
TTS requests include operation TTS, supported voice, optional itemId scope and `reviewed=true`; output is a synthetic
asset requiring preview/accept. AI never changes a supplied answer or publishes content.

`/admin/content-media` uploads decoded bounded audio/images, returning opaque metadata. Authorized
`/{assetId}/file` serves a Resource (including framework byte-range responses), no-store/nosniff.
Dataset package installation is operator-only. See the [import guide](../../tools/data-import/README.md).

Learners use `/grammar/catalogs/{kind}` and `/toeic/catalog` plus detail/start-session endpoints.
Grammar catalog summaries expose the Vietnamese title and `titleEn` for locale-aware display.
The Lexicon detail's `readingModes` lists available `en-vi` and `en-en` views.
`/assessment-sessions` provides private history/detail, optimistic answer saves and idempotent submit.
Open DTOs omit answer keys and transcripts; submitted results carry pinned grading evidence.
Media authorization requires membership in that learner's session. Sessions remain resumable for
24 hours despite later publication/hiding. Obsolete source scaffold discovery/direct-submit controllers
and service stacks are removed; old stored attempts and schema remain preserved.


### Current library quality and TOEIC context

`GET /admin/toeic/{id}/quality` and `GET /admin/grammar/{kind}/{id}/quality` return the latest
report (nullable). POST starts a durable check and returns 202 with jobId/Location. Reports include
status, revision/fingerprint, rulesVersion, checkedAt and issues `{code,severity,location,message,href}`.
Changed dependencies or rules invalidate older reports. Cancelled/failed jobs never imply pass;
publication validates current saved content on the server.

`/admin/toeic/{id}/questions/{placement}` reads/edits a question in test context. Draft mutations
carry test/question revisions; AI uses the current saved Part, placement, transcript and documents.
Saving pins the question publication into that test draft; publishing the whole test is separate.
Learner sessions keep the publication/question/media evidence captured at start.

<a id="learner-profile-onboarding-and-admin-directory"></a>
## Learner profile, onboarding and Admin directory

Admin can read the directory field `toeicTargetScore`. The Admin profile has no write route for this field.

Account routes under `/api/v1/admin/learners/{learnerId}/account` require a Lyreo Admin.
`GET` returns `management`, `locked` and `syncPending`.
`PUT /password` accepts `password` and `changeOnNextLogin` and returns 204.
`PUT /lock` requires `locked` and accepts an optional `reason` of up to 500 characters.
If the current Keycloak account eligibility cannot be verified, Core returns `503` without changing the lock.
A response with `syncPending: true`
means Core has blocked access and the Keycloak operation requires a retry.
Locked accounts and tokens issued before the account was reopened receive `401`.

Self-service routes require `LEARNER` and derive ownership from the authenticated
JWT subject. Admin directory routes require `ADMIN`.

| Operation | Contract |
|---|---|
| `GET /api/v1/learner/profile` | Returns `{userId,onboarded,profile}`. Before completion, `profile` is null. |
| `PUT /api/v1/learner/onboarding` | Accepts `{goal,currentLevel,dailyMinutes}` and optional nullable `toeicTargetScore` (10–990, step 5). Returns the saved profile DTO directly. Repeat requests return the current DTO and keep later edits. |
| `PATCH /api/v1/learner/profile` | Returns the updated profile DTO directly. Omitted fields keep their values. Null clears `displayName` or `focusArea`. Before completion, returns `409`. |
| `GET /api/v1/admin/learners` | Accepts `query` (name/email, case-insensitive literal substring, max 120 characters), optional `status=PENDING\|COMPLETED`, zero-based `page` (default 0), and `size` (default 20, 1–100). Returns `{items,total,page,size}` ordered by first-seen time descending and then learner ID descending. |
| `GET /api/v1/admin/learners/{learnerId}` | Returns a directory entry or `404`. Directory entries contain `learnerId`, `displayName`, `email`, `firstSeenAt`, `onboardingStatus`, `onboardingCompletedAt`, `goal`, `currentLevel`, `dailyMinutes`, `focusArea`, `avatarPreset`, and `avatarUploadId`. Unset values are null. |
| `PATCH /api/v1/admin/learners/{learnerId}` | Changes `displayName` and/or `avatarPreset` and returns the directory entry. Only learners already in the directory are editable. |
| `GET /api/v1/learner/profile/avatar` and `GET /api/v1/admin/learners/{learnerId}/avatar` | Return the uploaded PNG for the authorized viewer, or `404` when the profile uses initials or a preset. |
| `PUT /api/v1/learner/profile/avatar` and `PUT /api/v1/admin/learners/{learnerId}/avatar` | Accept a multipart `file` and return the updated profile DTO or directory entry, respectively. Learner uploads require a completed onboarding. |

Writes accept `goal` values `CONVERSATION`, `WORK`, `TOEIC`, and `UNDECIDED`.
`currentLevel` accepts `A1`, `A2`, `B1`, `B2`, `C1`, `C2`, and `UNKNOWN`.
`dailyMinutes` is an integer from 5 to 240. Profile edits can also set `displayName`
(trimmed, at most 80 characters, blank clears it) and `focusArea` (`LISTENING`,
`SPEAKING`, `VOCABULARY`, or `GRAMMAR`). Existing stored values remain readable.
The existing preferences endpoints own preferences. Editing a profile and completing
onboarding leave saved preferences intact.

Profile DTOs and directory entries expose nullable `avatarPreset` and
`avatarUploadId`. Clients render initials when both are null. Admin chooses a stable
background color from the learner ID. The picker groups preset IDs by collection:

| Collection | Preset IDs |
|---|---|
| Animals | `BEAR`, `PANDA`, `RED_PANDA`, `KOALA`, `LION`, `PENGUIN`, `GIRAFFE`, `ORCA`, `TOUCAN` |
| Flowers | `FLOWER_HEATHER`, `FLOWER_CLIMBING_LILY`, `FLOWER_CHRYSANTHEMUMS`, `FLOWER_ROSES_LILACS`, `FLOWER_IRISES`, `FLOWER_POTTED_PANSIES` |
| Characters | `PEEP_CURLS`, `PEEP_BEANIE`, `PEEP_BUN`, `PEEP_HEADSCARF`, `PEEP_LONG_HAIR`, `PEEP_QUIFF` |
| Comics | `COMIC_MILO`, `COMIC_LUNA`, `COMIC_NOVA`, `COMIC_KYO`, `COMIC_MIKA`, `COMIC_ARI` |

The earlier `CAT`, `DOG`, `FOX`, and `RABBIT` presets remain valid in the API.
Admin displays initials for these saved presets.
Setting a preset or clearing it with null replaces the current avatar. Uploads
accept JPEG and PNG up to 2 MiB and dimensions up to 4096 pixels per side. Core
stores one metadata-free 256 × 256 PNG per learner. Use `avatarUploadId` as the
avatar revision when fetching authorized image bytes.

First successful use of a Learner API records `firstSeenAt` once. A learner is
listed even before completion. Keycloak remains the role authority and Identity
provides the email snapshot through the `identity_user_directory` read view.

### Mobile examples

A first profile read returns:

```json
{"userId":"6eca0ef7-d80d-42e5-b694-d010a45ac233","onboarded":false,"profile":null}
```

Complete onboarding with:

```json
{"goal":"CONVERSATION","currentLevel":"A2","dailyMinutes":10}
```

The completion response is a profile DTO. A later GET wraps this same DTO in
`{userId,onboarded:true,profile}`.

```json
{
  "learnerId":"6eca0ef7-d80d-42e5-b694-d010a45ac233",
  "displayName":null,
  "currentLevel":"A2",
  "goal":"CONVERSATION",
  "dailyMinutes":10,
  "focusArea":null,
  "avatarPreset":null,
  "avatarUploadId":null,
  "preferences":{
    "preferredAccent":"US",
    "translation":"AFTER_ATTEMPT",
    "sentenceIpa":"TAP_TO_SHOW",
    "vocabularyNotes":"AFTER_ATTEMPT",
    "grammarNotes":"AFTER_ATTEMPT",
    "thoughtGroups":true,
    "karaokeHighlighting":true,
    "properNounHints":true,
    "defaultPlaybackSpeed":1.0
  },
  "starterSuggestion":{"topic":"CONVERSATION","difficulty":"BEGINNER","dailyMinutes":10}
}
```

To edit, send `{"displayName":"Mai","focusArea":"LISTENING","dailyMinutes":15}`.
The response has the same DTO shape with the new fields and
`"starterSuggestion":{"topic":"CONVERSATION","difficulty":"BEGINNER","dailyMinutes":15}`.
A following GET returns the updated DTO in its wrapper.

## Learning, Entitlement, Curriculum, Gamification, Analytics & Chat Extensions

All protected endpoints use `BearerAuth` (`Authorization: Bearer <JWT>`) and return RFC 9457 Problem Details (`LyreoProblemDetail`) with explicit machine-readable error codes and structured extension fields:

| HTTP Status | `code` | Extra Problem Details fields | Client action |
|---|---|---|---|
| `401` | `AUTHENTICATION_REQUIRED` | — | Refresh the session token once or re-authenticate |
| `403` | `ACCESS_DENIED` | — | Wrong role (e.g., `LEARNER` calling `/api/v1/admin/**`) |
| `403` | `FEATURE_ENTITLEMENT_REQUIRED` | `featureKey` | Show feature upgrade / locked state |
| `403` | `QUOTA_EXCEEDED` | `featureKey`, `limitType`, `limit`, `remaining`, `resetAt` | Display quota limit & UTC ISO-8601 `resetAt` |
| `409` | `STALE_REVISION` | `currentRevision` | Reload latest server state before retrying edit/save |
| `409` | `SESSION_EXPIRED` | `expiredAt` | Offer starting a new study/assessment session |
| `409` | `IDEMPOTENCY_CONFLICT` | — | Reject mutation replay with changed payload under same `Idempotency-Key` |
| `413` | `PAYLOAD_TOO_LARGE` | — | Reject oversized uploads above server multipart limits |
| `429` | `RATE_LIMITED` | `Retry-After` header | Respect per-client API rate limit backoff |
| `503` | `SERVICE_UNAVAILABLE` | — | Upstream execution / transient dependency unavailable |

All paginated collection endpoints standardize on `{items, total, page, size, hasMore}` (with `balance` also included on `/api/v1/gamification/ledger`, and `unreadCount` on `/api/v1/notifications`).

### Lexicon pronunciation playback

- Search/detail have no upstream or storage I/O. A non-null pronunciation `audioEndpoint` means
  the recording is eligible for Core playback, not a promise that its external source is reachable.
  Imported recording `assetId` remains optional; source/variant/group identities do not change as
  the runtime cache warms. Published editorial assets keep the existing audio path.
- `GET /api/v1/lexicon/{id}/pronunciations/{pronunciationId}/playback` prepares only the requested
  recording and returns `{audioEndpoint, audioVersion, attribution}` with `Cache-Control: no-store`.
  `attribution` contains `title`, `author`, `credit`, `licenseName`, `licenseUrl`, `sourcePage`,
  `sourceRevision`, `modified`; it is plain text plus validated public links. Existing editorial
  assets may return null attribution; their published provenance remains in detail. Legacy HTTP
  license hyperlinks on the official Creative Commons/GNU hosts are preserved as source metadata;
  they are never backend fetch targets. Mobile opens these public attribution links over HTTPS.
- `GET /api/v1/lexicon/{id}/pronunciations/{pronunciationId}/audio` also supports preparation for
  existing callers. It validates current publication and recording membership before cache access,
  then serves bytes through Core: full `200`, single range `206`, invalid/multiple range `416`.
  Keep `Accept-Ranges`, `Content-Range`, `no-store` and `nosniff`; never redirect to storage or return keys.
- Only server-owned recording URLs are accepted. Current source support is HTTPS MP3 on the exact
  Wikimedia upload host; Commons metadata uses a fixed API. Anonymous outbound requests have no
  learner Bearer/cookies, automatic redirect/retry/proxy inheritance. Connection DNS resolution
  rejects non-public IPv4/IPv6 and supplies the checked addresses to the TLS client.
- Preparation has a 60-second processing budget, 90-second fenced cache lease (all transitions use the supplied
  application Clock), at most two active preparations per Core instance and a short atomic claim per source. Concurrent request losers
  receive `503 AUDIO_PREPARATION_BUSY` and `Retry-After: 2`; no background polling is required.
  Source requests have 3-second connect/DNS and 10-second body budgets. Audio is limited to 5 MiB
  and 60 seconds, metadata to 256 KiB; content type, magic, stream and full decode are checked.
- Safe Problem Details use recording-specific codes: `AUDIO_SOURCE_NOT_FOUND` (`404`, negative
  cache 1 hour, without a client `Retry-After`), `AUDIO_SOURCE_BUSY` (`503`, bounded upstream `Retry-After` and host cooldown),
  `AUDIO_SOURCE_TIMEOUT`, `AUDIO_SOURCE_UNAVAILABLE`, `AUDIO_SOURCE_REDIRECT_BLOCKED`,
  `AUDIO_SOURCE_BLOCKED`, `AUDIO_SOURCE_INVALID`, `AUDIO_ATTRIBUTION_UNAVAILABLE`,
  `AUDIO_STORAGE_UNAVAILABLE`, `AUDIO_CACHE_NOT_CONFIGURED`. Temporary failures use bounded
  `Retry-After`; current entry/recording absence retains the ordinary `404` contract. Core's own
  request limiter still returns `429`. Never include upstream response bodies or credentials.
- Mobile explicitly requests playback with a 75-second ApiClient timeout, then downloads only the
  verified relative Core endpoint through the MOB-04 audio cache (30-second opt-in file deadline).
  One player receives `file://`; stale requests cannot autoplay after selection/focus changes.
  `audioVersion` participates in the device cache key. No automatic infinite preparation retries.
- Cache prefix configuration is owned by [Configuration](../CONFIGURATION.md#dictionary-recording-cache).
  Runtime cache rows never update imported pronunciation snapshots. No bulk fetch/backfill or
  automatic shared-bucket deletion is part of this flow.

### Curated Vocabulary catalog (MOB-11)

`GET /api/v1/vocabulary/packs` remains a lightweight list of PackSummary resources; it does not
calculate practice availability. `GET /api/v1/vocabulary/packs/{packId}` is an additive detail read:
`{pack: PackSummary, units: UnitSummary[], modeAvailability, attribution}`. Units retain server order.
The summary includes server-owned `completedEntries`/`entryCount`, access metadata and protected
`coverUrl`. Hidden/missing packs return `404`; an inaccessible FEATURE pack returns `403` before
loading its entries, units or source attribution. Cover authorization remains independent and may
return `403`; clients use a locked placeholder without failing the pack list.

Pack availability is computed from the complete visible pack pool with the same eligibility rules
as session generation, not a sum of unit counts. All eight PracticeMode keys are present; `MIXED`
counts entries eligible for at least one standard mode. Zero means no eligible questions. A positive
count describes content eligibility, not whether a client's gameplay screen has shipped.

`GET /api/v1/vocabulary/units/{unitId}` adds nullable `imageUrl`, `ukAudioUrl`, `usAudioUrl`,
`exampleAudioUrl`, `secondExampleAudioUrl` on each entry, plus unit-level `accessMode`,
`requiredFeatureKey` and `attribution`. URLs use the existing protected
`/api/v1/vocabulary/entries/{entryId}/media/{assetId}` endpoint. Each absent asset reference yields
null; a referenced object that becomes unavailable is reported by that media endpoint. Catalog
reads do not HEAD/download every media object. Example audio 1/2 corresponds to the original
examples index 0/1; no reordering or regional substitution is inferred.

Attribution, when available, contains only `sourceUrl`, `licenseUrl`, `attribution`, `changes`,
`licenseText` from the pack's imported release. Internal manifests, storage keys and release file
inventories are not exposed. Curated entry IDs are not Lexicon headword/sense IDs. Saving a selected
sense uses `sourceEntryId` and its zero-based `senseIndex`; Dictionary lookup uses text search unless
a separate verified Lexicon identity exists.

Mobile ships browsing, media, saving and Unit/Pack Flashcard setup/study/summary. Practice gameplay
belongs to MOB-12/13. Flashcard `entryIds` filtering is deferred: Unit/Pack
study already has a scope, and Curriculum VOCABULARY_REVIEW completion uses Unit Practice/Guess,
not Flashcard SRS. A later slice filter must define membership validation and counts before limit.
The existing Flashcard limit remains 1..200, with no new cursor or scheduler changes.

Flashcard study takes a fixed snapshot of the returned `items`; background refetch must not replace
its queue. The front hides meanings until flipped. All four rating intervals use `intervalPreviews`.
Review POSTs freeze `(entryId, rating, expectedReviewCount, Idempotency-Key)` before submission.
Clients persist a learner/backend-scoped pending intent before sending, count only confirmed review
responses and retry uncertain results with the same tuple/key. Core's operation idempotency TTL is
24 hours; after expiry a stale expected count must trigger explicit state reload, never an inferred
success or automatic new rating. 409 `IDEMPOTENCY_CONFLICT` likewise requires explicit recovery;
429 obeys Retry-After. No automatic cross-learner replay or client SRS/reward calculation is allowed.
`AGAIN` schedules the next review server-side, without mandating an extra item in the current queue.
An early `ALL` review updates curated-entry SRS but emits no review/reward event. It does not touch
personal cards or generate Unit/Curriculum completion. Device recovery and logout purge details
are documented in the [Mobile guide](../../apps/mobile/README.md#curated-vocabulary-mob-11).

### Guess Word session recovery (MOB-12)

Practice creation uses `POST /api/v1/vocabulary/units/{unitId}/sessions` or
`/packs/{packId}/sessions` with `{mode:"GUESS_WORD", limit, entryIds?}`. The explicit limit is
1..100, distinct from Flashcard's 1..200. HTTP `entryIds` allows at most 100 non-null UUIDs;
the service deduplicates and rejects IDs outside the visible scope. An absent or empty list means
the entire scope. Mobile slice callers must reject an empty slice rather than accidentally widening
it, and must verify that the resulting questions cover every required Curriculum entry. Eligibility
can yield fewer questions than the requested limit. Unit creation without a limit uses the target
count; Pack creation defaults to at most 30. Mobile sends an explicit limit.

Create supports `Idempotency-Key` with an immutable scope/mode/limit/slice fingerprint. A repeated
create returns the same session identity, freshly read from its durable state rather than an old
serialized creation view. Sessions start at revision 1, last 24 hours and remain learner-private.
`GET /sessions/{id}` reports `OPEN`, `SUBMITTED` or `EXPIRED`. It is the recovery authority; a
client abort or timeout does not establish whether a mutation committed.

`POST /sessions/{id}/questions/{questionId}/hint` accepts an optional `Idempotency-Key`, no body and
no revision. Mobile supplies one UUID per user hint intent and preserves it across retries. The
fingerprint includes session ID and question ID, under the learner-scoped `vocabulary.study.hint`
operation ledger. Replaying a successful key returns the original `HintResponse` without consuming
another hint, including after the question was checked. Reusing that key for another question/session
returns `409 IDEMPOTENCY_CONFLICT`. Unkeyed calls retain their original behavior. A fresh hint on a
checked question returns `409 STATE_CONFLICT`; exhaustion returns `400 REQUEST_VALIDATION_FAILED`.
Hints reveal letters/digits from left to right, persist `question_state` and never bump revision.
After replay, GET the session to avoid regressing a mask that another device has already advanced.

`POST .../questions/{questionId}/check` takes `{revision, answer?, giveUp?}` (answer at most 500
characters). Version 1 retains the original lock-after-any-Check behavior. Check also accepts
`Idempotency-Key`; version 2 requires it. For legacy unkeyed calls, new checks atomically store the answer/state
and advance revision. Give Up locks the question as incorrect with a null learner answer. A checked
question cannot be edited. A repeat check must still pass the revision guard before returning its
stored feedback, so a lost response must be reconciled with GET before any replay. PUT `/answers`
accepts a full draft map: omitted unchecked answers are removed, while checked answers are preserved;
changed checked answers or any answer for a gave-up question return `409 STATE_CONFLICT`.
Terminal check responses and question feedback can include pinned `ipaUk`, `ipaUs`, `ukAudioUrl`,
`usAudioUrl`, `meaningVi`, `definitionEn`, `example` and `exampleVi`. Older sessions may omit them.
Open `CHOOSE_MEANING` questions omit the English definition from the prompt projection.

#### GUESS_WORD retry sessions (interactionVersion 2)

Create opts in with `interactionVersion: 2`, only for the single `GUESS_WORD` mode. Missing/1 keeps
legacy semantics, including existing JSON snapshots. GET exposes `interactionVersion` (effective 1/2).
No migration or rewrite of historical results is required. Other modes and MIXED remain version 1.

A new accepted Check advances revision once. Wrong answers leave `checked=false`, `gaveUp=false`,
`retryAllowed=true`: response omits `baseTerm` and `correctAnswer`, and carries no IPA/audio.
GET exposes no terminal feedback for these questions. Correct/Give Up set `checked=true`, reveal
feedback, and reject new Check intents; replaying the original key still returns its receipt.
Hints remain available after wrong answers, retain counters and never advance revision.
PUT `/answers` is rejected for version 2: only Check can establish a graded answer/state.

The learner-scoped `vocabulary.study.check` ledger fingerprints session, question, revision, exact
answer and Give Up together. Its advisory key lock precedes the session row lock; mutation and receipt
commit in one transaction. Reusing a key with different input returns `409 IDEMPOTENCY_CONFLICT`.
Receipt replay precedes revision checking. Different keys at one revision yield at most one accepted
Check; others receive `409 STALE_REVISION`. Rate limits and 24-hour session expiry still apply.

Question/Check metadata: `attemptCount`, `wrongAttemptCount`, `firstAttemptCorrect`,
`firstAttemptHints`, and `latestAttemptId` (GET) / `attemptId` (Check key). Give Up is not an answer
attempt. First-attempt flags/hint count stay null until an answer is checked. Legacy counters stay
null, never inferred. Only aggregates and the latest intent are stored in question JSON.

Mobile persists the key and immutable payload before POST. On uncertain nonterminal Check it replays
the same key even if GET is still OPEN or has a newer revision, then fetches fresh state; receipt
revision must never overwrite a newer GET. After receipt TTL/session expiry it blocks the pending
intent for explicit reconciliation, never generates a replacement key. Logout purges private journals.
This recovers one pending command, not the entire study queue/draft after restart.

Submit retains existing semantics: accepts unfinished questions (Mobile confirms), reveals summary,
and emits the existing session coverage event once. Repeated wrong Checks emit no progress/reward
or completion. An unfinished v2 question is never graded correct. Existing `correctCount` and
`accuracyPercent` remain eventual correctness over all session questions, including unfinished ones
in the denominator. Curriculum coverage still uses the submitted session's entry IDs, **not** the new
`completedCount` learning metric; Pack sessions still cannot complete Unit-only review.

New `result.retryStats` (null for legacy) contains `firstAttemptCorrectCount`,
`firstAttemptAccuracyPercent` (rounded first-correct / total), `correctAfterRetryCount`, `gaveUpCount`,
`unfinishedCount`, `completedCount` (correct + Give Up), `unassistedFirstCorrectCount` (first correct
with zero hints before that Check), `attemptCount`, `wrongAttemptCount`, `hintsUsed`.
First-attempt accuracy includes assisted first answers; the unassisted count explicitly distinguishes
recall without help. Analytics/event consumers keep their existing eventual-correct fields; no SRS,
XP, Diamonds or mission rule changes. Media and saved-word authorization remain independent (OQ-010).

Additive response fields:

- `QuestionView.unitId` identifies the source Unit, including Pack sessions; historical snapshots
  without a source Unit may report null. It is never a Lexicon identity.
- `CheckQuestionResponse.unitId` and `QuestionFeedback.unitId` carry that same source identity.
- `SessionView.checkedFeedback` contains feedback only for checked questions, while the session's
  `result` stays null until submission. GET reconstructs feedback from the pinned snapshot, stored
  answers and question state, with no new check, progress or reward mutation.

GUESS_WORD views keep IPA, pronunciation audio IDs, answer options and scrambled letters null.
Prompt, secondary prompt, POS, cloze and translated example are projected with direct answer/form
occurrences masked, including repeated occurrences, NFKC-compatible forms, smart apostrophes and
common Unicode hyphens. Existing snapshots
receive the same projection on read; imported teaching content is unchanged. This does not claim
semantic redaction of synonyms, clues embedded in images, or anti-cheat access control over the
separately authorized catalog. Raw answer keys remain server-side until checked feedback or submit.

Submit takes `{revision}` and optional `Idempotency-Key`. It accepts unanswered questions, grades
server-side and returns `{correctCount,totalCount,accuracyPercent,questions}` inside `result`.
Repeated submit returns the stored result without duplicate entry progress or completion events.
Clients serialize commands, freeze pending intent and reconcile unknown outcomes before another
mutation. They never infer correct/incorrect from local catalog data or update SRS/rewards.

Existing snapshot-session behavior is retained: creation checks current Pack entitlement; reads and
practice mutations address the learner-owned snapshot. Catalog media and saved-word access enforce
their current authorization separately. The broader product policy for mid-session revocation remains
[OQ-010](../requirements/open-questions.md#oq-010--vocabulary-session-entitlement-revocation).

Unit submit emits `VocabularyUnitCompletedEvent`; only an actionable Curriculum item referencing
that Unit and covered by the event's entry IDs can complete. Pack submit (`unitId=null`) and
Flashcard SRS do not complete `VOCABULARY_REVIEW`. Completion remains server-owned and projected
asynchronously; cache invalidation is not evidence that an item has completed.

### Batch saved-vocabulary state

`POST /api/v1/vocabulary/saved-items/status` is an authenticated learner read, without a required
`Idempotency-Key`. Body: `{targets: [...]}` with 1..100 non-null targets. Each target identifies
exactly one kind:

- `{type: "LEXICON_SENSE", lexiconSenseId: UUID}`
- `{type: "ENTRY_SENSE", sourceEntryId: UUID, senseIndex: 0..50}`

Response: `{statuses: [{target, saved, cardId}]}` in request order, including repeated targets;
`cardId` is null when unsaved. Invalid/ambiguous targets return `400`. The lookup reuses the save
identity rules and executes one learner-scoped SQL batch; it does not change cards, collections,
review counts, quotas or XP. Headword/text similarity is not evidence that a sense was saved.
Clients invalidate the `['vocabulary','saved-items']` query prefix after save/delete, including
MOB-07/10/11/14 callers. Missing/error results are unknown, not a fabricated unsaved state.

`GET /api/v1/vocabulary/cards/{cardId}/collections` reads one saved card's memberships for
the authenticated learner when the collection picker opens. It returns `{collectionIds: UUID[]}`
in membership creation order, including an empty list for an unfiled card. Missing and unowned
cards both return `404`. The indexed read scopes both card and collection ownership to the
learner, never creates a default membership, and does not affect quotas or review history.
Use the existing collection item and move endpoints to edit memberships, not another card save.

### Endpoint Summary by Module Owner

- **Identity & Learner (`modules/identity`, `modules/learner`)**:
  - `GET /api/v1/me` returns `id`, `subject`, `email`, `roles` (`List<String>`), and optional
    `displayName` from the verified Keycloak `given_name` claim. Mobile uses it until the
    learner sets a name in their profile.
  - `GET/PATCH /api/v1/learner/profile`: includes `toeicTargetScore` (10–990 in increments of 5, nullable), `avatarUrl`, plus `PUT /api/v1/learner/onboarding`.
  - `GET/PUT /api/v1/learner/profile/avatar`: `GET` supports `If-None-Match` -> `304 Not Modified` before reading bytes.
- **Entitlement (`modules/entitlement`)**:
  - Learner: `GET /api/v1/entitlements` (and alias `GET /api/v1/learner/entitlements`) include top-level `tier` (`FREE` | `PLUS`), nullable `validUntil`, and per-feature access, remaining period/capacity quotas, and `resetAt`, including the daily personal YouTube creation quota (`lesson.youtube.create`, backed by `lesson_processing_limits` and resetting at `00:00 Asia/Ho_Chi_Minh`).
  - Admin: `GET/PUT /api/v1/admin/entitlements/learners/{learnerId}/plan` returns the current `tier`, `validUntil` and up to 30 recent Free/Plus changes. PUT accepts `tier` (`FREE` or `PLUS`) and an optional Plus `durationDays` (30, 90 or 365). Omit the duration for open-ended Plus. Expiration returns the learner to Free automatically. Repeating the active tier leaves its expiry and history intact. A manual plan choice supersedes any scheduled legacy changes.
  - Admin policy and audit: `GET /api/v1/admin/entitlements/features`, `GET/PUT /api/v1/admin/entitlements/quotas`, and `GET /api/v1/admin/entitlements/audit`. `GET /api/v1/admin/entitlements/grants` reads archived per-feature records. Effective grant intervals from before plan membership are combined into Plus periods.
- **Vocabulary (`modules/vocabulary`)**:
  - Study Catalog & Media: `GET /api/v1/vocabulary/packs`, `GET /api/v1/vocabulary/packs/{packId}/cover` (storefront preview artwork for any visible pack; `If-None-Match` `304`), `GET /api/v1/vocabulary/packs/{packId}/units`, `GET /api/v1/vocabulary/units/{unitId}`, `GET /api/v1/vocabulary/entries/{entryId}/media/{assetId}` (supports HTTP `Range` / `206 Partial Content`).
  - Flashcard SRS Study (`Học`): `GET /api/v1/vocabulary/flashcards` (`unitId`/`packId`, `scope`: `DUE_AND_NEW` | `ALL`, `limit` 1..200 with counts and 4-rating `intervalPreviews` including `intervalMinutes`), `POST /api/v1/vocabulary/entries/{entryId}/flashcard-review` (idempotent + `expectedReviewCount` optimistic guard + optional `mastered` boolean which overrides `rating` to `EASY`, updates curated-entry SRS without touching personal `vocabulary_card`).
  - Practice & Guess Sessions (`CHOOSE_MEANING`, `CHOOSE_WORD`, `LETTER_SCRAMBLE`, `MISSING_LETTERS`, `LISTEN_WRITE`, `CONTEXT_CLOZE`, `GUESS_WORD`, `MIXED`): `POST /api/v1/vocabulary/units/{unitId}/sessions` and `POST /api/v1/vocabulary/packs/{packId}/sessions` (supports `mode` or `modes[]`, `limit` 1..100, and optional `entryIds[]` validated against the unit/pack scope to practice a curriculum slice), `GET /api/v1/vocabulary/sessions` (optional `packId`, `unitId`, `status`, paginated `{items, total, page, size, hasMore}` with `unitTitle`), `GET /api/v1/vocabulary/sessions/{id}` (`QuestionView` includes `imageUrl`, plus `audioUrl`/`ukAudioUrl`/`usAudioUrl` for non-`GUESS_WORD` modes), `PUT /api/v1/vocabulary/sessions/{id}/mode` (switches an `OPEN` session in-place to a new mode/question snapshot while preserving any `entryIds` slice, enforces optional `revision`, increments `revision`, and resets unsubmitted answers), `DELETE /api/v1/vocabulary/sessions/{id}` (`204 No Content`, discards unsubmitted drafts; `409` on submitted), `POST /api/v1/vocabulary/sessions/{id}/questions/{questionId}/hint`, `POST /api/v1/vocabulary/sessions/{id}/questions/{questionId}/check`, `PUT /api/v1/vocabulary/sessions/{id}/answers`, `POST /api/v1/vocabulary/sessions/{id}/submit`.
  - Saved Vocabulary & Personal Collections: `POST /api/v1/vocabulary/cards`, `DELETE /api/v1/vocabulary/cards/{cardId}` (`204`), `POST /api/v1/vocabulary/saved-items`, `GET /api/v1/vocabulary/due` (optional `collectionId`, paginated `{items, total, page, size, hasMore}` with `term`, `meaningVi`, `partOfSpeech`, `audioUrl`, `imageUrl`, `srsState`, `intervalPreviews`), `POST /api/v1/vocabulary/cards/{cardId}/review` (optional `mastered` boolean which overrides `rating` to `EASY`; returns `cardId`, `nextReviewAt`, `stability`, `difficulty`, `srsState`, `reviewCount`, `lapseCount`, `intervalPreviews`), `GET/POST /api/v1/vocabulary/collections` (`CollectionResponse` includes `dueCount`), `PATCH/DELETE /api/v1/vocabulary/collections/{id}`, `GET/POST /api/v1/vocabulary/collections/{id}/items` (`CollectionItemView` includes `audioUrl`, `imageUrl`, `srsState`), `DELETE /api/v1/vocabulary/collections/{id}/items/{cardId}`, `POST /api/v1/vocabulary/collections/{id}/move`, `GET /api/v1/vocabulary/saved-items/{cardId}/media/{assetId}`.
  - Admin Vocabulary Pack & Conflict metadata: `GET /api/v1/admin/vocabulary/packs`, `PUT /api/v1/admin/vocabulary/packs/{id}` (`accessMode`: `PUBLIC` | `FEATURE`, `requiredFeatureKey`), `GET /api/v1/admin/vocabulary/entries` (`hasConflict`).
- **Lesson, Speech Assessment & Lexicon (`modules/lesson`, `modules/speech-assessment`, `modules/lexicon`)**:
  - Learner Lessons: `GET /api/v1/lessons` (paginated with `hasMore`, optional `categoryId`, `channelId`, `cefr`, `sourceType`, `activity`, `q`; items include `activityItems` `{id, activityType}` and `channelId`/`channelTitle`), `GET /api/v1/lessons/categories`, `GET /api/v1/lessons/channels` (`{channelId, title, avatarUrl, lessonCount}` for visible published YouTube channels), `GET /api/v1/lessons/{lessonId}`, `GET /api/v1/lessons/{lessonId}/activities/{activityId}`, `GET /api/v1/lessons/{lessonId}/audio` (supports HTTP `Range` / `206`), `GET /api/v1/lessons/{lessonId}/attempts`, `POST /api/v1/lessons/{lessonId}/activities/{activityId}/dictation/check-progress` (live prefix/word-hint check; persists + completes sentence automatically on exact match), `POST /api/v1/lessons/{lessonId}/activities/{activityId}/dictation/attempts`, `POST /api/v1/lessons/{lessonId}/activities/{activityId}/complete`. Activity reads accept repeated `sentenceIds` values, reject IDs outside that activity, and preserve authored sentence order; `wordPool=true` adds a deterministic shuffled pool for unattempted Dictation sentences. Dictation attempt responses include a server-computed token `diff` (`MATCH`, `INSERT`, `DELETE`, `SUBSTITUTE`) and the just-unlocked sentence context so clients need not refetch before showing feedback.
  - Learner Shadowing: `GET /api/v1/lessons/{lessonId}/activities/{activityId}/shadowing/sentences/{sentenceId}/constraints`, `POST .../attempts` (multipart `audio`, requires `Idempotency-Key` UUID + `revision`, `202` + `Location`), `GET /api/v1/shadowing-attempts/{id}`, `GET /api/v1/shadowing-attempts/{id}/audio` (supports HTTP `Range` / `206`), `POST /api/v1/shadowing-attempts/{id}/cancel`.
  - Lexicon (`ROLE_LEARNER` or `ROLE_ADMIN`): `GET /api/v1/lexicon/search`, `GET /api/v1/lexicon/{id}`, `GET /api/v1/lexicon/by-headword/{headwordId}`, `GET /api/v1/lexicon/{id}/pronunciations/{pronunciationId}/audio` (supports HTTP `Range` / `206`).
- **Grammar, TOEIC & Assessment (`modules/grammar`, `modules/toeic`, `modules/assessment`)**:
  - Grammar: `GET /api/v1/grammar/catalogs/{kind}` (+ `parentId`), `GET /api/v1/grammar/catalogs/{kind}/page`, `GET /api/v1/grammar/catalogs/{kind}/{id}`, `POST /api/v1/grammar/catalogs/{kind}/{id}/sessions` (accepts optional `limit`, `mode`: `PRACTICE` (default) | `STUDY`, `itemIds[]`, and `subtopicIds[]` validated against published subtopics belonging to the topic, enforcing subtopic feature access and populating `subtopicId` on session items), plus TOEIC Part 5 difficulty practice: `GET /api/v1/grammar/difficulty-levels`, `GET /api/v1/grammar/difficulty-levels/{level}`, and `POST /api/v1/grammar/difficulty-levels/{level}/sessions` (`limit` 1..50, optional `mode`: `PRACTICE` | `STUDY`, optional `itemIds[]`, `Idempotency-Key`).
  - TOEIC: `GET /api/v1/toeic/catalog`, `GET /api/v1/toeic/catalog/filters` (`{years, collections}`), `GET /api/v1/toeic/catalog/page` (optional `year`, `accessMode`: `PUBLIC` | `FEATURE`), `GET /api/v1/toeic/catalog/{id}` (includes `parts` breakdown; catalog items also include `attemptCount`, `bestTotalScaledScore`, `bestAccuracyPercent`, `openSessionId`), `POST /api/v1/toeic/catalog/{id}/sessions` (supports `FULL_TEST`, `DRILL`, or `STUDY` with `parts: [1..7]` or `placementIds`). `FULL_TEST` submissions compute ETS-approximated `listeningScaledScore`, `readingScaledScore` (5–495), and `totalScaledScore` (10–990); Listening-only (`100` items) or Reading-only (`100` items) `DRILL` sessions compute the corresponding `listeningScaledScore` or `readingScaledScore` (`/495`); partial `DRILL` and `STUDY` sessions keep scaled fields `null` and provide `accuracyPercent`.
  - Admin question context: `GET /api/v1/admin/assessment-items/{id}/context` returns imported TOEIC placement metadata and available passage/transcript.
  - Sessions: `GET /api/v1/assessment-sessions?domain=...&status=...&catalogId=...&page=0&size=20` (paginated `{items, total, page, size, hasMore}` using lightweight `ScoreSummary` + `expiresAt`), `GET /api/v1/assessment-sessions/{id}` (`QuestionView` includes `difficultyLevel` 1..5 when present; `STUDY` open sessions also include `checkedFeedback` only for answered items), `DELETE /api/v1/assessment-sessions/{id}` (`204 No Content`, discards unsubmitted drafts; `409` on submitted), `POST /api/v1/assessment-sessions/{id}/questions/{questionId}/check` (`STUDY` mode only: checks one question atomically, persists answer & increments revision, returns `{revision, feedback}`), `PUT /api/v1/assessment-sessions/{id}/answers`, `POST /api/v1/assessment-sessions/{id}/submit`, `GET /api/v1/assessment-sessions/{id}/media/{assetId}` (supports HTTP `Range` / `206`).
  - TOEIC session detail pins nullable `listeningDurationSeconds`, `readingDurationSeconds`, and for `FULL_TEST` sessions includes `directions` (`ToeicSharedDirection[]`: `LISTENING_INTRO`, `PART_1`..`PART_4` with `audioAssetId`, `durationSeconds`, optional `sampleImageAssetId`, bilingual headings/body/sample captions) while leaving `fullListeningAudioAssetId`/`fullListeningAudioCues` `null` so clients stream crisp per-question clips via a preloaded Audio Queue. `/api/v1/assessment-sessions/{id}/media/{assetId}` authorizes `directions[].audioAssetId`, `directions[].sampleImageAssetId`, `fullListeningAudioAssetId`, and question/group media directly from object storage via byte ranges without loading full assets into heap. `Result.groups` includes `transcriptEn`, `translationVi`, and `vocabularyNoteVi`.
    `POST /api/v1/assessment-sessions/{id}/submit` accepts `{revision, answers?}`. If provided, `answers`
    replaces the saved map and is validated and graded in the same transaction. Omitting it grades
    the saved map. A replay of a submitted session returns its existing result.
- **Curriculum (`modules/curriculum`)**:
  - Learner: `GET /api/v1/curriculum/paths` (includes `coverUrl`), `GET /api/v1/curriculum/paths/{id}/cover` (`If-None-Match` `304`), `GET /api/v1/curriculum/paths/{id}`, `POST /api/v1/curriculum/paths/{id}/enroll`, `GET /api/v1/curriculum/continue` (includes `contentTitle`, `config`, `coverUrl`, and skips paths whose entitlement is currently locked).
  - Explicit Watch replays may pass `curriculumItemId` as a UUID query parameter to the activity `/complete` endpoint. A replay can only advance that learner's active, unlocked item whose Lesson reference and Watch slice match. Replay evidence stays scoped to Curriculum and does not issue a second Lesson completion reward.
  - Admin: `GET/POST /api/v1/admin/curriculum/paths`, `GET/PUT/DELETE /api/v1/admin/curriculum/paths/{id}`, `PUT /api/v1/admin/curriculum/paths/{id}/status`, `POST /api/v1/admin/curriculum/paths/{id}/sections`, `POST /api/v1/admin/curriculum/paths/{id}/sections/{sectionId}/items`.
- **Gamification, Analytics & Chat (`modules/gamification`, `modules/analytics`, `modules/chat`, `modules/assessment`)**:
  - Learner Gamification: `GET /api/v1/gamification/summary` (evaluates UTC streak rollover and includes `studiedToday`), `GET /api/v1/gamification/missions`, `POST /api/v1/gamification/missions/{missionId}/claim` (manual claim with optional `Idempotency-Key`), `GET /api/v1/gamification/achievements`, `GET /api/v1/gamification/achievements/{id}/badge` (`If-None-Match` `304`), `GET /api/v1/gamification/ledger` (`{balance, items, total, page, size, hasMore}`), `POST /api/v1/gamification/streak/freeze` and `GET /api/v1/gamification/streak/freezes`.
    Streak Freeze accepts `{protectedDate}` and a UUID `Idempotency-Key`. The server accepts only a past UTC date that is not a study day and bridges the two adjacent effective study days. One `streak-freeze` consumable is decremented atomically and the use is recorded for replay-safe retries. The history response includes the protected date and remaining quantity.
  - Admin Gamification: `GET /api/v1/admin/gamification/learners/{learnerId}`, `POST /api/v1/admin/gamification/learners/{learnerId}/diamonds`, `GET/POST /api/v1/admin/gamification/missions`, `PUT /api/v1/admin/gamification/missions/{id}`, `GET/POST /api/v1/admin/gamification/achievements`, `PUT /api/v1/admin/gamification/achievements/{id}`, `GET/PUT /api/v1/admin/gamification/reward-policy` (`ruleVersion` optional; changes audited to `reward_policy_audit`).
    In both the Learner and Admin gamification summaries, `currentStreak` is zero after a full UTC day without study or when there is no history, and `studiedToday` indicates whether `lastStudyDate` matches today's UTC date.
  - Learner Analytics: `GET /api/v1/analytics/overview` (returns `hasHistory`, today/week windows, a seven-day `daily` activity series, skill summaries, and localized `label`/`labelEn` weakness categories) and `POST /api/v1/analytics/study-time` (`{deltaSeconds}` 1–300 with optional `Idempotency-Key`, returning `{activityDate, todayStudySeconds}`).
  - Admin Analytics: `GET /api/v1/admin/analytics/summary`, `GET /api/v1/admin/analytics/dashboard?days=7|14|30` (unified operational dashboard KPIs with prior-period deltas, continuous daily series, jobs/AI/account health, content inventory, top curriculum paths, and weakness hotspots), `GET /api/v1/admin/analytics/learners/{learnerId}`, `GET /api/v1/admin/analytics/learners/{learnerId}/study-profile`.
  - Learner Chat: `POST /api/v1/chat/ask` returns a completed JSON reply and the remaining quota.
    Its optional `context` contains `sourceType` (`lesson_sentence`, `lexicon_entry`,
    `grammar_question`, `toeic_question`, `vocabulary_entry` or `general`), optional `title`
    (120 characters) and optional `excerpt` (1,200 characters).
    Core uses it as study material and stores the learner's question as entered.
    `Idempotency-Key` supports replay. Reusing a key with changed question or study context
    returns `409`. A failed tutor execution releases its quota reservation.
    `GET /api/v1/chat/conversations` returns paginated `{items, total, page, size, hasMore}` with
    `lastMessagePreview` and `messageCount`. Owners can `GET/PATCH/DELETE /api/v1/chat/conversations/{id}`.
  - Admin Chat: `GET /api/v1/admin/chat/summary` (privacy-preserving aggregate telemetry & thread metadata only).
  - Admin Content Media: `GET /api/v1/admin/content-media` (`page`, `size`, `query`, `kind`), `POST /api/v1/admin/content-media`, `GET /api/v1/admin/content-media/{id}`, `DELETE /api/v1/admin/content-media/{id}`, `GET /api/v1/admin/content-media/{id}/file`.

### Personal YouTube lessons

Learner routes use the provisioned JWT subject. `GET /api/v1/lessons/mine` returns shelf entries
(including active job operation/step/progress, thumbnail URL, CEFR, channel title, source type,
origin `CREATED`/`SAVED`, sentence count, learner progress summary and activity quick items),
remaining creations, daily limit and UTC ISO-8601 `resetAt` (next midnight in `Asia/Ho_Chi_Minh`). Supply `link` to look up public and owned entries by video ID.
`GET /api/v1/lessons/mine/{id}` returns the current status snapshot for one accessible lesson, and
`GET /api/v1/lessons/mine/{id}/stream` streams SSE `lesson-progress` snapshots until `READY` or `FAILED`.
`POST /api/v1/lessons/mine/inspect` accepts a link and returns source metadata. Creation at
`POST /api/v1/lessons/mine` takes the link and absolute `startMs` and `endMs` bounds. The accepted
response returns the lesson ID and points to the shelf/status routes. POST to `/api/v1/lessons/mine/{id}/save`
to bookmark an available public lesson without inference, DELETE `/api/v1/lessons/mine/{id}/save` to remove
a bookmarked public lesson from the learner's shelf, DELETE `/api/v1/lessons/mine/{id}` to remove a `READY`
or `FAILED` personal lesson (or saved public lesson) from the learner's shelf without refunding daily creation
quota (returns `204`, `404` when not on shelf, `409` while still processing), or POST to `/api/v1/lessons/mine/{id}/cancel`
to leave an unfinished build. POST to `/api/v1/lessons/{id}/sentences/{sentence}/report` flags an
accessible sentence once per learner.

`GET /api/v1/lessons/mine/organization` returns the learner’s private `{revision, items}`, initially
`{revision: 0, items: []}`. Each item has a unique active shelf `lessonId`, `folder` (empty for none),
`tags` and `playlists`. Item order determines the order within every playlist. Names must be trimmed,
nonblank and free of control characters, with at most 60 UTF-16 units. Each list allows up to 20
distinct case-sensitive names. `PUT` to the same path replaces the organization (up to 1,000 items)
and returns the new snapshot. Send the last observed revision. A stale revision returns `409`, an
invalid payload `400`, and a lesson outside the caller’s active shelf `404`. Removing a lesson,
unsaving a bookmark or cancelling a build clears its organization and advances the revision.
Re-adding the lesson starts without labels.

Admin lists learner-created clips and reported public clips via `GET /api/v1/admin/community-lessons`
with optional `page`, `video` (video ID or title/channel search, up to 120 chars), `filter` (`ALL`, `NEEDS_REVIEW`,
`PUBLIC`, `REJECTED`, `REPORTED`), and `sort` (`PRIORITY`, `NEWEST`, `OWNERS`, `REPORTS`), returning
`imageUrl`, `channelTitle`, `cefr`, and `submittedAt` alongside clip timing, owner count, status, reports, and
`latestJobId`. POST to `/api/v1/admin/community-lessons/{id}/review` to open or create the editorial copy, pass
`publish=true` to approve and publish immediately to the public catalog, or pass `reject=true` to decline a pending submission. GET and PUT on `/api/v1/admin/community-lessons/limits`
manage admission and speech capacity. See [personal lessons](../requirements/lesson.md#fr-lsn-012--personal-youtube-lessons).

Personal lesson admission reports `QUOTA_EXCEEDED` for `lesson.youtube.create` with `limitType`
`DAILY`, `ACTIVE`, `QUEUE` or `RANGE`. The daily limit includes the next reset instant in Vietnam.
Saving an available public lesson does not consume a creation.

### Learner notebook (WEB-22)

`GET /api/v1/vocabulary/notebook` returns the authenticated learner's latest notebook revisions. `entry` selects an entry, `search` is bounded to 120 characters, and `page` is zero-based. `PUT /api/v1/vocabulary/notebook/{entryId}` appends a revision and returns `204`; body requires `expectedVersion`, `kind` (`NOTE`, `READING`, `JOURNAL`, `EMAIL`, `TRANSLATION`, `RETELL`), title, folder, tags, bounded source route and body. Every query and write is bound to the bearer learner. Concurrent writes with a stale version return a state-conflict problem. Source links accept only allowlisted learner routes and never persist private content from another learner.

### Donation publication

Anonymous `GET /api/v1/public/donation` returns `{enabled,purpose,url}` with
`Cache-Control: no-store`. Disabled settings return empty strings for both text fields.
`GET /api/v1/admin/donation` requires ADMIN and includes the draft and its `revision`.
`PUT` replaces the four fields with a matching revision and returns the next revision.
A stale write returns 409. Publishing requires a nonblank purpose (up to 500 characters)
and an ASCII HTTPS URL (up to 512 characters) without credentials, explicit port or
fragment. The administrator verifies the destination before publication. Core stores
the last editor and timestamp and never contacts the supplied URL.
