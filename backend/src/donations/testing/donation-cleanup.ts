import { DomainValidationException } from '../domain/domain-validation-exception';
import { Donation } from '../domain/donation';
import type {
  DonationTestStore,
  TestPaymentCleanup,
} from './donation-test-administration';

export interface DonationCleanup {
  cleanup(input: unknown): Promise<void>;
}

export class DonationCleanupService implements DonationCleanup {
  constructor(
    private readonly store: DonationTestStore,
    private readonly payments: TestPaymentCleanup,
  ) {}

  async cleanup(input: unknown): Promise<void> {
    if (
      typeof input !== 'object' ||
      input === null ||
      !('ids' in input) ||
      !Array.isArray(input.ids) ||
      input.ids.length > 100 ||
      input.ids.some((id) => typeof id !== 'string')
    )
      throw new DomainValidationException('Invalid donation cleanup request.');
    const donations = (input.ids as string[]).map((id) => Donation.retired(id));
    for (const { id } of donations) {
      const donation = await this.store.find(id);
      if (donation?.paymentReference)
        await this.payments.cancelOwned(donation.paymentReference);
      await this.store.remove(id);
    }
  }
}
