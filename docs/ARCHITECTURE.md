# Lyreo architecture

Lyreo is an English-learning system with Mobile as the primary learner client, Admin Web for content managers and operators, and Learner Web for browser-based study. Keycloak provides identity. Core owns business behavior and durable data; a separate FastAPI process executes AI capabilities.

## System and containers

```text
Mobile -- native auth and API --> Core Service (Spring Boot)
Learner Web -------------- API --> Core Service
Admin Web ---------------- API --> Core Service
Both Web clients --- OIDC PKCE --> Keycloak <-- confidential auth -- Core Service

Core Service --> PostgreSQL (state and jobs)
             --> R2 (artifacts)
             --> AI Service (FastAPI, technical inference)
```

Core is one deployable Java modular monolith. PostgreSQL stores normalized product and workflow state. Flyway owns its schema. R2 stores large artifacts behind a storage port; local development uses filesystem storage. The AI Service has no business database or workflow ownership.

## Building blocks and dependency direction

`apps/*` are deployable/composition roots. `modules/*` own business capabilities; `platform/*` owns reusable technical infrastructure; `libs/*` holds intentionally shared Java contracts. Core assembles modules and does not own their domain behavior.

Business capabilities include identity and learner; lesson and speech assessment; lexicon and vocabulary; grammar and TOEIC; curriculum and gamification; analytics, notification, AI administration, and low-priority chat. Detailed behavior belongs in [requirements](README.md), not this building-block view. Each producer owns detailed progress and attempts; analytics projects summaries from published facts.

```text
api / inbound adapter -> application -> domain
infrastructure       -> application ports / domain
```

Domain and application code do not depend on HTTP, persistence adapters, object storage SDKs, model runtimes, or client frameworks. Cross-module collaboration uses named/public Spring Modulith interfaces, shared contracts, or events. Modules do not import each other's repositories, entities, or internal adapters. Platform code does not depend on business modules.

[Learner Web](../apps/learner-web/README.md) is a separate browser application. It signs in with a
dedicated public Keycloak client using Authorization Code with PKCE. Keycloak hosts registration
and optional Google identity brokering. The browser uses the same Core learner APIs as Mobile.
See [D-044](DECISIONS.md#d-044--learner-web-application-2026-12-21).

Mobile, Learner Web and Admin Web own independent visual foundations and components. [Mobile](../apps/mobile/README.md#ui-theme-ownership) owns its tokens under `apps/mobile/src/theme`; Admin owns its shadcn preset, theme CSS (including status colors), typography, radius and density. [`i18n`](../packages/i18n/README.md) owns shared EN/VI resources. Domain/API contracts remain shared where needed; presentation parity is not required.

## Important runtime scenarios

An asynchronous Lesson build accepts an authorized request, persists a job and product state, then workers claim durable PostgreSQL steps. Workers check cancellation, renew leases, and fence writes before committing. [Lesson Build](features/lesson-build.md) owns the workflow; the [jobs protocol](architecture/background-jobs.md) owns claim, recovery, and cancellation semantics.

When business work needs inference, Core selects capability, route, prompt, and expected output. FastAPI executes technical STT, alignment, TTS, NLP, generic LLM, or judging and returns a normalized result. Core audits the invocation and commits business state. The [AI execution contract](architecture/ai-execution.md) owns that boundary.

Mobile signs learners in and registers them through Core's confidential Keycloak client. Admin Web and Learner Web authenticate with Keycloak over OIDC Authorization Code with PKCE. Core validates Keycloak access tokens and enforces resource authorization, scoring, and rewards. The [HTTP contract](architecture/http-api-contract.md) owns versioning, successful responses, Problem Details, and correlation IDs.

Library drafts, shared questions, source conflict handling and learner snapshots follow the
[editorial architecture](architecture/library-editorial.md).

## Cross-cutting constraints and risks

PostgreSQL is workflow truth; UI events and raw AI artifacts are not checkpoints. Store object keys rather than expiring URLs. Configuration precedence belongs in [configuration](CONFIGURATION.md), import semantics in [data pipelines](DATA_PIPELINES.md), and architecture rationale in [decisions](DECISIONS.md). Unresolved product or deployment choices are tracked in [open questions](requirements/open-questions.md).

<a id="backend-module-package-structure"></a>
## Backend module package structure

Production business modules use `api`, `application`, `domain`, and `infrastructure` as stable top-level concerns where needed. They are roles, not mandatory empty folders. Keep packages flat while cohesive; split deeper by real use case or adapter responsibility. Outbound abstractions belong in `application/port`; JDBC/JPA implementations belong in `infrastructure/persistence`. `api` is inbound transport, not Java cross-module visibility. Named interfaces and shared events define cross-module exposure. Avoid generic `common`, `utils`, `helpers`, `impl`, or `misc` buckets.
