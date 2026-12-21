# Lyreo configuration model

This document owns configuration categories, precedence, and authority. Exact environment keys and defaults belong to the owning executable's `.env.example` and configuration code.

## Precedence and ownership

```text
Deployment capability and secrets
  -> Admin runtime policy
  -> Accepted Lesson build snapshot
  -> Learner persistent preference
  -> Current session override
```

A lower layer cannot exceed a higher layer's capability or safety limit. For example, an Admin-disabled pronunciation feature cannot be enabled by a learner preference. A temporary playback-speed change stays in session state until explicitly saved as a cross-device preference.

Deployment configuration supplies endpoints, credentials, storage mode, runtime resources, and service limits. Each executable owns its `.env.example`. `scripts/init-dev-env.sh` creates private local application files and synchronizes values that cross process boundaries. Optional data maintenance settings have a [research template](../tools/research/.env.example). `VITE_*` and `EXPO_PUBLIC_*` values are public build data and must never contain server secrets.

Admin policy controls provider/model routing, enabled capabilities, allowable Lesson processing, rate/cost envelopes, and controlled reward policy. Model identifiers are runtime strings, not Java enums. Provider API keys are encrypted in Core with an environment-held master key; Admin reads masked metadata only.

The accepted Lesson options and initial routing context are durable audit snapshots. Execution resolves the currently enabled provider route; the invocation record stores the actual provider and model. A snapshot is not a promise to pin a provider. [Lesson requirements](requirements/lesson.md) and [AI requirements](requirements/ai.md) own product behavior.

Learner preferences are persistent, cross-device study choices within the Admin envelope. Device-local locale and visual theme use non-secret browser/device storage. Ephemeral interaction state stays in the current client session. Authentication tokens use secure storage; ordinary locale/theme preferences do not.

## Learner Web

[Learner Web](../apps/learner-web/README.md) uses `VITE_CORE_ORIGIN` only to select the
upstream Core server for Vite development and preview. The local default is
`http://localhost:8080`. Keep credentials out of this public setting.

Set `VITE_KEYCLOAK_ISSUER` at build time to the public HTTPS realm URL. The local default is
`http://localhost:8081/realms/lyreo`. Only loopback issuers may use HTTP. Register the exact
browser origin and callbacks for the public client `lyreo-learner-web`.
[Keycloak configuration](../infra/keycloak/README.md) owns Google identity brokering and its
server-side settings. Keep both Google settings out of the Vite environment.

The built app sends Core requests to its own origin. Configure the
[hosting proxy](../apps/learner-web/nginx.conf) to forward
`/api/v1/` and its descendants and the exact path `/actuator/health` to Core before applying
the SPA fallback. Preserve the original Host header. When TLS terminates upstream, include the
public HTTPS origin in Core's CORS allowlist. Serve `index.html` for deep navigation and preserve Core response status
and content type on API errors. Keep other actuator endpoints private.

## Storage and jobs

New development env files select the team's shared `lyreo-dev` Cloudflare R2 bucket. Full dataset
imports use each developer's local PostgreSQL database. Production also uses R2. Each developer
keeps R2 credentials in ignored local env files.
Core and the importer must select the same storage mode and target. Local importer storage is
available for isolated development/tests; selecting it does not migrate existing R2 objects.
`make data-storage-check` verifies configuration alignment without reading or writing cloud data.
PostgreSQL stores object keys, never expiring access URLs. Storage mode changes where bytes live,
not the authority of normalized state or AI cost accounting. See [Data Import](../tools/data-import/README.md)
for the import workflow.

Job polling, lease, and concurrency are deployment tuning settings constrained by the [jobs protocol](architecture/background-jobs.md). Heartbeats, durable cancellation, idempotency, and fencing are invariants, not toggles.

## Adding a setting

Identify its owner, secret status, persistence needs, override authority, and audit/snapshot needs. Add exact environment keys to the owning `.env.example` and code. Update this document only when precedence or semantics change. Keep authorization, scoring authority, domain transitions, schema authority, and module boundaries in code and architecture contracts. Public API documentation availability follows the [HTTP contract](architecture/http-api-contract.md).


### Development AI defaults

`make setup` and `make seed` add the following routes for new local providers:

| Capability | Provider | Model | Priority |
|---|---|---|---|
| STT | WhisperX local | `small.en` | 1 |
| ALIGNMENT | WhisperX local | `WAV2VEC2_ASR_BASE_960H` | 1 |
| TTS | Kokoro | `hexgrad/Kokoro-82M` | 1 |
| NLP | Local NLP | `espeak-ng` | 1 |

DeepSeek Flash, Gemini 3.5 Flash-Lite and Groq GPT-OSS 120B are prepared for `GENERAL_LLM` in
priority order 1–3. To use an
external provider, enter its key and enable the connection in **Admin → AI settings → Providers**.
Gemini and Groq still require the Core free-tier eligibility configuration.
The seeded Groq STT route uses `whisper-large-v3-turbo` for personal YouTube lessons only.
It requires an enabled provider with a credential. Repeated development seeds preserve configured routes.
Use `AI_LOCAL_SPEECH_URL` on Core to direct local speech work to a separate AI Service when needed.

Routes survive restarts and lesson-only resets. After a full database recreation, run `make seed`
and enter the external keys again. Rerunning leaves existing providers and their routes alone.
Run `make ai-local` for WhisperX and Kokoro execution. The optional mock bootstrap is for tests against
`AI_RUNTIME_MODE=mock` before external keys are configured.

### Local IPA runtime

The NLP local route (`LOCAL_NLP`) supports reference sentence IPA through system `espeak-ng`.
Install that binary for host execution; the AI Docker image includes it. Admin chooses LOCAL or AI,
a US/UK target reference accent and disabled/on-demand/pregenerate timing policy per draft.
AI uses the configured free-eligible GENERAL_LLM route. Accent selection does not detect source accent.

### Admin pronunciation pilot

Use an Azure Speech F0 resource and append `AZURE_SPEECH` to Core's
`AI_CONFIRMED_FREE_PROVIDERS`. In **Admin → AI settings → Providers**, save and enable
`AZURE_SPEECH` with its key. Enable the route created by `make seed`, or add a
`PRONUNCIATION_ASSESSMENT` route with model `pronunciation-assessment`, priority 0 and fallback
disabled. Core encrypts and forwards the key.
FastAPI uses the resource region, `en-US`, and disabled Prosody. Run a single FastAPI replica
with a single worker process against the F0 resource.

`lyreo.speech-assessment.recording` defines `speed-factor`, `buffer-seconds`, `min-seconds`,
`hard-cap-seconds`, and `max-upload-bytes`. The default recording window is twice the sample
duration plus six seconds, clamped to 12–60 seconds, with an 8 MiB upload limit. Core allows 1.5
extra seconds when validating decoded audio. Core blocks access at 24 hours and its scheduled
cleanup removes expired objects and details. The pilot review uses 40–60 samples annotated separately
by two listeners. Record observations within the 24-hour window and retain aggregate results.

### Kokoro voice previews

Keep Kokoro library 0.9.4 / `hexgrad/Kokoro-82M` v1.0 for the English catalog.
Start `make ai-local` with the seeded `LOCAL_KOKORO` TTS route enabled, then use
**Prepare missing voice previews** in the Admin voice picker. One Core job generates 28 samples
with fixed English text and speed 1.0, persists a versioned manifest in the configured object storage
and skips valid successes on retry. Discovery does not load the heavy model; preview playback
only downloads existing audio through authenticated Admin endpoints. Generation failures are visible
in the picker and jobs screen. Model weights/GPU availability are still required for generation.

## Dictionary recording cache

Pronunciation recordings use the **same Core AssetStore/ObjectStoragePort** as all other media,
selected by `STORAGE_MODE` (D-006, D-033). Team development and production use R2. Only an explicit
system-wide `STORAGE_MODE=local` uses local storage; there is no separate Lexicon storage backend.

`LYREO_LEXICON_AUDIO_NAMESPACE` defaults to `lexicon-audio/runtime-v1` in the Core template,
application configuration and `make init-env`. Initialization backfills missing/empty values and
preserves non-empty developer selections. A namespace must contain at least two slash-separated
lowercase alphanumeric/underscore/hyphen segments, at most 128 characters. Explicit invalid/empty
runtime configuration fails closed. The owner approved `lexicon-audio/runtime-v1` on `lyreo-dev`.
Object names append `sha256/<prefix>/<hash>`; conditional creation never overwrites existing bytes.

Runtime assets (`created_by=system:recording-cache`) are excluded from Media Browser items and
pagination counts. Existing FK-restricted references are checked by the transactional database
DELETE before any object deletion, returning a controlled conflict. Platform content never queries
Lexicon tables. Runtime cache rows remain separate from imported snapshots; no migration is needed.

On a READY cache hit Core checks object existence through the shared store. A missing object expires
only that exact cache-key/asset pair; an atomic claim then repairs it through the usual bounded
source fetch/validation/conditional-put flow. Changing namespaces isolates cache identities. When
moving a developer's old pronunciation-only local cache to R2, inspect old runtime rows and HEAD
only their exact keys: mark verified missing READY rows stale with a key/asset compare-and-set.
Keep unavailable/forbidden checks as errors, not missing. Do not delete old rows/files or bucket
objects, copy whole caches, or mutate imported pronunciation data. Retain old files as local artifacts.

`LYREO_LEXICON_AUDIO_USER_AGENT` identifies the application and public project/contact URL; never
include secrets. Real R2 tests must report conditional-put/412 and byte verification separately
from fixture/local-storage tests, and operate only in the owner-approved namespace.
