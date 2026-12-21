# Isolated learner browser tests

Use a local Docker daemon, Compose 2.24.4 or newer (for `!override`), Python 3.10+,
Java 25, FFmpeg, Node 24 and pnpm. Follow the [workspace setup](../README.md) for dependencies
and Chromium. From the repository root, prepare the Java classes and run the suite.

```sh
make verify-java
python3 apps/learner-web/scripts/auth-e2e.py --check
python3 apps/learner-web/scripts/auth-e2e.py
```

The check verifies FFmpeg, reads the checkout's Failsafe classpath and resolves the disposable Compose
configuration without starting services. Repeat Java verification after changing Core.
The full run needs free loopback ports 15432 (Postgres), 18081 (Keycloak), 18080 (Core)
and 4174 (Vite preview). It uses the development images, realm import and bootstrap in
a random Compose project with a fresh volume. It starts Core from compiled classes using
temporary local storage. No development accounts, external identity providers or datasets
are required.

The runner builds the learner package with the isolated Core and Keycloak endpoints.
It supplies `LEARNER_AUTH_E2E=isolated` and generated fixture credentials only to
`pnpm e2e`. Onboarded learners have WORK/B1/20 plans. Tests update only disposable accounts,
including an image upload. A terminal test lesson exercises SSE without calling a provider. The locked learner simulates a
pending identity-provider sync. The admin fixture lacks the learner role. The runner checks
the two distinct Mobile login denials before launching the browser suite. It ignores
`PLAYWRIGHT_BASE_URL` and uses the local preview.

On exit the runner stops its Core process and removes its Compose project and volume.
If the process is forcibly killed, inspect the random `lyreoqa…` project shown in the
Compose output before removing any resources. Rebuild the learner package with the
intended environment before using its generated `dist` outside this test.

## Lesson fixtures

[The catalog fixtures](lessons.sql) add 26 public entries across two categories,
six CEFR levels and three source types. Together with the two media fixtures the
catalog has 28 results. The video IDs and channels are synthetic and exercise
metadata and player integration with a simulated YouTube player. They cannot
stream public videos.

All authored Watch activities link to their sentences explicitly. “The last train”
(lesson suffix 007, Watch 071, Dictation 072, Shadowing 073) reuses the local
four-second tone. “Meet me by the bank.” spans 0–1600 ms with timed words,
two thought groups, vocabulary, grammar and a usage note. The word “bank”
starts at 1050 ms and has two dictionary senses. “Don't miss the train!”
spans 2200–4000 ms with no word timestamps. Both sentences include Vietnamese
translations and US IPA.

“Ordering lunch” (lesson suffix 006, Watch 061) uses `QAclip00006` from
1200 to 31200 ms in the source. Its sentences span 0–2100 and 3000–4700 ms
relative to the clip. Only the first sentence has word timings.

For `LEARNER_QA_EMAIL`, “Morning coffee” is complete, “City commute” needs Plus,
and “At the station” has seven Dictation attempts across two reportable sentences.
The private clip “My train ride” appears only on that learner’s shelf. Its creation
predates the current quota window. Public bookmarks can be added and removed without
changing that personal clip.

## Dictionary fixtures

[The two synthetic publications](lexicon.sql) cover the inflected form `banks`,
two distinct bilingual senses for `bank` and the English-only phrase `break the ice`.
The US recording uses the local tone below solely to exercise playback. The UK variant
has no recording. Neither fixture uses a remote audio source.

Use `LEARNER_QA_DICT_EMAIL` for saving and removing individual senses. The separate
`LEARNER_QA_QUOTA_EMAIL` account starts with enough generated cards to fill the current
free plan capacity. Other learners and the quota policy remain unchanged.

## Audio fixtures

A generated 440 Hz tone provides four seconds of trimmed 16 kHz mono WAV for the
published test lesson `80000000-0000-4000-8000-000000000005`. Its original source spans
1200–5200 ms. The learner audio endpoint serves authenticated byte ranges through Core.

After Playwright finishes, the runner feeds the synthetic browser recording `mic.webm`
to Core's compiled `AssessmentAudio.prepare` and checks for nonempty mono 16 kHz PCM16.
This exercises decoding only. It does not submit an assessment or contact a provider.

The recording and screenshots are temporary by default. To retain them, set
`LEARNER_QA_DIR` to a fresh private directory outside the checkout. Repeat only the
decoder check with a synthetic browser capture using the command below.

```sh
python3 apps/learner-web/scripts/auth-e2e.py --decode "$LEARNER_QA_DIR/mic.webm"
```

## Personal lesson fixtures

The test runner disables the job scheduler and seeds cached YouTube metadata in the
disposable database. The browser tests submit requests to Core and advance only their
own queued fixture to running or failed. The completed private lesson is pre-published.
No external video or paid inference is needed. The access test temporarily hides a
fixture and restores its visibility.

The four browser projects share one loopback address and reuse accounts. In this
disposable Core only, the general bucket is 600 per minute and the limiter shared
by authentication and personal lesson inspection uses 100 per minute per scope.
The membership quotas are unchanged. The suite exercises the retry countdown
with a controlled 429 response.
