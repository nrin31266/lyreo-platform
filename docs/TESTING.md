# Lyreo Testing Strategy

This document is the canonical reference for Lyreo's testing philosophy, structure, and tooling.
Completion requires fresh evidence for the affected area.
Run commands and local setup are owned by [`README.md`](../README.md). Test/validation loop
practices are in [`DEVELOPMENT.md`](DEVELOPMENT.md#verification-loop).

## 1. Testing philosophy

Tests are executable evidence of behavior, not product requirement authority. A passing test proves
the code does what the test says — it does not prove the product requirement is correct or complete.
Requirements are owned by `docs/requirements/`; tests verify them, not define them.

Prefer testing observable behavior over implementation detail. A test should break when the system
stops doing the right thing, not when internal structure is refactored. This means asserting on
outputs, state transitions, published events, and HTTP responses rather than on which internal
method was called or how many times.

## 2. Structural guardrails vs product behavioral tests

Starter architecture and migration guardrails verify module boundaries, database baselines, and
infrastructure rails. They do not represent product completeness and must not be cited alone as
evidence that a feature is done.

Product features are covered by behavioral unit, `@ApplicationModuleTest`, Testcontainers integration,
and frontend component tests exercising real business rules, alongside live full-stack smoke checks.
The structural guardrails remain active as invariants alongside behavioral coverage.

## 3. Java testing

### Unit tests

- File suffix: `*Test.java`, colocated in `src/test/java` of the owning Maven module.
- Runner: Maven Surefire — `make test-java`.
- Characteristics: fast, no Spring context, no external dependencies.
- Tools: JUnit Jupiter, AssertJ, Mockito (for meaningful boundaries only).
- Use for: domain logic, application services with injected ports, value objects, policies.

### Module tests

- Test business logic within a single module that requires Spring bean wiring.
- Use `@ApplicationModuleTest` only when the test genuinely needs the module's Spring context.
- Still colocated in the owning module's `src/test/java`.
- Avoid starting more context than necessary; an `@ApplicationModuleTest` bootstraps only the
  target module and its dependencies, not the full application.

### Integration tests

- File suffix: `*IT.java`, colocated in `src/test/java` of the owning Maven module.
- Runner: Maven Failsafe — `make verify-java`.
- Use PostgreSQL Testcontainers (`@ServiceConnection`) for tests that depend on real SQL semantics,
  constraint behavior, or Flyway migration correctness.
- Docker must be running locally or in CI.

### Application-level tests

- Location: `apps/core-service/src/test/java`.
- Purpose: cross-module composition, Flyway baseline verification, HTTP wire contracts, Spring
  Modulith boundary verification, and global exception handling.
- These are the only tests that belong in the Core Service test root. Ordinary business module
  tests belong with their owning module.

### Architecture tests

- Architecture tests verify module dependency boundaries, package structure invariants, and
  Spring Modulith rules.
- These are structural guardrails, not behavioral tests. They prevent accidental coupling between
  modules.

## 4. Python testing

All Python subprojects use `pytest` through `uv`-managed environments. Do not install test
dependencies into system Python.

| Subproject | Test location | Make target |
|---|---|---|
| AI Service | `apps/ai-service/tests/` | `make test-ai` |
| Data Import | `tools/data-import/tests/` | `make test-data-import` |

Each subproject's `pyproject.toml` declares its test dependencies under a `dev` extra.

## 5. Admin Web testing

- Framework: Vitest + React Testing Library + jsdom.
- Run via: `pnpm --filter @lyreo/admin-web test` (or `make test-frontend` for all frontend tests).
- Component tests focus on user-observable behavior: what renders, what happens on interaction,
  what gets submitted. Do not assert on component internals or snapshot structure.

## 6. Mobile testing

Use the [MOB-27 worksheet](../apps/mobile/QA.md) for device coverage and the Android and iOS
Hermes export checks. Record native results separately from component and HTTP fixture tests.
For WEB-32 or MOB-27, keep the machine-readable matrix report outside the checkout and run
`pnpm --filter @lyreo/mobile qa:verify -- /absolute/path/mobile-qa.json`. The validator requires
all three device columns and all 15 journeys to carry `PASS`, `FAIL` or `BLOCKED` with evidence.
It returns a non-zero status while any cell is `FAIL` or `BLOCKED`. `--allow-blocked` is for a
draft report during collection and does not close the gate.

- Framework: Jest + jest-expo + React Native Testing Library.
- Run via: `pnpm --filter @lyreo/mobile test` (or `make test-frontend`). The current command
  runs Jest component tests and retains the existing pure TypeScript foundation suite.
- Component tests for native components follow the same behavioral principle as Admin Web.
- Platform-specific behavior may require conditional test setup but should still test outcomes,
  not implementation.

## 7. Shared TypeScript packages

`packages/i18n` owns shared locale metadata and translation resources. Type correctness is verified
by `pnpm typecheck`, and repository validation checks EN/VI key parity. Platform theme tokens live
with each app: Mobile typechecks its local foundation and tests text contrast; Admin tests theme
selection/persistence and verifies CSS status colors in the browser.

## 8. Learner Web

Run `pnpm --filter @lyreo/learner-web test` for Vitest and React Testing Library checks.
For the browser suite, follow the [Learner Web setup](../apps/learner-web/README.md) to install
the Playwright browser. Start `make dev-infra`, then keep `make core` running. In another terminal
run `make build-web` followed by `make e2e-learner`.

Playwright uses the production bundle through Vite preview at `http://localhost:4174`.
Chromium is the default engine. To run the same focused case on an installed alternate
engine, set `E2E_BROWSERS=firefox,webkit` and pass `--project=firefox-desktop` or
`--project=webkit-desktop`. A missing WebKit host library is an environment blocker and
must be recorded instead of being treated as a passing browser result.
WEB-01 checks direct navigation, reload, unknown routes and Core availability. Record the
live health response separately from simulated failures. The default suite requires no login. Run the
[isolated auth suite](../apps/learner-web/scripts/README.md) for registration, PKCE,
role and lock denials, session renewal, logout, multiple tabs and onboarding. It compares
the browser identity and saved profile against the native Mobile API on the same Core.
It also exercises protected audio, synthetic WebRTC capture with full Chromium, decoding in
Core, dictionary search, pronunciation, two distinct saved senses and notebook limits.
External Google consent needs separate verification with an authorized client.

## 9. Naming and location

Tests live with their owning module or application in the standard test directory for that
platform. Do not create a separate top-level `tests/` directory or centralize tests outside their
owning module.

- Java: `<module>/src/test/java`, mirroring the production package hierarchy.
- Python: `<subproject>/tests/`.
- TypeScript: colocated with source or in a `__tests__/` directory within the app/package.

## 10. Test doubles guidance

- Prefer fakes and stubs over mocks. A fake port implementation that behaves like the real thing
  is more resilient to refactoring than a mock that asserts on call sequences.
- Never mock domain models. Domain objects are the system under test or direct collaborators;
  replacing them with mocks removes the behavior being tested.
- Mock at meaningful architectural boundaries: ports, gateways, external service clients. Do not
  mock internal collaborators within the same module unless there is a compelling reason.
- For database-dependent behavior, prefer Testcontainers over mocking repositories.

## 11. Coverage philosophy

- Meaningful business logic needs tests that exercise its observable behavior and failure paths.
- Coverage is a diagnostic for missed paths, not a global numeric quota. Any future threshold needs
  an explicit decision.
- Do not test: records, simple DTO accessors, constants, simple enums, `package-info.java`,
  configuration holders, or builder boilerplate.
- JaCoCo is configured across all Maven modules for local feedback. Reports are generated at
  `<module>/target/site/jacoco/index.html`.
- Do not add trivial tests solely to raise a coverage metric.

## 12. CI mapping

Make targets are the stable interface between developer workflow and CI pipelines.

| CI job | Make targets / commands | What it covers |
|---|---|---|
| Java | `make verify-java` | Unit tests (Surefire), integration tests (Failsafe) |
| Python | `make test-ai`, `make test-data-import` | All Python subproject test suites |
| Frontend | `make lint-frontend`, `make typecheck`, `make test-frontend`, `make build-web` | Lint, type checking, component tests and both web builds |
| Repository policy | `make validate`, `make test-tooling` | Doc validation, syntax checks, repo structure rules |
| Full check | `make check` | All of the above in sequence |
| Learner Web browser | `make build-web`, `make e2e-learner` | Playwright with live Core, separate from `make check` |

`make validate` is the minimum offline guardrail. `make check` provides full verification and is
the standard pre-merge gate.

## 13. End-to-end testing

A live full-stack E2E smoke script ([`smoke_fullstack_e2e.py`](../tools/research/smoke_fullstack_e2e.py))
verifies real HTTP flows across Core Service, PostgreSQL, Keycloak, and FastAPI AI Service (login,
audio byte-range streaming, dictation progressive checks, shadowing idempotency & cross-learner
isolation, and lexicon-to-vocabulary persistence). Mobile end-to-end walkthroughs are additionally
verified locally against the Android emulator (`make emu`) and recorded in `docs/assets/`.

CI runs the [Learner Web Playwright suite](#8-learner-web) against a local Core instance.
Device testing remains part of the [Mobile worksheet](../apps/mobile/QA.md).

## Library cutover verification

Library integration tests use PostgreSQL/Testcontainers for immutable publication, draft isolation,
source-choice re-edit, restore/deletion guards and concurrent/idempotent learner submit. Editorial
file tests cover CSV quoting/Unicode/formula protection/version/size/row limits. AI tests reject
answer edits, malformed output and stale acceptance; the deterministic FastAPI mock emits a valid
WAV. Import reconciliation integration uses `IMPORT_TEST_DATABASE_URL` and owns a generated schema
only; CI supplies a dedicated PostgreSQL service for that test. Source fingerprint tests include
reassigned question-position links.

`make check` runs validation, Java verification, Python suites, frontend lint, component tests, type checking
and production builds. A real local Admin browser smoke complements these tests. Admin browser authentication
remains outside the CI suite. Verify paid-provider output quality and live R2 separately from
mock AI and local storage. Report cloud reuse separately.
