import { expect, test } from 'vitest';
import { PostgresContributorStore } from '../../src/contributors/postgres-contributor-store';

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) {
  throw new Error('TEST_DATABASE_URL is required');
}

test('reads the seeded contributors from PostgreSQL', async () => {
  const store = new PostgresContributorStore(databaseUrl);
  try {
    const contributors = await store.list();
    expect(contributors.map(({ displayName }) => displayName)).toEqual([
      'Iris Testwell',
      'Theo Fixture',
    ]);
  } finally {
    await store.onApplicationShutdown();
  }
});
