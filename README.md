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
