import { afterEach, beforeEach, expect, test } from 'vitest';
import type { DonationResponseDto } from '../../../shared/donations';
import { backend } from '../support/backend-fixture';
import { DonationFixture } from '../support/donation-fixture';
import { stripeFixture } from '../support/stripe-fixture';

let donations: DonationFixture;
beforeEach(() => {
  donations = new DonationFixture(backend.databaseUrl);
});
afterEach(() => donations.close());

test.each([
  ['processed', 'succeeded', 200],
  ['failed', 'declined', 200],
  ['pending', 'processing', 202],
] as const)(
  'reports a Stripe payment as %s',
  async (_outcome, state, statusCode) => {
    const paymentId = await stripeFixture.preparePayment(
      donations.submission,
      state,
    );
    await donations.preparePending(paymentId);
    const response = await backend.request(
      `/api/donations/${donations.submission.donationId}/status`,
      'POST',
    );
    expect(response.status).toBe(statusCode);
    expect(await response.json()).toEqual({
      donationId: donations.submission.donationId,
      status: state,
      ...(state === 'declined' ? { errorCode: 'card_declined' } : {}),
    } satisfies DonationResponseDto);
  },
);
