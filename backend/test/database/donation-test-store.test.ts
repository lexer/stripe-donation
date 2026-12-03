import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { Donation } from '../../src/donations/domain/donation';
import { PostgresDonationStore } from '../../src/donations/persistence/postgres-donation-store';
import { PostgresDonationTestStore } from '../../src/donations/persistence/postgres-donation-test-store';

test('test administration reads domain models and removes only the requested test donation', async () => {
  const url = process.env.TEST_DATABASE_URL ?? '';
  const store = new PostgresDonationStore(url);
  const administration = new PostgresDonationTestStore(url);
  const ids = [randomUUID(), randomUUID()];
  try {
    for (const id of ids) await store.create(Donation.retired(id));
    expect((await administration.find(ids[0]))?.status).toBe('retired_missing');
    await administration.remove(ids[0]);
    expect(await administration.find(ids[0])).toBeNull();
    expect(await administration.find(ids[1])).not.toBeNull();
  } finally {
    for (const id of ids) await administration.remove(id);
    await administration.close();
    await store.onApplicationShutdown();
  }
});

test('test administration rejects the development database', () => {
  expect(
    () => new PostgresDonationTestStore('postgres://localhost/app_dev'),
  ).toThrow('app_test');
});
