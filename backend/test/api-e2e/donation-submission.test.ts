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

function request(
  body: unknown = fixture.submission,
  headers: Record<string, string> = {},
) {
  return requestBackend(
    fixture.databaseUrl,
    '/api/donations',
    'POST',
    body,
    fixture.dependencies(),
    headers,
  );
}

test.each(['succeeded', 'declined', 'processing', 'requires_action'] as const)(
  'returns %s within the submission response',
  async (outcome) => {
    fixture.gateway.outcome = outcome;
    fixture.gateway.beforeCreate = async () => {
      const committed = await fixture.store.find(fixture.submission.donationId);
      expect(committed?.status).toBe('pending');
      expect(committed?.paymentReference).toBeNull();
    };
    fixture.gateway.beforeConfirm = async (paymentId) => {
      expect(
        (await fixture.store.find(fixture.submission.donationId))
          ?.paymentReference,
      ).toBe(paymentId);
    };
    const response = await request();
    expect(response.status).toBe(
      outcome === 'succeeded' || outcome === 'declined' ? 200 : 202,
    );
    const body: DonationResponseDto = await response.json();
    expect(body).toEqual({
      donationId: fixture.submission.donationId,
      status: outcome,
      ...(outcome === 'declined' ? { errorCode: 'card_declined' } : {}),
      ...(outcome === 'requires_action'
        ? { nextAction: { clientSecret: 'fake_action_secret' } }
        : {}),
    });
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(fixture.gateway.calls).toEqual([
      `create:donation:${body.donationId}:create`,
      `confirm:donation:${body.donationId}:confirm`,
    ]);
  },
);

test('provider unavailability is unresolved rather than declined', async () => {
  fixture.gateway.unavailable = true;
  const response = await request();
  expect(response.status).toBe(202);
  expect(await response.json()).toEqual({
    donationId: fixture.submission.donationId,
    status: 'pending',
  } satisfies DonationResponseDto);
});

test('an active same-ID operation returns pending without calling Stripe', async () => {
  await fixture.reserve();
  const response = await request();
  expect(response.status).toBe(202);
  expect(((await response.json()) as DonationResponseDto).status).toBe(
    'pending',
  );
  expect(fixture.gateway.calls).toEqual([]);
});

test.each(['succeeded', 'declined'] as const)(
  'replays terminal %s without another confirmation',
  async (state) => {
    await fixture.complete(state);
    const response = await request();
    expect(response.status).toBe(200);
    expect(((await response.json()) as DonationResponseDto).status).toBe(state);
    expect(fixture.gateway.calls).toEqual([]);
  },
);

test.each([{ amountCents: 200 }, { confirmationTokenId: 'ctoken_changed' }])(
  'rejects altered immutable parameters: %j',
  async (change) => {
    await fixture.reserve();
    const response = await request({ ...fixture.submission, ...change });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      statusCode: 409,
      error: 'Conflict',
      message: 'Donation parameters cannot change.',
    } satisfies ApiErrorDto);
    expect(fixture.gateway.calls).toEqual([]);
  },
);

test('a retired ID rejects delayed submission without calling Stripe', async () => {
  await fixture.store.create(Donation.retired(fixture.submission.donationId));
  const response = await request();
  expect(response.status).toBe(410);
  expect(await response.json()).toEqual({
    statusCode: 410,
    error: 'Gone',
    message: 'This donation ID is retired.',
  } satisfies ApiErrorDto);
  expect(fixture.gateway.calls).toEqual([]);
});

test.each([
  { amountCents: 49 },
  { amountCents: 100.1 },
  { amountCents: 10_001 },
  { donationId: 'invalid' },
  { confirmationTokenId: 'pm_test' },
  { currency: 'eur' },
  { fakePayments: true },
])('rejects invalid submission: %j', async (change) => {
  const response = await request({ ...fixture.submission, ...change });
  expect(response.status).toBe(422);
  const body: ApiErrorDto = await response.json();
  expect(body).toMatchObject({
    statusCode: 422,
    error: 'Unprocessable Entity',
  });
  expect(Array.isArray(body.message)).toBe(true);
  expect(body.message).toHaveLength(1);
  expect(typeof body.message[0]).toBe('string');
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(fixture.gateway.calls).toEqual([]);
});

test('does not impose an origin check on the anonymous donation contract', async () => {
  const response = await request(fixture.submission, {
    'Sec-Fetch-Site': 'cross-site',
    Origin: 'https://unrelated.example',
  });
  expect(response.status).toBe(200);
  expect(((await response.json()) as DonationResponseDto).status).toBe(
    'succeeded',
  );
});

test('an authentication replay retrieves its action secret without creating or confirming again', async () => {
  const donation = await fixture.reserve();
  const payment = await fixture.gateway.create(donation.id, 100);
  fixture.gateway.outcome = 'requires_action';
  const required = await fixture.gateway.confirm(
    donation.id,
    payment.id,
    fixture.submission.confirmationTokenId,
  );
  await fixture.store.update(donation.resolve(required));
  fixture.gateway.calls.length = 0;
  const response = await request();
  expect(response.status).toBe(202);
  expect(await response.json()).toEqual({
    donationId: donation.id,
    status: 'requires_action',
    nextAction: { clientSecret: 'fake_action_secret' },
  } satisfies DonationResponseDto);
  expect(fixture.gateway.calls).toEqual([`retrieve:${payment.id}`]);
  expect(fixture.gateway.confirmations.size).toBe(1);
});

test('an uncommitted reservation never invokes the payment gateway', async () => {
  const unavailable = new URL(fixture.databaseUrl);
  unavailable.pathname = '/donation_database_that_does_not_exist';
  const response = await requestBackend(
    unavailable.toString(),
    '/api/donations',
    'POST',
    fixture.submission,
    fixture.dependencies(),
  );
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({
    statusCode: 503,
    error: 'Service Unavailable',
    message: 'Donation state is temporarily unavailable.',
  } satisfies ApiErrorDto);
  expect(fixture.gateway.calls).toEqual([]);
});

test.each([null, [], 'invalid', 100])(
  'invalid body %j returns the standardized domain validation response',
  async (body) => {
    const response = await request(body);
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      statusCode: 422,
      error: 'Unprocessable Entity',
    });
    expect(fixture.gateway.calls).toEqual([]);
  },
);

test.each([50, 10_000])(
  'accepts the inclusive amount boundary: %i cents',
  async (amountCents) => {
    const response = await request({ ...fixture.submission, amountCents });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      donationId: fixture.submission.donationId,
      status: 'succeeded',
    } satisfies DonationResponseDto);
  },
);

test('the donation configuration endpoint is absent', async () => {
  const response = await requestBackend(
    fixture.databaseUrl,
    '/api/donations/config',
    'GET',
    undefined,
    fixture.dependencies(),
  );
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({
    statusCode: 404,
    error: 'Not Found',
    message: 'Cannot GET /api/donations/config',
  } satisfies ApiErrorDto);
});
