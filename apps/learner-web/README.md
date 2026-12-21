# Lyreo Learner Web

A separate learner SPA using Core and the same accounts as [Mobile](../mobile/README.md).
See [delivery status](../../docs/learner-web/TASKS.md) and [Mobile coverage](../../docs/learner-web/MOBILE-PARITY.md).
The public connection check at `/help/connection` requires no account.

## Local development

From a fresh checkout, follow [first-clone setup](../../README.md#first-clone) for Node 24,
Corepack, Java 25, Docker, media tools and Python. For the public connection check alone,
you can skip the learning datasets. From the repository root run

```sh
corepack enable
pnpm install --frozen-lockfile
make init-env
```

On an isolated checkout without R2 credentials, set `STORAGE_MODE=local` in both
`apps/core-service/.env` and `tools/data-import/.env`. Keep the matching storage paths
from the templates. Leave an existing configured installation unchanged.

```sh
make data-storage-check
make deps-java
make dev-infra
APPS="core learner" make dev
```

Visit [the connection check](http://localhost:5174/help/connection). To use an existing Core,
run `make learner` and set the public upstream in `apps/learner-web/.env` if needed.
[The template](.env.example) is used by Vite dev and preview. Never add secrets to this file.
Check the [configuration model](../../docs/CONFIGURATION.md#learner-web) before changing it.

## Sign-in

Use [the local app](http://localhost:5174/) with the
[Keycloak setup](../../infra/keycloak/README.md). For an existing bootstrapped local realm
that predates Learner Web, add just the public client from the repository root.

```sh
(set -a && . ./infra/keycloak/.env && set +a && ./infra/keycloak/scripts/bootstrap-keycloak.sh --learner-web-only)
```

The app redirects directly to the Lyreo-themed Keycloak page. Use its Register link for
hosted registration. Learner Web has no credential form of its own. When configured, Google
is offered on the Keycloak sign-in page. Core confirms the LEARNER role and onboarding status
before study. The app uses oidc-client-ts (Apache-2.0) for PKCE,
authorization state and token renewal. Tokens stay in memory. Tab storage holds temporary
redirect state and an SSO resume flag. Storage must be available for sign-in. Use
`/login?returnTo=%2Fsettings%2Fdisplay` to return to an internal page.

## Verification

Run these commands from the repository root. Playwright starts its own preview on port 4174
and requires a healthy local Core. The default suite uses Chromium and includes touch emulation.
For installed alternate engines, set `E2E_BROWSERS=firefox,webkit` and select
`--project=firefox-desktop` or `--project=webkit-desktop`. WebKit also needs Playwright's
host libraries on the machine running the check.
Linux CI uses `install --with-deps chromium` on the runner.

```sh
pnpm --filter @lyreo/learner-web lint
pnpm --filter @lyreo/learner-web typecheck
pnpm --filter @lyreo/learner-web test
pnpm --filter @lyreo/learner-web build
pnpm --filter @lyreo/learner-web exec playwright install chromium
make e2e-learner
```

Run the [isolated sign-in suite](scripts/README.md) for authenticated flows.
Use `LEARNER_QA_DIR` to save optional public-page screenshots outside the checkout.
For an existing local build server, set `PLAYWRIGHT_BASE_URL` to its origin for the test run.
Oxlint and Playwright are development tools and add no browser code to the production bundle.

## Serving a build

Serve `apps/learner-web/dist` at the root of a dedicated origin. [nginx.conf](nginx.conf)
is a server block for the official Nginx image with the build mounted read-only at
`/usr/share/nginx/html` and Core reachable as `core-service:8080` inside the private network.
Use TLS at the public edge. Preserve the API and health locations before applying the
navigation fallback. Never cache private API responses at the edge. An unknown page should
offer a link home, while a missing asset must return 404. Vite preview is for testing only.

## Workspace

Use [Appearance](http://localhost:5174/settings/display) to choose light, dark or system
mode, adjust text size and reduce motion for this browser. The sample word illustrates
type and layout. The divider supports dragging, Left/Right, Home/End and double-click
to reset. The panels stack in narrow spaces.

Open command search with Ctrl+K or Cmd+K. Press ? for the searchable
[shortcut guide](http://localhost:5174/help/shortcuts). Alt+Shift+F toggles focus
mode. Escape leaves focus mode or dismisses an open dialog. Global bindings leave
text editing and composition to the focused element.

Use the app's own semantic tokens in `src/styles/tokens.css` and local shadcn/ui primitives.
Noto Sans Variable is served locally under OFL 1.1, with Unicode ranges for Latin, IPA and
Vietnamese. The command search uses cmdk (MIT) inside a Radix dialog. Add working
destinations to the shell and a route to `src/app.tsx`. Use a stable non-sensitive
`data-focus-key` on return targets and `data-scroll-key` on independently scrolling regions.

## Account data

[Study preferences](http://localhost:5174/settings/study) separates automatic account saves
from changes for the open tab. After a failed write, retry the same change or reload the
account defaults to discard the draft. Unconfirmed settings are in memory only and disappear
on reload. [Plan and usage](http://localhost:5174/account/entitlements) displays the limits and
reset times returned by Core. The server enforces each operation.

Inside a protected route, use `useLearner()` for the verified identity, profile and API client.
Prefix private query keys with `['learner', me.id]`. Pass the query signal to the client.
`request` reads JSON, `page` uses zero-based page numbers, `upload` submits FormData,
`binary` returns status, headers and a Blob, and `events` iterates authenticated SSE events.
Close an event stream on terminal state or when leaving its page. Reconcile interrupted streams
with the resource's GET before resubscribing. The account signal cancels outstanding requests
and queues on sign-out. Clear any feature-owned resources on the same signal.

Only retry transient reads automatically. Use the revision queue for full snapshots scoped
to one resource in one session. For keyed writes pass the supplied `idempotencyKey` through
to the API. A stale revision needs a fresh server read and reconciliation before starting
a new queue. Do not coalesce incremental events, spend operations or reviews.

## Sound check

Open [Sound check](http://localhost:5174/settings/audio) after sign-in. Play a local sample
or choose the YouTube clip to load the official player. Append `?lessonId=<uuid>` for a
lesson with canonical audio. Core checks access and serves the already-trimmed file.
Player times are relative to the selected segment. Seek with the arrow keys, press Space
on the timeline, or mark A and B to repeat a section. Expect keyframe-dependent precision
when seeking on YouTube. Keep all custom controls and captions outside the embed, preserve
the referrer policy and follow the [player requirements](https://developers.google.com/youtube/terms/required-minimum-functionality).

Recording requires HTTPS or localhost, a supported MediaRecorder audio format and a user
gesture. Select the microphone after granting access if device labels were unavailable.
Test recordings stay in memory and are discarded on delete, page hide or navigation.
Playback and capture share one audio focus per tab. Protected media uses the signed-in
client and revocable object URLs. Do not put bearer tokens in media URLs or persist blobs
in browser caches. See [audio fixtures](scripts/README.md#audio-fixtures) for the local
Chromium and Core round trip.

## Dictionary

Search [the dictionary](http://localhost:5174/dictionary) by headword, form or phrase.
The search order comes from Core. Use the link beside a sense to open that exact meaning.
Links take one `entryId` or `headwordId` and optional `senseId` and `mode=en-en|en-vi`.
Recent queries are limited to eight per account in the current session and can be cleared.
The app omits search text and learning context from the links it creates.

When signed in, use Alt+Shift+D or Quick lookup, pin the search next to the page, and
press Escape inside it to return. Mark only visible, released English text with
`data-lookup="sentence"` or `data-lookup="definition"` and `tabIndex={-1}`.
A sentence may carry `data-translation` only when the translation is already visible.
Use `useLookup()` for an explicit word action. Pass the verified IDs or selected term and
the visible sentence. Keep solution text out of the DOM until the learner can see it.

The player requests only the chosen regional recording. Saving is scoped to a specific
meaning and checks the notebook in batches. Removing a card requires confirmation.

## Lessons

Open [Explore](http://localhost:5174/lessons) or [My lessons](http://localhost:5174/lessons?tab=mine).
Explore accepts `q`, `channelId`, `categoryId`, `cefr`, `sourceType` and `activity`.
The URL uses a one-based `page` and an optional `view=list`. Core pages start at zero.
“Save filters” remembers the five structured filters per account in this browser.
The saved preset excludes search text, progress and page position.

Preview a lesson without leaving the results, or open `/lessons/<lessonId>` with an
optional `activityId` to filter history. Core checks plan access and visibility. A bookmark
is a shelf reference and does not grant access. Reports are available for YouTube sentences.

### Personal YouTube lessons

In My lessons, choose Create lesson or open `/lessons/create`. Checking a link shows
public and owned clips for that video. Drag the handles or type exact times from the
start of the video. Preview the first or last three seconds before submitting. The
30-second minimum and 12-minute maximum include the endpoints. Core decides whether
to reuse a clip and returns the daily balance and reset time.

Follow `/lessons/personal/<lessonId>` for live progress. The page reads the current
status before resubscribing after a disconnect. Return from My lessons to cancel an
active request, retry a failed clip, choose an activity or delete a finished private lesson.
Removing a public bookmark affects only that reference.

Organize both kinds of lesson in folders and playlists, or filter by tag. Enter one tag
or playlist name per line. Move lessons up and down inside a playlist to change the shared
order across playlists. Reload the latest organization if another tab saved first.
