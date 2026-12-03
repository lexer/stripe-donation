import { expect, test } from 'vitest';
import { PostgresReadiness } from '../../src/readiness/postgres-readiness';

test('runs the readiness probe against the worktree test database', async () => {
  const databaseUrl = process.env.TEST_DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('TEST_DATABASE_URL is required');
  }
  await expect(
    new PostgresReadiness(databaseUrl).check(),
  ).resolves.toBeUndefined();
});
