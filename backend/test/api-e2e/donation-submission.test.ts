import { afterEach, beforeEach, expect, test } from 'vitest';
import type { DonationResponseDto } from '../../../shared/donations';
import { backend } from '../support/backend-fixture';
import { DonationFixture } from '../support/donation-fixture';

let donations: DonationFixture;
beforeEach(() => {
  donations = new DonationFixture(backend.databaseUrl);
});
afterEach(() => donations.close());

test('creates a donation successfully', async () => {
  const response = await backend.request(
    '/api/donations',
    'POST',
    donations.submission,
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    donationId: donations.submission.donationId,
    status: 'succeeded',
  } satisfies DonationResponseDto);
});

test('two simultaneous identical donations return 200 and empty 204', async () => {
  const responses = await Promise.all([
    backend.request('/api/donations', 'POST', donations.submission),
    backend.request('/api/donations', 'POST', donations.submission),
  ]);
  expect(responses.map((response) => response.status).sort()).toEqual([
    200, 204,
  ]);
  expect(
    await responses.find((response) => response.status === 200)?.json(),
  ).toEqual({
    donationId: donations.submission.donationId,
    status: 'succeeded',
  } satisfies DonationResponseDto);
  expect(
    await responses.find((response) => response.status === 204)?.text(),
  ).toBe('');
});
