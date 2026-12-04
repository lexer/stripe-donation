# Tasks

## Delivery structure

Use one atomic PR per layer in a native GitHub stack: proposal, domain, storage, API, UI. Introduce each layer once with its tests. Later PRs add the next layer without editing earlier domain models or storage adapters. Task 5 is final integration without an extra PR. There is no prototype step or separate recovery PR; API recovery belongs to API, browser recovery belongs to UI.

## 1. Domain models and unit tests

- [x] 1.1 Introduce Donation, UsdAmount, domain validation, and narrow storage/payment interfaces without HTTP DTO, database, or Stripe SDK imports. Keep fixed $0.50–$100.00 limits and no currency property, claims, timestamps, phases, or provider-key helpers. Cover immutable parameters, final states, retirement, amount boundaries, and provider identity with unit/property tests. Update the inherited template-purpose statement and verify the domain layer independently.

## 2. Storage and database tests

- [x] 2.1 Add the donation migration, PostgresDonationStore create/update/find without changing domain models. Enforce donation/payment uniqueness, throw on duplicate creation, preserve immutable data, bind one payment atomically, and retain final/retired records. Test every DAO operation with real PostgreSQL, including two parallel same-ID creates with one success and one typed duplicate failure. Restore test data in awaited teardown and run verification.

## 3. Complete backend APIs and critical API tests

- [ ] 3.1 Add the orchestration service, typed shared DTOs, standard ApiErrorDto, all NestJS submission/status endpoints. Commit donations before Stripe calls, bind payments before confirmation, and use stable operation keys. Matching duplicate submissions return empty 204; initial/status responses return 200 for final outcomes or 202 while unresolved. Status polling resumes committed work after crashes without workers, claims, timestamps, or webhooks. Add the real Stripe adapter, ignored sandbox environment setup, pinned Stripe CLI/certificates in the container, and a complete API backend whose only substitute is a singleton fake Stripe service. Keep all test helpers out of production source; seed prerequisite rows directly with a separate SQL fixture. Keep five donation API E2E cases: successful creation, parallel identical submissions returning 200/204 and Stripe processed/failed/pending status. Keep basic readiness/contributors checks; no origin or malformed-input matrices. Preserve deeper invariants in domain/database tests. Verify without Stripe credentials.

## 4. Complete UI and real Stripe tests

- [ ] 4.1 Introduce the full SolidJS donation UI, generic design system, Stripe.js fields, fixed USD validation, and manual dependency wiring without changing backend or shared API code. Store only the current UUID in localStorage. Coordinate tabs with browser locks and storage notifications. Resolve stored IDs immediately, then poll after 1, 2, 4, and repeated 5 second delays measured after request completion; prevent overlapping checks and ignore stale results. Freeze submitted inputs until a final outcome. Treat 204 as acknowledgement and continue polling with the same ID. Clear missing/final IDs and fields, retain success/decline messages, and offer Reload form after hosted-field reset failure without resubmitting completed donations. Defer frontend workflow unit tests for now. Keep exactly two real-sandbox donation UI scenarios: success and declined card. Assert visible outcome and fresh fields without response-body inspection or direct Stripe calls in tests/fixtures. Preserve contributors. UI fixtures only reset all pre-existing app_test donations before each scenario; use the real backend and Stripe sandbox as a black box throughout the flow, with no request tracking, state seeding, dependency faking, or after-scenario cleanup. Run full verification without webhooks.

## 5. Final integration and review readiness

- [ ] 5.1 Verify every layer independently and the complete stack with ./verify in the worktree container. Run backend checks without Stripe credentials and strict OpenSpec validation. Confirm the five critical donation API cases and two real-sandbox UI cases pass. Audit unchanged domain/storage implementations across later layers, no backend/shared changes in UI, one commit per PR, no prototype artifacts or PR, secret ignore rules, and native stack order. Correct issues in their owning layer; do not skip blocked real UI tests.

## Workflow follow-up

- Keep the proposal and four layer PRs in one native stack, with each PR based on the previous head. Do not merge during review.
- After implementation/review, use the OpenSpec archive workflow as a separate follow-up. Webhook redundancy remains a later change.
