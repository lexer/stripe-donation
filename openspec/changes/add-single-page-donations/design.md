# Design

## Context

See [proposal.md](proposal.md) for motivation and scope. SolidJS currently renders Hello World at `/` and a contributors example at `/contributors`. NestJS exposes contributor/readiness endpoints using Postgres.js and dbmate. No donation feature exists.

`verify` runs lint, builds, database-independent unit tests, one migrated/seeded test-database reset, database tests, API E2E, and Playwright in one worktree container. API helpers start a backend per request. Playwright starts a backend on port 4174 and Vite preview on 4173. Preview needs an explicit backend proxy alongside the existing development proxy.

Ignored root `.env` credentials exist. Stripe CLI and CA certificates were installed in the running container but are not yet reproducible from the Dockerfile. Keep credentials, account identifiers, and claim data out of tracked artifacts.

## Goals / Non-Goals

**Goals:** Recover through only the donation ID in localStorage; enforce immutable amounts and at most one successful charge per donation ID; retain the fake-Stripe API / real-sandbox UI test split.

**Non-Goals:** Backend browser sessions, browser associations, session cookies, form generations, customer identity, or a server-enforced limit across unrelated donation IDs. Webhook handling, event storage, signing secrets, registration, and CLI listeners are deferred to a separate redundancy change. The proposal's other exclusions apply.

## Decisions

### 1. Keep only the current donation ID in localStorage

Use one same-origin localStorage key containing a cryptographically random UUID generated before submission. Do not persist amount, card data, payment tokens, client secrets, or browser identifiers in browser storage. The backend stores transaction data by donation ID without recording its browser.

On page load, refresh, opening another tab, or a storage notification, read the current ID and resolve its latest state before permitting a new donation:

| Result | Form behavior |
| --- | --- |
| No stored ID | Empty editable form. |
| Definitively missing | Clear the matching stored ID and show an empty form. |
| Definitively declined | Clear the matching stored ID and all fields, show the decline error, and allow a fresh donation. |
| Verified successful | Clear the matching stored ID and all fields automatically; await another explicit Donate action. |
| Submitting, processing, requires action, or otherwise unresolved | Retain the ID and loading state with submission disabled; allow required Stripe authentication. |
| Network error, unavailable backend, or unreadable response | Retain the ID and loading state and retry recovery; this is not a missing result. |

Resolve a stored ID immediately on page load or in a new tab. After an unresolved result, or after a submission fails without a definitive result, schedule status checks with delays of 1 second, 2 seconds, 4 seconds, then 5 seconds repeatedly. Measure each delay after the preceding request finishes or times out, so a tab never overlaps status requests for its current ID. Network failures advance the same capped schedule without clearing the ID. Cancel the old ID's scheduled checks on authoritative missing/decline/success or when the stored ID changes or is cleared; ignore stale in-flight results.

Serialize application submission/reset decisions using a same-origin browser lock. Inside that lock, reread localStorage before allocating an ID or submitting. Tabs finding an unresolved stored ID resume it. Storage events or BroadcastChannel are update hints, not another source of truth. Apply an asynchronous result only if its ID still matches the current stored ID under the same lock; an old result cannot clear a newer donation.

This coordinates normal tabs sharing site storage. The API deduplicates each donation ID; it cannot infer that unrelated IDs belong to one browser or person. Do not add a hidden backend session to strengthen this boundary.

### 2. Decline closes the donation; a fresh form uses a fresh ID

Keep an outcome message in page memory when resetting fields and clearing localStorage. Verified success displays a confirmation such as "Thank you. Your donation succeeded." in an accessible status region; verified decline displays a safe decline error in an accessible alert. Both accompany a fresh form and remain visible while the donor edits it, until a new explicit submission or page navigation. Clear the old message when that submission starts. Pending/transport errors remain loading rather than showing a terminal failure. Do not persist an outcome message or additional identity in localStorage.

Fix the amount at submission. USD is constant in the Stripe adapters and is not a domain property or database column. Network retries repeat that operation and cannot change its amount or token reference. A definitive decline closes the donation permanently in application state; no further confirmations are accepted for that ID. Following reset, a new explicit submission can use a different amount/card and generates a new UUID.

Keep historical successful, declined, and retired IDs so an old request returns its existing result or rejection instead of charging again. Each donation records its single confirmation operation directly, without a separate attempt resource.

### 3. Make a definitive missing response final

A status lookup can reach the backend before an earlier submission. Merely returning missing and clearing localStorage would allow the delayed old request to charge after the donor submits a fresh ID. Coordinate status resolution and submission atomically by donation ID.

For an unknown ID, the authoritative status operation inserts an ID-only `retired_missing` marker and returns not found. Later submissions for that UUID are rejected before Stripe is called. If submission already reserved the record, status sees an unresolved donation and never reports missing, even when its Stripe payment ID is not yet known. Commit a reservation before any remote payment operation.

The donation primary key and row lock serialize these operations: status retires only absent IDs, while submission creates immutable parameters only if the ID is neither existing nor retired. The marker records no browser association. Use POST for the status/reconciliation operation because it can retire an ID or reconcile provider state rather than treating those effects as a cacheable GET.

Creation is insert-first after input validation. Do not perform a preliminary existence lookup: the database primary key decides which submission reserves the ID. Use a plain `INSERT` and let the primary key reject a duplicate ID. The store throws a typed duplicate-ID exception; the service catches that exception and reads the existing record in a separate statement. With PostgreSQL's Read Committed isolation, that follow-up statement gets a fresh snapshot after the uniqueness conflict resolves. Do not overwrite existing records with an upsert, and do not treat an identical replay as a generic server error. Changed immutable data returns a conflict; a retired ID is rejected.

```sql
INSERT INTO donations (
    id, amount_cents, confirmation_token_reference, status
)
VALUES ($1, $2, 'usd', $3, 'submitting')
RETURNING id;
```

Commit the inserted pending record before any Stripe call. If persistence or commit cannot be confirmed, do not initiate payment from that request. A matching duplicate submission returns an empty 204 acknowledgement; recovery of unfinished work is handled through the guarded status/reconciliation path.

### 4. Use integer USD cents and server-controlled confirmation

Parse decimal strings into integer cents. Validate precision, safe integer representation, and the fixed inclusive USD range of $0.50–$100.00 in both apps. There is no donation-configuration endpoint. Vite embeds only the public publishable key from STRIPE_PUBLISHABLE_KEY; secret keys remain server-only.

Mount Stripe's real Payment Element through framework-independent Stripe.js in SolidJS. Restrict payment methods to cards, do not create a Customer or enable saved cards, and do not request optional name, email, or shipping fields. Required card fields go directly to Stripe.

On Donate, validate the fields, coordinate localStorage, save a new UUID, and obtain a ConfirmationToken through Stripe.js. Send the UUID, amount, and token reference to NestJS. Keep that request body only in memory for transport retries. The backend reserves the immutable donation, creates an unconfirmed PaymentIntent with `donation:<uuid>:create`, persists its payment ID, and confirms it with `donation:<uuid>:confirm`. Stripe.js handles required bank authentication. On reload, recover using the server's references and operation state, without creating another payment.

Separate creation from confirmation so the payment reference is durable before any charge. Stable keys and one bound PaymentIntent per donation protect retries. Server confirmation lets fake Stripe exercise the submission response in API tests. PaymentIntents fit this controlled lifecycle without introducing a broader checkout flow.

```mermaid
sequenceDiagram
    actor Donor
    participant Page as Proposed donation page
    participant Storage as Browser localStorage
    participant API as Proposed donation module
    participant DB as Existing Postgres, proposed donation records
    participant Stripe as Stripe hosted fields and API
    Donor->>Page: Enter amount and card, press Donate
    Page->>Storage: Save donation UUID under browser lock
    Page->>Stripe: Create ConfirmationToken from hosted fields
    Stripe-->>Page: Token reference
    Page->>API: Submit UUID, amount, token
    API->>DB: Insert immutable donation
    alt Matching ID already exists
        API-->>Page: 204 acknowledgement without a body
    else New donation
        API->>Stripe: Create unconfirmed payment with stable key
        Stripe-->>API: PaymentIntent ID
        API->>DB: Persist payment reference
        API->>Stripe: Confirm using donation confirmation key
        Stripe-->>API: Outcome or unresolved state
        API->>DB: Save verified outcome
        API-->>Page: Donation state
    end
    opt Bank authentication required
        Page->>Stripe: Handle next action
    end
    opt Submission unresolved, acknowledged, or page reopened
        Page->>API: Resolve current stored ID
        API->>Stripe: Retrieve outcome or resume pending work
        Stripe-->>API: Current payment state
        API->>DB: Persist verified outcome idempotently
        API-->>Page: Latest authoritative state
    end
    alt Missing, declined, or successful
        Page->>Storage: Clear only if current ID still matches
        Page->>Page: Empty form
    else Payment outcome unknown
        Page->>Page: Continue loading
    end
```

### 5. Persist only donation bookkeeping

Use additive dbmate migrations and feature-local domain/transport/persistence under `backend/src/donations/`. Postgres.js adapters return domain models. Domain classes own immutable-amount and terminal-ID rules; NestJS injects narrow store/Stripe interfaces. Use manually wired frontend models and generic presentation components.

```mermaid
erDiagram
    DONATION {
        uuid id PK
        bigint amount_cents
        string confirmation_token_reference
        string stripe_payment_id UK
        string status
        string safe_error_code
    }
```

The retired state has no amount, token, or provider reference; domain models validate submitted fields and all state invariants. The database enforces unique donation/payment IDs. Expose create, update, and find store methods; create throws a typed duplicate-ID exception on a uniqueness conflict. The service then reads the existing donation in a separate statement. Keep donation properties directly on the domain class and suffix shared transport objects with Dto. Persist only donation identity, amount, token/payment references, status, and safe error code; omit operation phases and timestamps. Conditional updates preserve terminal outcomes and the bound payment reference without processing claims or leases. There is no browser-session table, ownership field, active-browser index, or form generation.

Do not persist customer data, card values/fingerprints, full Stripe objects, or unrelated provider data. A donation UUID is an unguessable lookup capability; return minimal state and only necessary next-action secrets, without claiming customer authentication or exposing donor history. Do not routinely log capability IDs, payment tokens, or secrets.

### 6. Reconcile without creating replacement payments

Status polling is the recovery trigger after a backend restart. The committed row contains the immutable amount/token reference, payment reference, and status. Status requests resume unfinished creation or confirmation immediately with the original Stripe keys. Concurrent requests may reach Stripe with those same keys; Stripe deduplicates them, and an in-progress provider conflict remains unresolved for a later poll. Conditional writes preserve terminal outcomes and the bound payment reference so stale results cannot replace a completed donation. There is no processing claim, lease, or recovery-owner token. Do not hold a database transaction across remote calls.

If the crash happened before Stripe creation, resume creation for that stored donation. If a payment reference exists, retrieve it first and resume only the unfinished operation. If Stripe already succeeded or declined, persist and return that outcome without reconfirming. No background recovery worker is planned: without an open browser polling or a later status request, committed pending work can wait until the donor returns. Local payment state can remain pending while polling is stopped, even if Stripe has already completed payment. A later status request reconciles it directly through the Stripe API.

Commit the reservation before remote calls, atomically bind the payment ID before confirmation, and reuse stored parameters and keys. There is no timestamp or age-based creation guard. Stripe can prune old idempotency keys; if an unknown creation is replayed after pruning, an extra unconfirmed, uncharged payment can remain. A payment is confirmed only after its ID wins the conditional database binding, and a bound ID is never replaced. This preserves one charge even when an old handler returns late. Construct provider operation keys inside the Stripe adapter rather than on the donation model.

Submission responses and status recovery share one transition path. The Stripe adapter privately reads STRIPE_LIVE_MODE from the environment (false by default), validates matching API keys, and rejects provider responses from a different mode before mapping domain snapshots. Domain models check payment ID, donation metadata, and amount, without a provider environment flag. Bind a recovered payment reference only to a matching submitted record, never to a retired ID. Apply outcomes conditionally so duplicate or stale API responses cannot regress a verified terminal outcome or replace the bound payment ID. No incoming payment event is needed to initiate, complete, or recover the flow.

Declined IDs cannot be reconfirmed. Success never regresses, and an API response for one ID cannot alter a newer form. A timeout, request acceptance, `processing`, or outstanding authentication is not a terminal outcome. Initial `requires_payment_method` before confirmation is also unresolved; a decline must belong to the actual submitted confirmation, not be inferred from an unconfirmed payment. Keep loading while unknown and make required authentication usable. Local validation errors before any payment submission can be corrected without charging.

### 7. Define small shared HTTP contracts

Use framework-independent DTOs in `shared/`, typed input DTOs, domain validation exceptions, safe provider mapping, and no-store responses. No session bootstrap, cookies, generation fields, browser ownership lookup, or separate attempt resources are required.

| Endpoint | Contract |
| --- | --- |
| `POST /api/donations` | Submit UUID, integer amount, and ConfirmationToken reference; reserve once, acknowledge matching duplicates with empty 204, reject changed data or retired IDs. |
| `POST /api/donations/:id/status` | Resolve latest state; retire genuinely absent IDs before returning missing; reconcile existing payments or resume committed unfinished payment work. |

Matching duplicate submissions return 204 without a body; the browser keeps the ID locked and polls for the outcome or authentication action. Use 200 responses for known initial/status outcomes, including declines; 202 for unresolved records; 404 with the standard API error body and the exact application message for definitive missing status; 410 for submitting a retired ID; 409 for altered submission data; and 422 for invalid input. All unsuccessful HTTP responses share ApiErrorDto with statusCode, error, and message (a string or a validation-message array). A proxy 404, generic error, or network failure cannot be mistaken for the application's authoritative missing response.

### 8. Keep single-request fake API tests and real sandbox UI tests

API E2E uses real NestJS HTTP and migrated PostgreSQL with a handwritten Stripe fake. Keep five donation cases: successful creation, two simultaneous matching submissions on one backend returning 200 and empty 204 with one payment, and status reconciliation for Stripe success, decline, and pending. Use one request/response except the explicit concurrent pair. Keep basic readiness and contributors checks. Do not enumerate origin variations or every malformed payload. API tests assert only HTTP behavior. Their full backend instance uses one singleton fake Stripe service as its only substitute. A separate fixture inserts prerequisite donation rows directly with SQL before requests; it is not used to inspect post-request state. Server startup and dependency wiring live in HTTP fixtures. Detailed validation, transitions, and races belong to unit and database tests. Do not assert fake internals or add beforeCreate/beforeConfirm callbacks to test fixtures.

Keep exactly two donation UI scenarios against the real sandbox: a successful payment with `4242 4242 4242 4242` and a declined payment with `4000 0000 0000 0002`. Use a future expiry/CVC and wait for the visible outcome beside the reset empty form. Do not inspect response bodies or call Stripe SDK, REST, or CLI from tests or fixtures. Stripe.js and the real backend own provider communication. The UI fixture only clears all pre-existing donations before each scenario; it cannot seed states, track backend requests, or replace dependencies. Preserve the contributors example test. No separate prototype page, server, dependency, verification command, or PR is part of delivery.

Keep backend domain invariants covered by domain-model tests, real-SQL tests, and the critical API cases. Frontend workflow unit tests for recovery, tab coordination, stale responses, and polling timing are deferred; the two real-sandbox UI scenarios cover success and decline. UI tests do not independently audit charge counts. A failure to reset hosted fields after a completed donation preserves the final outcome and provides Reload form; reload never resubmits the cleared completed identity.

### 9. Reproduce the sandbox lifecycle inside one container

Pin Stripe CLI and install CA certificates for the target architecture in `.devcontainer/Dockerfile`. Use the CLI for developer sandbox provisioning and manual inspection outside UI test code; UI fixtures do not use it for payment assertions or cleanup. Load necessary `.env` values only into server/test processes; commit placeholders only and keep secret API keys out of Vite. Runtime and verification require no webhook signing secret. Support claimable sandbox keys. STRIPE_LIVE_MODE configures the adapter internally; UI E2E explicitly sets false and requires sandbox credentials. Do not provision a new sandbox per run.

Start the real-Stripe UI backend on port 4174 and the frontend preview server, then await server readiness before Playwright. Run without webhook registration, event delivery, `stripe listen`, or `STRIPE_WEBHOOK_SECRET`; the runtime must not require any of them. Keep API fake composition separate from normal real-Stripe startup. Test-only fixtures, fake services, setup SQL, and cleanup SQL live under test directories. Production backend code has no test listeners, controllers, DAOs, or environment branches.

Preserve unit checks, one test-database reset/migration/seed, and serial database/API/UI suites. Backend-only checks need no sandbox; full/frontend checks require a usable sandbox and fail visibly on missing prerequisites or blocked hosted interactions. Do not skip or substitute real UI tests. The UI backend uses the same real Stripe adapter as ordinary startup. A test-only SQL fixture clears pre-existing donations in app_test before each UI scenario.

Before each UI scenario, await the test-only SQL fixture deleting all pre-existing donation records from app_test. The fixture performs no after-scenario cleanup, request tracking, state seeding, payment cancellation, or provider lookup. The scenario then drives the browser against the real backend and sandbox and asserts visible outcomes. API/database tests retain their awaited teardown; UI isolation comes from the pre-scenario reset and fresh browser context. Stop owned servers and keep secrets out of reports.

## Risks / Trade-offs

- Missing lookup can race submission. An ID-only retired marker makes a definitive missing response final without storing a browser session.
- Requests with unrelated UUIDs are distinct donations. Normal same-origin tabs coordinate through localStorage and a browser lock; backend idempotency is per donation ID.
- Clearing site storage loses recovery by ID. Existing transaction records still deduplicate that ID; do not fingerprint or infer customer identity.
- Stripe can block hosted UI automation. Prove one real browser payment and its application-reported outcome using the real backend with webhook delivery disabled first; a block is a visible failure, not skipped coverage.
- Unclaimed sandboxes expire after seven days. Validate usability before UI tests and provide a clear refresh/claim prerequisite without recording account-specific data.
- Provider and database operations are not one atomic transaction. Durable records, stable keys, guarded status recovery, and direct Stripe API reconciliation bridge the boundary. Permanently unresolved payments continue loading rather than silently creating a replacement.

## Migration Plan

1. Prove and commit reproducible container/Stripe browser tooling above this proposal PR.
2. Add DTOs, domain rules, the donation table, and per-ID retirement; preserve contributors behavior.
3. Add real/fake composition and submission/status contracts with single-request API tests.
4. Add the donation page, localStorage recovery, and real sandbox UI coverage. Verify before updating implementation PRs.
5. Merge the native GitHub stack in order once successors are linked, then archive the completed change as its final layer.

Production hosting requires a separate deployment action. Webhook redundancy is reserved for a separate follow-up change and is not a prerequisite for this release. On rollback of a payment-capable release, disable new submissions and retain donation records/reconciliation until payments resolve. Never discard payment identities or retired markers to roll back UI code.

## References

- [Server-side finalization](https://docs.stripe.com/payments/finalize-payments-on-the-server) and [ConfirmationTokens](https://docs.stripe.com/js/confirmation_tokens/create_confirmation_token).
- [PaymentIntent lifecycle](https://docs.stripe.com/api/payment_intents), [idempotency](https://docs.stripe.com/api/idempotent_requests), and [USD constraints](https://docs.stripe.com/currencies#minimum-and-maximum-charge-amounts).
- [Stripe CLI](https://docs.stripe.com/cli), [test cards](https://docs.stripe.com/testing), [UI automation limitations](https://docs.stripe.com/automated-testing), and [temporary sandboxes](https://docs.stripe.com/cli/sandbox).

## Progressive delivery

The proposal contains the complete plan. Domain introduces pure models, behavior interfaces, validation, and unit/property tests. Storage adds adapters, migration, and database tests without changing those models. API adds the orchestration service, all public/private endpoints, Stripe integration, sandbox environment/CLI setup, and critical API tests without changing domain models or storage adapters. UI adds all browser coordination, Stripe.js fields and the two real-sandbox UI flows without changing backend or shared API code. Only task completion and layer documentation advance between PRs.
