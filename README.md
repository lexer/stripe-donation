# Stripe donation

A single-page USD card donation application. The plan is in
`openspec/changes/add-single-page-donations/` and is delivered in domain,
storage, API, and UI layers.

## Domain

Donation and UsdAmount own validation and immutable payment state. Amounts are
integer USD cents from 50 through 10,000 ($0.50–$100.00 inclusive). Domain models
have no HTTP DTO, database, or Stripe SDK imports. They store no currency field,
customer profile, processing claim, phase, timestamp, or provider key.
Unit/property tests cover amount boundaries, immutable parameters, retirement,
payment identity, and final-state protection.

Use `.agents/skills/worktree-container/scripts/container up` for the isolated
Node/PostgreSQL development container. Run `./verify-backend` for backend checks
and `./verify` for all available suites in the container.

## Storage

PostgresDonationStore exposes create, update, and find. Create inserts first and
throws DonationAlreadyExists on a duplicate ID. The caller reads the committed
record separately. PostgreSQL enforces unique donation/payment IDs; domain
models validate values. Submitted data never changes. Conditional writes bind
one payment before confirmation and preserve terminal/retired identities.

Database tests use real migrated PostgreSQL, including two parallel identical
creates with one winner and one typed duplicate failure.
API/database tests restore data in awaited teardown; UI
scenarios clear all pre-existing donations before they start.
Manual preview uses persistent app_dev; verification only recreates app_test.

## Backend API and sandbox setup

The Dev Container includes pinned Stripe CLI and CA certificates for developer
setup and manual inspection. Copy `.env.example` to ignored root `.env`, supply
sandbox secret/publishable keys, and run `chmod 600 .env`. Temporary sandboxes can
expire; STRIPE_SANDBOX_EXPIRES_AT enables a clear expiry error. Use sandbox keys
for verification. STRIPE_LIVE_MODE defaults to false and is read only inside the
Stripe adapter. Setting it to true requires matching live keys. UI E2E explicitly
sets false. The adapter checks response mode before creating domain snapshots;
no mode flag enters the domain. No webhook setup or worker is required.

POST /api/donations accepts donationId, amountCents, and confirmationTokenId.
The browser supplies a UUID; the backend commits it before Stripe calls, binds
the payment ID before confirmation, and uses stable creation/confirmation keys.
A matching duplicate returns empty 204 without starting payment again. The
client keeps the ID and requests status. New final outcomes return 200; unresolved
outcomes return 202. Changed parameters return 409 and retired IDs return 410.
A global ApiExceptionFilter maps shared domain and HTTP exceptions to ApiErrorDto:
statusCode, error, and message.
No donation-configuration endpoint, origin check, or injected clock is needed.

POST /api/donations/:id/status reconciles the saved payment or resumes unfinished
work with original keys. It retires absent IDs before authoritative 404 responses.
Bound payment IDs and terminal states cannot be replaced. If Stripe prunes an old
creation key, an extra unconfirmed, uncharged payment may remain; only the bound
payment can be confirmed.

API E2E has five donation cases: successful creation, parallel matching requests
returning 200/204, and Stripe processed/failed/pending status. Each suite starts
the complete NestJS application with real PostgreSQL and one singleton fake
Stripe service as its only substitute. The fake exposes controls for Stripe
state and responses. DonationFixture inserts prerequisite donation rows
directly with SQL. Cases assert HTTP responses, with one request except the
simultaneous pair. Basic readiness/contributors checks remain covered.
Test helpers live only under test directories; production has no test listeners,
controllers, reset storage, or test configuration branches. Fixtures reject any
database other than app_test.
