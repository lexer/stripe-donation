# Spec Delta

## Purpose

Verify donation contracts independently of Stripe availability while proving complete user payment flows and poll-driven recovery through Stripe's real sandbox without webhook delivery.

## ADDED Requirements

### Requirement: API E2E tests exercise one request and response
Every donation API E2E test SHALL send one HTTP request under test to the real application and assert its status, shared response DTO, and expected effect. The test SHALL use the real isolated database and a handwritten fake Stripe dependency. Setup and cleanup SHALL be separate from the request under test, and the suite SHALL NOT require real Stripe credentials or external Stripe network access.

#### Scenario: Test a successful submission response
- **WHEN** a valid donation request is sent to a backend configured with fake Stripe success
- **THEN** the test checks that request's response and expected persisted outcome without calling Stripe

#### Scenario: Test idempotent replay without a multi-request test
- **WHEN** a replay request is sent against a separately prepared existing donation and its recorded provider operation
- **THEN** the test asserts the returned existing outcome and absence of another payment operation
- **AND** a different test covers initial submission

#### Scenario: Cover errors as independent contracts
- **WHEN** the suite tests decline, invalid input, changed amount, retired IDs, pending payment, or status resolution
- **THEN** each case has its own single request/response assertion and isolated prerequisites

#### Scenario: Persistence fails before payment initiation
- **WHEN** a single submission request cannot commit its pending donation
- **THEN** its API test verifies that the fake Stripe dependency was not invoked

#### Scenario: Recover an abandoned committed operation
- **WHEN** a single status request targets a separately prepared committed pending donation without any processing claim or lease
- **THEN** its API test verifies guarded payment resumption from stored data using the original provider keys
- **AND** separate cases cover no payment yet, an existing unconfirmed payment, and payment completed before its local outcome was stored

### Requirement: Database and state invariants have independent coverage
Donation persistence operations SHALL have tests executing real SQL against the migrated test database. Critical idempotency, amount-immutability, terminal-ID, and state-transition rules SHALL have named boundary examples and bounded property-based coverage. Concurrency coverage SHALL prove the database constraints without turning API E2E cases into multi-request workflows. Polling timing SHALL have deterministic scheduler tests.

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

#### Scenario: Verify polling timing without real-time sleeps
- **WHEN** frontend model tests advance a controllable scheduler through unresolved results, transport failures, and slow requests
- **THEN** they verify immediate recovery lookup and subsequent 1, 2, 4, then repeated 5 second delays measured after each completed request
- **AND** they verify no overlapping status requests, cancellation on terminal outcome or ID change, and retention of the ID while unresolved

### Requirement: UI E2E tests use real Stripe sandbox payments
Donation UI E2E tests SHALL interact with the actual page and Stripe-hosted fields using the real backend, database, and sandbox. Application Stripe calls SHALL remain real. Payment-outcome assertions SHALL wait for visible success or decline messages and verify the reset form without inspecting network response bodies. The suite SHALL run without webhook delivery or a signing secret.

#### Scenario: Real successful donation
- **WHEN** the browser submits a donation using Stripe's predefined successful test card
- **THEN** the page displays an accessible success confirmation beside the fresh empty form
- **AND** the test waits for that visible state without querying Stripe or inspecting HTTP response bodies

#### Scenario: Real declined donation
- **WHEN** the browser submits a predefined generic-decline or insufficient-funds card
- **THEN** the page exits loading only when the decline is established and shows a safe error
- **AND** a visible accessible decline message remains beside the empty form and its localStorage ID is cleared

#### Scenario: Submit again after a decline
- **WHEN** the donor fills the fresh form with a predefined successful card after a decline
- **THEN** the new submission uses a new donation ID and can use a new amount
- **AND** browser interactions do not resubmit the declined donation ID

#### Scenario: Open a tab with a missing ID
- **WHEN** localStorage contains an ID that the backend authoritatively resolves as missing
- **THEN** the page clears that ID and displays an empty form
- **AND** a delayed submission for the discarded ID cannot later charge

#### Scenario: Open a tab with unresolved status
- **WHEN** localStorage contains an ID whose payment outcome is unknown
- **THEN** the tab displays loading, retains the same ID, and does not submit a new donation

#### Scenario: Recover an interrupted real payment
- **WHEN** a real sandbox donation is submitted and the page is refreshed, opened in another tab, or loses a response
- **THEN** the page retains the original donation ID while unresolved and transitions from loading to a visible terminal message and empty form without submitting a replacement ID

### Requirement: UI test code does not call Stripe directly
UI test code, including fixtures, SHALL NOT call Stripe SDK, REST, or CLI payment APIs. Stripe.js and the backend SHALL own Stripe communication. UI outcome assertions SHALL use visible states without response-body inspection or provider-inspection endpoints. Recovery tests SHALL check browser storage where relevant. Setup/cleanup SHALL use application APIs or the isolated application test administration listener.

#### Scenario: Assert a payment outcome through visible form state
- **WHEN** a real browser donation completes
- **THEN** the test waits for the success confirmation or decline error and verifies that form fields are cleared
- **AND** the test runner does not retrieve Stripe payments, list charges, or use a secret Stripe key

#### Scenario: Clean up a UI scenario
- **WHEN** a UI fixture requires cleanup of its pending payment
- **THEN** it requests scenario-scoped application cleanup and the backend performs any necessary Stripe operation
- **AND** the fixture does not call Stripe SDK, REST, or CLI directly

### Requirement: UI tests use predefined Stripe test cards
UI E2E scenarios SHALL use Stripe's documented card numbers for their intended outcomes, with a valid future expiry and CVC. Success and decline scenarios SHALL use distinct cards and SHALL NOT rely on random issuer outcomes or raw card data in server requests.

#### Scenario: Standard card fixtures
- **WHEN** success and failure UI scenarios run
- **THEN** success uses `4242 4242 4242 4242`, generic decline uses `4000 0000 0000 0002`, and insufficient funds uses `4000 0000 0000 9995`
- **AND** card values are entered only into Stripe's hosted browser fields

### Requirement: Sandbox verification requires no webhook infrastructure
The Dev Container SHALL reproducibly include a pinned Stripe CLI, CA certificates, and browser dependencies. UI verification SHALL use the real sandbox and await its backend/frontend servers without starting an event listener, registering a webhook, or requiring a signing secret. Stripe CLI SHALL support developer sandbox setup and manual inspection outside UI test code. API tests SHALL compose fake Stripe separately.

#### Scenario: Run complete verification without webhooks
- **WHEN** full verification runs with valid sandbox API credentials and no webhook configuration or event listener
- **THEN** unit checks precede one test-database reset, migration, and baseline seed
- **AND** database, fake-Stripe API E2E, and real-sandbox UI E2E suites run serially in that order
- **AND** server readiness is established before browser tests and no webhook delivery is required for them to pass

#### Scenario: Recover real payment while webhook delivery is absent
- **WHEN** a real sandbox payment outcome is unresolved locally after a lost response and webhook delivery is disabled
- **THEN** the page resolves that same donation through the real backend and the test waits for a visible success or decline message
- **AND** the test does not send a new donation submission or query Stripe directly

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
Each scenario SHALL isolate donation IDs and restore the local baseline in awaited teardown, including after failure. Application-owned cleanup SHALL cancel safe unresolved sandbox payments; completed payments SHALL remain tagged by nonpersonal run metadata. UI fixtures SHALL call only application cleanup APIs. Teardown SHALL stop owned servers. Secrets and claim links SHALL remain absent from reports.

#### Scenario: UI scenario fails after creating a payment
- **WHEN** a browser test fails after creating a sandbox payment
- **THEN** teardown restores the local baseline and handles only that scenario's sandbox objects
- **AND** prior scenario records and sandbox objects cannot contaminate another scenario
- **AND** cleanup failures are reported rather than ignored

#### Scenario: API fake cannot be enabled through the public API
- **WHEN** an ordinary client uses the application outside the API test composition
- **THEN** the client cannot select fake payment success or invoke an unpublished test administration listener
