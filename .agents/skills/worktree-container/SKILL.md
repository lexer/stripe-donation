---
name: worktree-container
description: Start, inspect, preview apps from, run commands in, or tear down the isolated Docker development container for the current Git worktree.
---

Run `.agents/skills/worktree-container/scripts/container` from the target worktree.
Use `up` to start the environment and wait for PostgreSQL, `status` to inspect it,
and `exec COMMAND...` to run commands in it. The checkout is mounted at
`/workspace`. Use `DATABASE_URL` for development and `TEST_DATABASE_URL` for tests.
Verification recreates `app_test` before database and E2E tests. For manual
testing, `preview` uses the persistent `app_dev` database. Run `reset-dev-db`
only when the user asks to discard current development data. It recreates
`app_dev`, applies migrations, and runs the configured seed script.

Use `preview` to start both apps in the selected worktree and print their host
URLs. The frontend and backend ports are assigned by Docker and bind only to
`127.0.0.1`; PostgreSQL stays inside the container. Use `preview-stop` to stop
the apps and leave the container running. Restart the preview after backend
source changes to rebuild it. Older containers are recreated on first use to
add the port mappings, with the database volume preserved.

Use `down` when the user asks to stop the environment. It preserves the PostgreSQL
volume. Use `purge` only when the user explicitly asks to delete the stored data.
Check for active work before teardown if multiple chats are using this checkout.
The helper verifies Docker resource ownership by worktree path. It cannot determine
whether another chat is actively using the same worktree.
