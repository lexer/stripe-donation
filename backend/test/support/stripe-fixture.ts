import { randomUUID } from 'node:crypto';
import type { DonationSubmissionDto } from '../../../shared/donations';
import type {
  PaymentSnapshot,
  StripePaymentGateway,
} from '../../src/donations/domain/payment-gateway';

type StripeOutcome = 'succeeded' | 'declined' | 'processing';

class FakeStripeService implements StripePaymentGateway {
  private readonly payments = new Map<string, PaymentSnapshot>();
  private readonly creations = new Map<string, PaymentSnapshot>();
  private readonly confirmations = new Map<string, PaymentSnapshot>();
  private outcome: StripeOutcome = 'succeeded';

  reset(): void {
    this.payments.clear();
    this.creations.clear();
    this.confirmations.clear();
    this.outcome = 'succeeded';
  }

  respondWith(outcome: StripeOutcome): void {
    this.outcome = outcome;
  }

  async preparePayment(
    submission: DonationSubmissionDto,
    outcome: StripeOutcome,
  ): Promise<string> {
    const payment = await this.create(
      submission.donationId,
      submission.amountCents,
    );
    this.payments.set(payment.id, { ...payment, state: outcome });
    return payment.id;
  }

  async create(
    donationId: string,
    amountCents: number,
  ): Promise<PaymentSnapshot> {
    const existing = this.creations.get(donationId);
    if (existing) return existing;
    const payment: PaymentSnapshot = {
      id: `pi_${randomUUID()}`,
      donationId,
      amountCents,
      state: 'unconfirmed',
    };
    this.creations.set(donationId, payment);
    this.payments.set(payment.id, payment);
    return payment;
  }

  async confirm(
    donationId: string,
    paymentId: string,
    _tokenId: string,
  ): Promise<PaymentSnapshot> {
    const existing = this.confirmations.get(donationId);
    if (existing) return existing;
    const payment = this.payments.get(paymentId);
    if (!payment) throw new Error('Unknown payment');
    const result = { ...payment, state: this.outcome };
    this.confirmations.set(donationId, result);
    this.payments.set(paymentId, result);
    return result;
  }

  async retrieve(paymentId: string): Promise<PaymentSnapshot> {
    const payment = this.payments.get(paymentId);
    if (!payment) throw new Error('Unknown payment');
    return payment;
  }
}

export const stripeFixture = new FakeStripeService();
