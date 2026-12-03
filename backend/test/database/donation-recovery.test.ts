import { expect, test } from 'vitest';
import { DonationService } from '../../src/donations/domain/donation-service';
import { DonationFixture } from '../support/donation-fixture';

test.each(['succeeded', 'declined'] as const)(
  'concurrent recovery keeps one provider payment and terminal %s without processing claims',
  async (outcome) => {
    const fixture = new DonationFixture(process.env.TEST_DATABASE_URL ?? '');
    try {
      await fixture.reserve();
      fixture.gateway.outcome = outcome;
      const service = new DonationService(fixture.store, fixture.gateway);
      const results = await Promise.all(
        Array.from({ length: 8 }, () =>
          service.status(fixture.submission.donationId),
        ),
      );
      expect(results.every(({ donation }) => donation.status === outcome)).toBe(
        true,
      );
      expect(fixture.gateway.creations.size).toBe(1);
      expect(fixture.gateway.confirmations.size).toBe(1);
      expect(fixture.gateway.payments.size).toBe(1);
      expect(
        (await fixture.store.find(fixture.submission.donationId))?.status,
      ).toBe(outcome);
      expect(
        new Set(
          fixture.gateway.calls.filter((call) => call.startsWith('create:')),
        ).size,
      ).toBe(1);
      expect(
        new Set(
          fixture.gateway.calls.filter((call) => call.startsWith('confirm:')),
        ).size,
      ).toBe(1);
    } finally {
      await fixture.close();
    }
  },
);
