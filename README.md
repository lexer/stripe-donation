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
