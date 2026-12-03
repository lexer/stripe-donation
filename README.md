# Stripe donation

A single-page USD card donation project. The OpenSpec change in
`openspec/changes/add-single-page-donations/` defines the payment flow and its
implementation tasks.

## Development environment

Use `.agents/skills/worktree-container/scripts/container up` to build and start
the isolated Dev Container. It contains Node.js, pnpm, PostgreSQL, a pinned
Stripe CLI, and CA certificates. Commands run inside that container with
`.agents/skills/worktree-container/scripts/container exec COMMAND...`.

Copy `.env.example` to the ignored root `.env` and supply sandbox secret and
publishable API keys. Keep the file private with `chmod 600 .env`. Claimable
sandbox keys are supported. Temporary sandboxes expire unless claimed; the
optional `STRIPE_SANDBOX_EXPIRES_AT` value makes an expired sandbox fail early.
Never use live keys for verification. No webhook secret, event listener, or
webhook registration is needed.

The CLI is available for developer setup and manual inspection. UI tests do not
call its payment commands or directly inspect Stripe's API. The application
owns provider communication and cleanup.

## Verification

Run `./verify` for lint, both builds, unit tests, one test-database reset and
seed, database tests, API tests, and real Stripe sandbox UI tests. Run `./verify-backend` for backend checks without Stripe credentials.
All verification runs in the worktree's container.

The donation page itself proves the sandbox integration. The temporary tooling
proof has been retired.

## Donation persistence

Donations use integer USD cents from 50 through 10,000 ($0.50–$100.00 inclusive). Submitted amount and ConfirmationToken reference never
change. PostgreSQL reserves a UUID with a plain insert; conflicting
requests catch a typed uniqueness exception and read the committed record in a
separate statement. Payment IDs are
unique. A status lookup for an absent UUID retires it permanently, preventing
a delayed submission from charging after the browser resets.

Payment references are saved before confirmation. Successful and declined
records are terminal and retained, as are ID-only missing markers. Stable
Stripe keys deduplicate concurrent calls. Atomic binding before confirmation
ensures only the persisted payment can be charged, including after a provider
key expires. Extra unconfirmed, uncharged payments can remain as orphans. No processing lease, operation phase, timestamp, or clock is needed.
There are no browser-session or webhook-event tables.

The donation model owns properties and validates amounts and state invariants.
The schema contains primary-key/payment-ID uniqueness constraints and basic
column types. Store operations are create, update, and find. Create throws a
typed duplicate-ID exception; the caller then reads the existing record in a
separate statement without overwriting immutable parameters.

## Donation API

The form uses fixed USD limits. Vite includes only STRIPE_PUBLISHABLE_KEY from
the root environment in the client bundle; there is no configuration API.
`POST /api/donations` accepts the shared DonationSubmissionDto: donationId,
amountCents, and confirmationTokenId. Domain objects validate incoming data and
throw DomainValidationException. An exception filter maps it to Nest's standard
422 response. All unsuccessful HTTP responses share ApiErrorDto: statusCode,
error, and message (a string or an array of validation messages). Controllers only map
transport data. No origin check or injected clock is needed.

A synchronous success or decline returns 200; unresolved work returns 202.
Altered immutable data returns 409 and a retired ID returns 410. Responses are
no-store and set no session cookies. Authentication replays retrieve the existing
payment's action secret without creating or confirming another payment.

Ordinary startup uses the real Stripe adapter. API E2E constructs the application
with a handwritten gateway fake and real PostgreSQL. Each case sends one HTTP
request, with prerequisites prepared separately. Public fields cannot select
fake payments.

`POST /api/donations/:id/status` returns the latest state, retires an absent ID
before a typed 404/missing response, or immediately resumes stored pending
work. Existing payment IDs are retrieved before confirmation. Concurrent
recovery calls reuse the same Stripe keys; provider in-progress conflicts
stay pending for another poll. Conditional writes preserve terminal outcomes
and bound payment IDs, without recovery claims, leases, or an injected clock.

No worker or webhook is needed. Recovery has no phase, timestamps, age guard,
or injected clock. A payment ID is bound atomically before confirmation.
If Stripe prunes a creation key, a retried unknown creation can leave an
unconfirmed, uncharged orphan; only the bound payment can be confirmed.
Keep historical terminal and retired identities during rollbacks.

## Donation page and sandbox UI tests

Use `.agents/skills/worktree-container/scripts/container preview` to start the
application against app_dev. The root page accepts USD and card details through
Stripe-hosted fields. Submitted inputs remain frozen while unresolved. Success
and decline both restore an empty form with an accessible outcome message;
only a deliberate new submission starts another donation.

Application UI tests use the real backend and sandbox with no webhook secret or
listener. There are two donation scenarios: card 4242 4242 4242 4242 succeeds;
4000 0000 0000 0002 declines. Recovery, validation, and authentication rules
have model and single-request API coverage.
Use expiry 12/34 and CVC 123. Tests enter hosted fields and assert visible
messages and empty reset fields, without inspecting response bodies or calling
Stripe APIs. API E2E continues to use its separate handwritten fake gateway.

Playwright manages backend/preview startup and awaits readiness. Scenario-owned
cleanup uses an unpublished loopback listener on container port 4177, enabled
only by NODE_ENV=test, DONATION_E2E_ADMIN_PORT, and app_test. Ordinary startup
has no cleanup endpoint. The backend verifies run ownership before cancelling
safe unresolved payments; completed sandbox history remains tagged.

If replacement hosted fields cannot load after completion, the outcome remains
visible and Reload form starts a fresh form without resubmitting the donation.

## Refresh and tab recovery

The only application-owned localStorage value is stripe-donation.current-id.
On refresh or in another tab, the page resolves that UUID immediately. Pending
or unavailable results retain the ID and loading state; verified success,
decline, or typed missing clears only the matching ID and restores an empty
form. Missing IDs are retired so a delayed submission cannot charge later.

Status checks wait 1, 2, 4, then 5 seconds repeatedly after each request finishes
or times out. They never overlap for the same current ID and continue during
bank authentication. Terminal results, ID changes, and page teardown cancel
old scheduled checks; stale responses cannot reset a newer donation.

Same-origin Web Locks serialize submission/reset decisions. Every submission
rereads localStorage inside the lock; competing clicks resume recovery and
cannot queue a second charge. Storage events are hints to reread the current
ID. No browser session, ownership cookie, attempt record, amount, card data,
token, or client secret is persisted in browser storage.

Model, database, and single-request API tests cover recovery and coordination;
the two real-sandbox UI cases cover success and decline.
