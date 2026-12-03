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
seed, database tests, API tests, UI tests, and the sandbox browser feasibility
proof. Run `./verify-backend` for backend checks without Stripe credentials.
All verification runs in the worktree's container.

The tooling proof uses a separate page and server on container ports 4175 and
4176. It is not the donation feature or evidence of full donation coverage.
Run it separately after installing frozen dependencies with:

```sh
.agents/skills/worktree-container/scripts/container exec pnpm --dir /workspace/web exec playwright test --config playwright.proof.config.ts
```

The proof enters Stripe's predefined successful test card into actual hosted
fields and waits for a visible result. Its application server performs the
real sandbox payment and owns cleanup. A blocked hosted interaction fails the
test; there is no fake-provider fallback. Successful sandbox payment records
remain tagged test history.

## Donation persistence

Donations use integer USD cents from 50 through 99,999,999, the provider limits
for this card flow. Submitted amount and ConfirmationToken reference never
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

`GET /api/donations/config` returns the publishable key and USD limits.
`POST /api/donations` accepts the shared DonationSubmissionDto: donationId,
amountCents, and confirmationTokenId. Domain objects validate incoming data and
throw DomainValidationException. An exception filter maps it to Nest's standard
422 response with statusCode, error, and message fields. Controllers only map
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
