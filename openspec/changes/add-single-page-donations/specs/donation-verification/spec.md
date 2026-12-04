# Spec Delta

## Purpose

Verify donation contracts independently of Stripe availability while proving successful and declined user payment flows through Stripe's real sandbox without webhook delivery.

## ADDED Requirements

### Requirement: API E2E tests focus on critical scenarios
Donation API E2E SHALL use the complete NestJS application, isolated PostgreSQL, and a singleton fake Stripe service as the only substitute. Keep five cases: successful creation, concurrent duplicates, and processed/failed/pending Stripe status. Use one request/response except the parallel pair. Assert HTTP responses. Do not enumerate origin or malformed-input combinations.

#### Scenario: Create a donation successfully
- **WHEN** a valid new donation is submitted
- **THEN** the API returns 200 and the successful donation DTO

#### Scenario: Submit the same donation twice concurrently
- **WHEN** two identical requests reach the same backend together
- **THEN** one returns 200 and the other returns an empty 204
- **AND** the responses demonstrate that the matching request is acknowledged without a second submission result

#### Scenario: Resolve Stripe payment states
- **WHEN** one status request targets a separately prepared payment
- **THEN** a processed payment returns succeeded, a failed payment returns declined, and a pending payment remains processing
- **AND** each outcome has its own single-request case and no new confirmation

### Requirement: Database and state invariants have independent coverage
Donation persistence operations SHALL have tests executing real SQL against the migrated test database. Critical idempotency, amount-immutability, terminal-ID, and state-transition rules SHALL have named boundary examples and bounded property-based coverage. Concurrency coverage SHALL prove the database constraints with the parallel HTTP pair as the only multi-request API case. Frontend workflow unit tests SHALL be deferred for this change.

#### Scenario: Concurrent insert-first creation
- **WHEN** database tests concurrently attempt to insert the same donation ID
- **THEN** exactly one request creates the record and every conflict resolves to that record without changing its immutable data
- **AND** creation does not use a preliminary existence lookup

#### Scenario: Pending work is durable before Stripe is invoked
- **WHEN** the initial submission reaches the payment adapter
- **THEN** a separate database connection can already observe the committed pending donation and recovery data

#### Scenario: Concurrent recovery uses stable provider operations
- **WHEN** tests concurrently resume the same committed pending donation
- **THEN** every request uses the same provider keys and payment reference
- **AND** conditional database writes preserve terminal outcomes without processing claims or leases

#### Scenario: Missing lookup races submission
- **WHEN** database-level status resolution and submission compete for the same donation ID
- **THEN** the ID either remains submitted or becomes definitively missing and unchargeable
- **AND** the test does not require a backend browser session

#### Scenario: Generated transition sequences preserve invariants
- **WHEN** bounded sequences of transport retries, missing results, declines, reconciliation, and successful outcomes are generated
- **THEN** the amount never changes, success never regresses, and terminal or retired identities never initiate another payment
- **AND** failures retain the random seed and replay path

### Requirement: UI E2E tests use real Stripe sandbox payments
Exactly two donation UI E2E scenarios SHALL use the actual page, hosted fields, backend, database, and real Stripe sandbox: one success and one decline. They SHALL assert visible outcomes beside an empty reset form, without reading response bodies. No webhook delivery or signing secret SHALL be required. Backend invariants SHALL retain domain-model, database, and critical API coverage. Frontend workflow unit tests SHALL be deferred.

#### Scenario: Real successful donation
- **WHEN** the browser submits a donation using Stripe's predefined successful test card
- **THEN** the page displays an accessible success confirmation beside the fresh empty form
- **AND** the test waits for that visible state without querying Stripe or inspecting HTTP response bodies

#### Scenario: Real declined donation
- **WHEN** the browser submits the predefined generic-decline card
- **THEN** the page exits loading only when the decline is established and shows a safe error
- **AND** a visible accessible decline message remains beside the empty form and its localStorage ID is cleared

### Requirement: UI test code does not call Stripe directly
UI test code, including fixtures, SHALL NOT call Stripe SDK, REST, or CLI payment APIs. Stripe.js and the backend SHALL own Stripe communication. UI outcome assertions SHALL use visible states without response-body inspection or provider-inspection endpoints. The fixture SHALL only clear all pre-existing donations in app_test before each scenario. It SHALL NOT seed or rewrite payment states, track requests, replace backend dependencies, or clean up after the scenario.

#### Scenario: Assert a payment outcome through visible form state
- **WHEN** a real browser donation completes
- **THEN** the test waits for the success confirmation or decline error and verifies that form fields are cleared
- **AND** the test runner does not retrieve Stripe payments, list charges, or use a secret Stripe key

#### Scenario: Start an isolated UI scenario
- **WHEN** a UI scenario is about to begin
- **THEN** its fixture clears all pre-existing donation records directly through the test-only SQL fixture
- **AND** all later scenario interactions go through the browser and real application

### Requirement: UI tests use predefined Stripe test cards
UI E2E scenarios SHALL use Stripe's documented card numbers for their intended outcomes, with a valid future expiry and CVC. Success and decline scenarios SHALL use distinct cards and SHALL NOT rely on random issuer outcomes or raw card data in server requests.

#### Scenario: Standard card fixtures
- **WHEN** success and failure UI scenarios run
- **THEN** success uses `4242 4242 4242 4242`, decline uses `4000 0000 0000 0002`
- **AND** card values are entered only into Stripe's hosted browser fields

### Requirement: Sandbox verification requires no webhook infrastructure
The Dev Container SHALL reproducibly include a pinned Stripe CLI, CA certificates, and browser dependencies. UI verification SHALL explicitly set STRIPE_LIVE_MODE=false, use the real sandbox, and await its backend/frontend servers without starting an event listener, registering a webhook, or requiring a signing secret. Stripe CLI SHALL support developer sandbox setup and manual inspection outside UI test code. API tests SHALL compose fake Stripe separately.

#### Scenario: Run complete verification without webhooks
- **WHEN** full verification runs with valid sandbox API credentials and no webhook configuration or event listener
- **THEN** unit checks precede one test-database reset, migration, and baseline seed
- **AND** database, fake-Stripe API E2E, and real-sandbox UI E2E suites run serially in that order
- **AND** server readiness is established before browser tests and no webhook delivery is required for them to pass

### Requirement: Missing prerequisites fail visibly
UI verification SHALL fail with a clear prerequisite error when sandbox credentials are absent, expired, live-mode, incompatible, or the test servers cannot become ready. A blocked hosted payment interaction or unavailable Stripe service SHALL fail the real test instead of being silently skipped, substituted, or counted as passing.

#### Scenario: Temporary sandbox expired
- **WHEN** the configured temporary sandbox is no longer usable
- **THEN** verification reports that sandbox credentials must be refreshed or claimed without printing those credentials

#### Scenario: Hosted card interaction cannot complete
- **WHEN** Stripe prevents the browser from completing the real payment flow
- **THEN** the scenario fails visibly with sanitized diagnostics
- **AND** an empty form alone cannot pass without the expected visible success or decline message

### Requirement: Test lifecycle preserves isolation and credentials
API/database tests SHALL restore their data in awaited teardown. UI tests SHALL clear all prior donations before each scenario and leave their resulting records until the next reset. The reset SHALL be test-only SQL restricted to app_test; production SHALL contain no test administration objects or routes. UI payment processing SHALL use the ordinary real Stripe adapter. Secrets SHALL remain absent from reports.

#### Scenario: Previous UI scenario left donations
- **WHEN** the next UI scenario begins, including after a prior failure
- **THEN** its fixture clears all existing test donation records before opening the form
- **AND** cleanup failure prevents that scenario from starting
- **AND** the fixture performs no other backend state manipulation

#### Scenario: API fake cannot be enabled through the public API
- **WHEN** an ordinary client uses the application outside the API test composition
- **THEN** the client cannot select fake payment success or invoke test administration routes

### Requirement: API fixtures separate provider and database setup
API cases SHALL treat the backend as a black box. The complete backend SHALL use a singleton fake Stripe service as its only substitute. A separate fixture SHALL insert prerequisite donation rows directly with SQL before requests. Cases SHALL NOT query backend storage after requests or call domain services. HTTP fixtures own complete application startup. Tests SHALL NOT assert fake internals or fixture callbacks.

#### Scenario: Prepare an existing payment for status lookup
- **WHEN** a status scenario needs an existing donation and Stripe payment
- **THEN** the Stripe fixture prepares the provider outcome and the database fixture prepares the donation separately
- **AND** the request under test and outcome assertions use HTTP and the provider boundary only
