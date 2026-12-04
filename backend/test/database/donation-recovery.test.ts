import { expect, test } from 'vitest';
import { DonationService } from '../../src/donations/domain/donation-service';
import { PostgresDonationStore } from '../../src/donations/persistence/postgres-donation-store';
import { DonationFixture } from '../support/donation-fixture';
import { stripeFixture } from '../support/stripe-fixture';

test.each(['succeeded', 'declined'] as const)(
  'concurrent recovery persists the terminal %s outcome',
  async (outcome) => {
    const fixture = new DonationFixture(process.env.TEST_DATABASE_URL ?? '');
    const store = new PostgresDonationStore(fixture.databaseUrl);
    stripeFixture.reset();
    stripeFixture.respondWith(outcome);
    try {
      await fixture.preparePending();
      const service = new DonationService(store, stripeFixture);
      const results = await Promise.all(
        Array.from({ length: 8 }, () =>
          service.status(fixture.submission.donationId),
        ),
      );
      expect(results.every(({ donation }) => donation.status === outcome)).toBe(
        true,
      );
      expect((await store.find(fixture.submission.donationId))?.status).toBe(
        outcome,
      );
    } finally {
      await Promise.all([fixture.close(), store.onApplicationShutdown()]);
    }
  },
);
