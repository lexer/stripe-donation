import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, afterEach, expect, test } from 'vitest';
import { Donation } from '../../src/donations/domain/donation';
import { DonationAlreadyExists } from '../../src/donations/domain/donation-store';
import type { PaymentSnapshot } from '../../src/donations/domain/payment-gateway';
import { PostgresDonationStore } from '../../src/donations/persistence/postgres-donation-store';

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl || new URL(databaseUrl).pathname !== '/app_test')
  throw new Error('Isolated app_test database required');
const sql = postgres(databaseUrl);
const store = new PostgresDonationStore(databaseUrl);
const ids: string[] = [];

function donation(amountCents = 100): Donation {
  const donationId = randomUUID();
  ids.push(donationId);
  return Donation.submitted({
    donationId,
    amountCents,
    confirmationTokenId: 'ctoken_test',
  });
}

function payment(
  value: Donation,
  state: PaymentSnapshot['state'] = 'unconfirmed',
): PaymentSnapshot {
  return {
    id: `pi_${randomUUID()}`,
    donationId: value.id,
    amountCents: value.amount?.cents ?? 0,
    liveMode: false,
    state,
  };
}

afterEach(async () => {
  if (ids.length)
    await sql`DELETE FROM donations WHERE id IN ${sql(ids.splice(0))}`;
});
afterAll(async () => {
  await store.onApplicationShutdown();
  await sql.end();
});

test('create commits a domain model and throws a typed duplicate-ID exception without changing parameters', async () => {
  const original = donation();
  await store.create(original);
  const altered = Donation.submitted({
    donationId: original.id,
    amountCents: 200,
    confirmationTokenId: 'ctoken_other',
  });
  await expect(store.create(altered)).rejects.toBeInstanceOf(
    DonationAlreadyExists,
  );
  const found = await store.find(original.id);
  expect(found).toBeInstanceOf(Donation);
  expect(found?.amount?.cents).toBe(100);
  expect(found?.tokenReference).toBe('ctoken_test');
});

test('two parallel creates of the same donation have one winner and one duplicate-ID failure', async () => {
  const value = donation();
  const results = await Promise.allSettled([
    store.create(value),
    store.create(value),
  ]);
  expect(
    results.filter((result) => result.status === 'fulfilled'),
  ).toHaveLength(1);
  for (const result of results)
    if (result.status === 'rejected')
      expect(result.reason).toBeInstanceOf(DonationAlreadyExists);
  expect(results.filter((result) => result.status === 'rejected')).toHaveLength(
    1,
  );
  expect(await store.find(value.id)).toEqual(value);
});

test('an ID-only retired marker permanently prevents a delayed submission', async () => {
  const value = donation();
  expect(await store.find(value.id)).toBeNull();
  await store.create(Donation.retired(value.id));
  await expect(store.create(value)).rejects.toBeInstanceOf(
    DonationAlreadyExists,
  );
  const retired = await store.find(value.id);
  expect(retired?.status).toBe('retired_missing');
  expect(retired?.amount).toBeNull();
  expect(retired?.tokenReference).toBeNull();
});

test('missing retirement racing submission yields one durable identity', async () => {
  for (let index = 0; index < 12; index += 1) {
    const value = donation();
    const results = await Promise.allSettled([
      store.create(value),
      store.create(Donation.retired(value.id)),
    ]);
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    const found = await store.find(value.id);
    expect(['pending', 'retired_missing']).toContain(found?.status);
    await expect(store.create(value)).rejects.toBeInstanceOf(
      DonationAlreadyExists,
    );
  }
});

test.each(['succeeded', 'declined'] as const)(
  'update persists %s and stale writes cannot regress it',
  async (state) => {
    const value = donation();
    await store.create(value);
    const snapshot = payment(value, state);
    const checkpoint = await store.update(value.checkpoint(snapshot));
    expect(checkpoint.paymentReference).toBe(snapshot.id);
    expect((await store.update(checkpoint.resolve(snapshot))).status).toBe(
      state,
    );
    expect((await store.update(checkpoint)).status).toBe(state);
    expect((await store.find(value.id))?.status).toBe(state);
  },
);

test('the model rejects changed parameters and payment bindings before an update', async () => {
  const value = donation();
  await store.create(value);
  const altered = Donation.submitted({
    donationId: value.id,
    amountCents: 200,
    confirmationTokenId: 'ctoken_other',
  });
  await expect(store.update(altered)).rejects.toThrow(
    'parameters cannot change',
  );
  const first = await store.update(value.checkpoint(payment(value)));
  await expect(store.update(value.checkpoint(payment(value)))).rejects.toThrow(
    'Payment reference cannot change',
  );
  expect((await store.find(value.id))?.paymentReference).toBe(
    first.paymentReference,
  );
});

test('payment IDs are unique across donations', async () => {
  const first = donation();
  const second = donation();
  await store.create(first);
  await store.create(second);
  const snapshot = payment(first);
  await store.update(first.checkpoint(snapshot));
  await expect(
    store.update(second.checkpoint({ ...snapshot, donationId: second.id })),
  ).rejects.toMatchObject({ code: '23505' });
});

test('unresolved updates preserve the payment reference for later reconciliation', async () => {
  const value = donation();
  await store.create(value);
  const snapshot = payment(value, 'processing');
  expect((await store.update(value.resolve(snapshot))).status).toBe(
    'processing',
  );
  expect((await store.find(value.id))?.paymentReference).toBe(snapshot.id);
});

test('update rejects an unknown donation rather than silently losing it', async () => {
  await expect(store.update(donation())).rejects.toThrow('does not exist');
});
