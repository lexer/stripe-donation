# Agent instructions

This repository implements a single-page USD card donation application using
Stripe. Follow the tooling and verification requirements below.

## Repository layout

Keep each application's code in its own folder directly under the repository root:

| Folder | Application |
| --- | --- |
| `backend/` | Backend services |
| `web/` | Customer-facing web frontend |
| `shared/` | Shared API DTO library |

Keep application-specific source, tests, and configuration in the owning folder.
Use the repository root for shared tooling, workspace configuration, and agent
instructions. Create application folders as those applications are introduced.

Keep generated code in a dedicated
`generated/` directory outside the handwritten source tree. Place
application-specific output in the owning application, such as `web/generated/`
alongside `web/src/`. Update generated files through their generators.

## Tooling

Use TypeScript for backend, frontend, and shared library code, including tests.

| Tool | Purpose | Expectations |
| --- | --- | --- |
| [SolidJS](https://www.solidjs.com/) | Main UI framework | Use SolidJS for the web frontend in `web/`. |
| [NestJS](https://docs.nestjs.com/) | Backend HTTP framework | Use NestJS for backend HTTP APIs. Keep controllers focused on transport and business logic separate. |
| [Postgres.js](https://github.com/porsager/postgres) | PostgreSQL client | Use Postgres.js for backend database access with parameterized queries. Keep application runtime database access in persistence adapters. |
| [dbmate](https://github.com/amacneil/dbmate) | SQL migrations | Write all dbmate migrations directly in versioned SQL files and replay them before loading bootstrap data. |
| [Biome](https://biomejs.dev/) | Primary linter and formatter | Use a strict configuration with the full recommended rule set enabled. Check formatting and import organization, and fail verification on warnings or errors. |
| [pnpm](https://pnpm.io/) | Package management | Use pnpm consistently for dependencies and scripts. Commit `pnpm-lock.yaml` and use frozen-lockfile installs for local verification. |
| [Dev Containers](https://containers.dev/) | Local development environment | Use exactly one container per worktree for the backend, web frontend, PostgreSQL, and all tests. |
| [Vitest](https://vitest.dev/) | Unit and database testing | Write unit tests only for domain models, without network or database dependencies. Test every DAO operation with real queries against the isolated PostgreSQL test database. |
| [Playwright](https://playwright.dev/) | End-to-end UI testing | Prioritize complete user flows in the real web application, including keyboard interactions and error states. Use application APIs for scenario setup and cleanup where possible. |
| [fast-check](https://fast-check.dev/) | Property-based testing | Use alongside Vitest for critical business logic. Define invariants and bounded generators, retain counterexamples, and record seeds and replay paths for failures. |

## Codex thread worktrees

Start every new Codex thread in its own dedicated Git worktree based on the latest
`main`. Run `git fetch origin main` and resolve `refs/remotes/origin/main` before
creating the worktree. Report fetch failures rather than silently using a cached
base. Continue using the same worktree throughout the thread, and preserve the
primary checkout and other threads' worktrees.

## OpenSpec pull requests

Open each PR as soon as it is ready: proposal, implementation, then archive.
Use one native GitHub stack per change, with all branches in the same repository.
Target `main` for the proposal and the previous PR's head branch for each later PR.

Link the first two PRs with `gh stack link --base main PROPOSAL_URL IMPLEMENTATION_URL`.
Append later PRs with `gh stack link STACK_NUMBER NEXT_PR_URL`. Install the extension
if needed with `gh extension install github/gh-stack`. Verify the order in GitHub's
stack map.

Merge in stack order. Keep each proposal or implementation PR open until its
successor is linked.

## Local development

Use the [worktree-container skill](.agents/skills/worktree-container/SKILL.md)
to manage the current worktree's development container.

Give each worktree its own Docker Compose project with exactly one Dev Container.
Run `backend/`, `web/`, the PostgreSQL server, and all verification tools
inside that same container. Each container must have its own PostgreSQL instance,
with separate development and test databases. Isolate the container, network,
dependency volumes, database storage, and test data from other worktrees. Use a
unique project name per worktree and unique or dynamically assigned host ports.

The container must follow the
[Development Container Specification](https://containers.dev/). Install dependencies
and run development servers and verification commands inside it.

Run E2E tests there as well, including the Playwright runner and browser, against
the applications in that same container. Include the required browsers and system
dependencies in the container setup.

Use the persistent `app_dev` database for manual testing. Reset it on demand
with the worktree-container helper's `reset-dev-db` action when existing
development data can be discarded. Verification uses the separate `app_test`
database. Scope both databases and their resets to the owning worktree.

Keep versioned SQL migrations in `backend/db/migrations/` and apply them with
dbmate before loading data. Store baseline entities in `backend/db/seed.json`,
with separate fixtures for `app_dev` and `app_test`. Run `pnpm db:seed` in
`backend/` to load the fixtures for `DATABASE_URL` using hand-written,
parameterized SQL. Keep the seed script independent of the NestJS application.
Apply writes in a transaction and use stable IDs so rerunning the seed does not
duplicate rows. A project without seed fixtures starts with an empty baseline.

## API contracts

Define HTTP request, response, and error DTOs in the root-level `shared/`
library. Import the same DTOs in the NestJS backend and TypeScript clients.
Keep the library independent of application code and framework dependencies so
clients can use it directly. Apply runtime validation to incoming requests in
the backend.

Map explicitly between DTOs and domain models at the API boundary. Update the
shared DTOs and their consumers together when the API changes.

## UI design system

Maintain a reusable design system in `web/` for its design tokens, UI
components, and interaction patterns. Compose feature UI from that application's design
system and reuse existing elements before introducing new ones.

Keep the design system independent of domain models and business logic. Components
must use generic presentation props and events rather than importing domain
models. Adapt domain models to presentation props in the feature's UI layer.

When new UI elements are introduced, extend the design system with reusable
components, variants, and tokens as needed in the same change. Progressively
update each application's system to keep visuals, behavior, and accessibility
consistent across its features.

## Code organization and clarity

Use the checked-in Biome configuration for TypeScript formatting and linting.

Allow all comments in generated code and preserve them as emitted by the generator.
In handwritten code, the only allowed comments are dbmate's required migration
directives, such as `-- migrate:up` and `-- migrate:down`.
Express intent through descriptive names, small functions, and clear structure.

Within each application, organize top-level code by feature or business capability.
Within each feature, split code into layers such as domain, data access, transport,
and UI where applicable. Keep these layers inside the feature rather than creating
application-wide layer directories.
The application's independent design system may live outside feature folders as
a shared UI module.

Use object-oriented design for handwritten application code. Implement interfaces
that define behavior with TypeScript classes that declare `implements`.

Put business rules, invariants, and state transitions in the domain model class
that owns them. Use a domain service or a pure domain function for rules with no
natural class owner.

Within each feature, separate the domain core from persistence and transport
adapters and keep business rules independent of databases, HTTP, and UI frameworks.

Connect the core to adapters through narrow interfaces. In the backend, use the
built-in NestJS dependency injection container to wire controllers and providers.
Declare each NestJS module in its own `*.module.ts` file.
Register domain services through NestJS providers at the application boundary
and keep the domain core independent of NestJS.

In the web frontend, wire dependencies manually with handwritten factory
functions and pass them through class constructors. Use constructor injection
in both the backend and frontend.

For application runtime code, keep database records, row types, SQL queries, and
driver-specific query results inside data access functions or classes. Data access
functions and DAO classes must map database records to domain models before
returning them. Do not expose database data objects or queries through their
public interfaces.

Write all dbmate migrations directly in versioned `.sql` files. Migration SQL is
an explicit exception to the runtime data access restriction.

## Verification

Run `./verify` locally before opening or updating any PR. It runs lint and
formatting checks, builds both apps, and runs all available test suites in the
worktree container. Use `./verify-backend` and `./verify-frontend` for targeted
checks during development.

Write unit and property-based tests only for domain models, including frontend
domain models. Do not unit-test configuration, transport adapters, controllers,
exception filters, UI components, UI workflow coordinators, view models, or
fixtures. Use the existing database and E2E suites for integration coverage.

Place domain model unit and property-based tests under each app's `test/unit/`. Place backend
database and DAO tests in `backend/test/database/`, API tests that send HTTP
requests to the running backend in `backend/test/api-e2e/`, and Playwright
browser tests in `web/test/ui-e2e/`. Use the `*.test.ts` suffix for each suite.

Run all selected apps' unit and property-based tests first, without a database.
Before the database and E2E suites start, recreate `app_test` once per
verification run, apply all migrations, and load the shared baseline from
`seed.json` using the standalone SQL seed script. Database tests, API E2E tests,
and UI E2E tests share that prepared database and run in that order, as
applicable. Start test backends with `TEST_DATABASE_URL`. Fail verification if
database preparation fails. Disable parallel workers and concurrent tests.

API and database tests restore the seeded baseline in awaited teardown or a
finally block, including after failure. Real Stripe UI tests instead clear all
pre-existing donations in the isolated app_test database before each scenario.
Their fixture may perform only that reset, with no request tracking, state
seeding, dependency replacement, provider calls, or after-scenario cleanup. UI
scenarios drive the real application and Stripe sandbox as a black box. Cleanup
failure must prevent a scenario from starting. Keep all resets scoped to the
owning worktree test database.

CI is not required. Run applicable checks locally before completing a change.

Cover every DAO and data access operation with database tests that execute real SQL
queries against the worktree's migrated and seeded PostgreSQL test database. Do
not mock database calls. Check returned domain models, persisted effects, and
relevant boundary and failure cases through the data access interfaces.

DAO test teardown may run SQL directly against the worktree's isolated test
database or use data access functions or classes to restore the seeded baseline.
DAO tests must run independently and in any order.

Keep API E2E tests focused on critical endpoint behavior: successful donation
creation, simultaneous identical submissions, and processed/failed/pending payment
status. Use one request/response per case, except the concurrent duplicate case,
which sends two identical requests together and expects one 200 and one empty 204.
Use real isolated PostgreSQL and a handwritten Stripe fake. Treat the backend
as a black box: start the complete application with a singleton fake Stripe service as its
only substitute and prepare prerequisite donation rows with a separate direct SQL
fixture. API cases assert HTTP responses without querying backend storage or calling domain
services. Keep application startup and DI in HTTP fixtures. Keep setup and cleanup
separate. Leave detailed validation, origin variations, and other edge cases to
unit and database coverage. Keep essential readiness and contributors
checks without enumerating every malformed input.

Keep fake services and database setup/reset helpers in test directories, not in
production source. Do not add test-only controllers, listeners, storage adapters,
or configuration branches to the backend implementation. A separate fixture uses
direct SQL to prepare API scenario prerequisites and restore their data. UI
fixtures may only clear all pre-existing donations directly from app_test before
each scenario. Do not test fixture/fake internals or add assertion callbacks to
fake services. Test database helpers must reject databases other than app_test.

For `web/`, focus UI coverage on Playwright E2E tests against the real web
application and backend. Each test covers a single user scenario, which may
require multiple UI steps to reach and verify the expected outcome. Use frontend
unit tests only for client-side domain models without network or database dependencies.

Critical business rules should have both named boundary examples and property-based
tests. Name tests for the behavior they verify, and do not disable checks or skip
failing cases to make verification pass.

Do not use mocking frameworks or framework-provided mocking utilities. When a
test needs a substitute dependency, write a stub class for fixed responses or a
fake class for stateful behavior. Implement the dependency's interface and pass
the instance through the receiving class's constructor.
