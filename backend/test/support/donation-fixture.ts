import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import type { DonationSubmissionDto } from '../../../shared/donations';
import { Donation } from '../../src/donations/domain/donation';
import { PostgresDonationStore } from '../../src/donations/persistence/postgres-donation-store';
import { FakeStripePaymentGateway } from './fake-stripe-payment-gateway';

export class DonationFixture {
  readonly store: PostgresDonationStore;
  readonly gateway = new FakeStripePaymentGateway();
  readonly submission: DonationSubmissionDto = {
    donationId: randomUUID(),
    amountCents: 100,
    confirmationTokenId: 'ctoken_test',
  };

  constructor(readonly databaseUrl: string) {
    if (new URL(databaseUrl).pathname !== '/app_test')
      throw new Error('Isolated test database required');
    this.store = new PostgresDonationStore(databaseUrl);
  }

  dependencies() {
    return {
      gateway: this.gateway,
    };
  }

  async reserve() {
    const donation = Donation.submitted(this.submission);
    await this.store.create(donation);
    return donation;
  }

  async complete(state: 'succeeded' | 'declined') {
    const donation = await this.reserve();
    const payment = await this.gateway.create(donation.id, 100);
    this.gateway.outcome = state;
    const outcome = await this.gateway.confirm(
      donation.id,
      payment.id,
      this.submission.confirmationTokenId,
    );
    await this.store.update(donation.resolve(outcome));
    this.gateway.calls.length = 0;
  }

  async close(): Promise<void> {
    const sql = postgres(this.databaseUrl);
    try {
      await sql`DELETE FROM donations WHERE id = ${this.submission.donationId}`;
    } finally {
      await sql.end();
      await this.store.onApplicationShutdown();
    }
  }
}
