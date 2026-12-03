# Proposal

## Why

The repository currently serves a bootstrap page and cannot accept donations. Add a single-page card donation flow that keeps no customer profile, resolves uncertain payment outcomes safely, and prevents duplicate charges when requests are repeated or pages are reopened.

## What Changes

- Replace the root bootstrap page with a USD amount field, Stripe-hosted card fields, and one Donate button. Fix the amount after submission and keep the form loading until Stripe reports success or a decline.
- Store only the current submitted donation UUID in localStorage. On page load or in a new tab, fetch its latest state: reset to an empty form if it is missing, declined, or successful; keep showing loading while its payment outcome is unknown.
- Generate the donation UUID in the browser before submission and reuse it for transport retries. Coordinate ordinary tabs through shared localStorage and a browser lock, without backend browser sessions, cookies, form generations, or a session lookup endpoint.
- A definitive decline ends that donation. After reset, the next explicit submission creates a new donation ID and can use a new amount or card. A discarded ID must never be charged by a delayed request. Success and decline remain distinguishable through accessible status messages beside the fresh form until the next submission.
- Keep minimal per-donation bookkeeping, including retired IDs needed for safe missing-result handling, without customer profiles, browser associations, names, email addresses, or card details in application storage.
- Resolve outcomes through the initial Stripe API response and status polling. Status requests can resume committed pending work after a crash using stable provider keys and conditional terminal-state writes. No processing claims, leases, operation phases, timestamps, or age guards are stored. This version requires no webhook endpoint, signing secret, registration, listener, or event storage.
- Add donation API contracts and a real Stripe adapter. Keep API E2E tests to one request/response per test using a handwritten fake Stripe adapter and the real test database.
- Make the Dev Container reproducibly include Stripe CLI and its TLS dependencies for developer sandbox setup and manual inspection. UI E2E tests drive real hosted fields and the real sandbox using predefined successful/declined cards, with webhook delivery disabled. Tests wait for visible success/decline messages beside the reset form; they do not inspect response bodies or call Stripe SDK, REST, or CLI payment APIs directly.

This change does not add recurring donations, wallets or non-card payment methods, customer accounts, saved cards, receipts, refunds, donor history, cancellation controls, or cross-browser donor identification.

Webhook delivery can be introduced as redundancy in a separate follow-up change. The first version completes and recovers payments through submission responses and polling; pending local state can wait until the donor returns if polling stops.

## Capabilities

### New Capabilities

- `card-donations`: Single-page USD card donations, recovery by the ID in localStorage, immutable submitted amounts, idempotent submissions, and authoritative payment outcomes.
- `donation-verification`: Single-request API E2E coverage with fake Stripe and real sandbox UI E2E coverage in the isolated Dev Container.

### Modified Capabilities

None. The project has no existing OpenSpec capabilities.

## Impact

- `web/`: Root donation page, a donation state model, localStorage ID recovery and tab coordination, shared presentation components, Stripe.js integration, and real sandbox Playwright scenarios. Replace the root Hello World expectations; preserve the unrelated contributors example.
- `backend/`: Donation domain and persistence adapters, versioned SQL migrations, a NestJS donation module, Stripe SDK submission/status recovery, and explicit real/fake dependency composition for tests.
- `shared/`: Framework-independent donation request, response, and error DTOs used by both apps.
- `.devcontainer/`, `verify`, test runners, and the worktree-container helpers: Pinned Stripe CLI, CA certificates, ignored local environment loading, test-server readiness/teardown, and isolation between manual preview, API tests, and UI tests. No webhook listener or signing secret is required.
- `AGENTS.md`: During implementation, replace the inherited template-only scope statement with this project's purpose; retain the remaining engineering requirements. User instructions authorize this application-specific project.
- External dependency: Stripe sandbox availability and credentials for real UI tests. Existing `.env` credentials and claim metadata remain ignored and must never appear in commits, artifacts, or test reports. Temporary sandbox expiration must produce a clear prerequisite failure rather than skipped tests.
- Delivery: This proposal PR targets `main`. Subsequent implementation PRs will form a native GitHub stack above it, followed by an archive PR. This proposal contains planning artifacts only.
