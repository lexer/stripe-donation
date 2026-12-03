import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { ApiErrorDto } from '../../../shared/api-error';
import type { DonationResponseDto } from '../../../shared/donations';
import { Donation } from '../../src/donations/domain/donation';
import { DonationFixture } from '../support/donation-fixture';
import { requestBackend } from './request-backend';

let fixture: DonationFixture;
beforeEach(() => {
  fixture = new DonationFixture(process.env.TEST_DATABASE_URL ?? '');
});
afterEach(async () => {
  await fixture.close();
});

function request(id = fixture.submission.donationId) {
  return requestBackend(
    fixture.databaseUrl,
    `/api/donations/${id}/status`,
    'POST',
    undefined,
    fixture.dependencies(),
  );
}

async function checkpoint() {
  const donation = await fixture.reserve();
  const payment = await fixture.gateway.create(donation.id, 100);
  await fixture.store.update(donation.checkpoint(payment));
  fixture.gateway.calls.length = 0;
  return payment;
}

test('retires a genuinely missing ID before returning authoritative missing', async () => {
  const response = await request();
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({
    statusCode: 404,
    error: 'Not Found',
    message: 'Donation does not exist.',
  } satisfies ApiErrorDto);
  expect(
    (await fixture.store.find(fixture.submission.donationId))?.status,
  ).toBe('retired_missing');
  expect(response.headers.get('cache-control')).toBe('no-store');
});

test('a previously retired ID remains definitively missing', async () => {
  await fixture.store.create(Donation.retired(fixture.submission.donationId));
  const response = await request();
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({
    statusCode: 404,
    error: 'Not Found',
    message: 'Donation does not exist.',
  } satisfies ApiErrorDto);
  expect(fixture.gateway.calls).toEqual([]);
});

test('a reservation stays pending when provider creation is unavailable', async () => {
  fixture.gateway.unavailable = true;
  await fixture.reserve();
  const response = await request();
  expect(response.status).toBe(202);
  expect(await response.json()).toEqual({
    donationId: fixture.submission.donationId,
    status: 'pending',
  } satisfies DonationResponseDto);
  expect(fixture.gateway.calls).toEqual([
    `create:donation:${fixture.submission.donationId}:create`,
  ]);
});

test.each(['succeeded', 'declined'] as const)(
  'returns locally verified %s without provider calls',
  async (state) => {
    await fixture.complete(state);
    const response = await request();
    expect(response.status).toBe(200);
    expect(((await response.json()) as DonationResponseDto).status).toBe(state);
    expect(fixture.gateway.calls).toEqual([]);
  },
);

test('rejects malformed IDs without touching Stripe', async () => {
  const response = await request('invalid');
  expect(response.status).toBe(422);
  expect(await response.json()).toMatchObject({
    statusCode: 422,
    error: 'Unprocessable Entity',
  });
  expect(fixture.gateway.calls).toEqual([]);
});

test('resumes a crash after reservation but before creation', async () => {
  await fixture.reserve();
  const response = await request();
  expect(response.status).toBe(200);
  expect(((await response.json()) as DonationResponseDto).status).toBe(
    'succeeded',
  );
  expect(fixture.gateway.calls).toEqual([
    `create:donation:${fixture.submission.donationId}:create`,
    `confirm:donation:${fixture.submission.donationId}:confirm`,
  ]);
});

test('resumes uncertain creation with the original key and one provider payment', async () => {
  const donation = await fixture.reserve();
  await fixture.gateway.create(donation.id, 100);
  fixture.gateway.calls.length = 0;
  const response = await request();
  expect(response.status).toBe(200);
  expect(((await response.json()) as DonationResponseDto).status).toBe(
    'succeeded',
  );
  expect(fixture.gateway.payments.size).toBe(1);
  expect(fixture.gateway.creations.size).toBe(1);
});

test('retrieves a checkpointed payment before resuming confirmation', async () => {
  const payment = await checkpoint();
  const response = await request();
  expect(response.status).toBe(200);
  expect(((await response.json()) as DonationResponseDto).status).toBe(
    'succeeded',
  );
  expect(fixture.gateway.calls).toEqual([
    `retrieve:${payment.id}`,
    `confirm:donation:${fixture.submission.donationId}:confirm`,
  ]);
});

test.each(['succeeded', 'declined'] as const)(
  'recovers Stripe %s after a crash before outcome persistence without reconfirming',
  async (state) => {
    const payment = await checkpoint();
    fixture.gateway.payments.set(payment.id, { ...payment, state });
    const response = await request();
    expect(response.status).toBe(200);
    expect(((await response.json()) as DonationResponseDto).status).toBe(state);
    expect(fixture.gateway.calls).toEqual([`retrieve:${payment.id}`]);
  },
);

test.each(['processing', 'requires_action', 'unknown'] as const)(
  'reconciles %s as unresolved rather than missing or declined',
  async (state) => {
    const payment = await checkpoint();
    fixture.gateway.payments.set(payment.id, {
      ...payment,
      state,
      clientSecret: 'fake_action_secret',
    });
    const response = await request();
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({
      donationId: fixture.submission.donationId,
      status: state === 'unknown' ? 'pending' : state,
      ...(state === 'requires_action'
        ? { nextAction: { clientSecret: 'fake_action_secret' } }
        : {}),
    } satisfies DonationResponseDto);
    expect(fixture.gateway.calls).toEqual([`retrieve:${payment.id}`]);
  },
);

test('provider transport errors preserve the payment identity and pending state', async () => {
  const payment = await checkpoint();
  fixture.gateway.unavailable = true;
  const response = await request();
  expect(response.status).toBe(202);
  expect(((await response.json()) as DonationResponseDto).status).toBe(
    'pending',
  );
  expect(
    (await fixture.store.find(fixture.submission.donationId))?.paymentReference,
  ).toBe(payment.id);
});

test.each([
  { donationId: randomUUID() },
  { amountCents: 200 },
  { liveMode: true },
  { id: 'pi_other' },
])(
  'refuses mismatched provider data before confirmation: %j',
  async (change) => {
    const payment = await checkpoint();
    fixture.gateway.payments.set(payment.id, { ...payment, ...change });
    const response = await request();
    expect(response.status).toBe(202);
    expect(((await response.json()) as DonationResponseDto).status).toBe(
      'pending',
    );
    expect(fixture.gateway.calls).toEqual([`retrieve:${payment.id}`]);
  },
);

test('a stale provider result cannot overwrite a newer successful recovery', async () => {
  const payment = await checkpoint();
  fixture.gateway.payments.set(payment.id, { ...payment, state: 'processing' });
  fixture.gateway.beforeRetrieve = async () => {
    const current = await fixture.store.find(fixture.submission.donationId);
    if (!current) throw new Error('Missing fixture');
    await fixture.store.update(
      current.resolve({ ...payment, state: 'succeeded' }),
    );
  };
  const response = await request();
  expect(response.status).toBe(200);
  expect(((await response.json()) as DonationResponseDto).status).toBe(
    'succeeded',
  );
});

test('recovery after a pruned creation key confirms only the bound payment', async () => {
  const donation = await fixture.reserve();
  const orphan = await fixture.gateway.create(donation.id, 100);
  fixture.gateway.creations.clear();
  fixture.gateway.calls.length = 0;
  const response = await request();
  expect(response.status).toBe(200);
  expect(((await response.json()) as DonationResponseDto).status).toBe(
    'succeeded',
  );
  const bound = await fixture.store.find(donation.id);
  expect(bound?.paymentReference).not.toBe(orphan.id);
  expect(fixture.gateway.payments.get(orphan.id)?.state).toBe('unconfirmed');
  expect(
    [...fixture.gateway.payments.values()].filter(
      (payment) => payment.state === 'succeeded',
    ),
  ).toHaveLength(1);
  expect(fixture.gateway.confirmations.size).toBe(1);
});

test('no webhook route is registered', async () => {
  const response = await requestBackend(
    fixture.databaseUrl,
    '/api/donations/webhook',
    'POST',
    {},
    fixture.dependencies(),
  );
  expect(response.status).toBe(404);
  expect(fixture.gateway.calls).toEqual([]);
});
