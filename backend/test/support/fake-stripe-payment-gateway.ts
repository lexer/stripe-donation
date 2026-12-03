import { randomUUID } from 'node:crypto';
import type {
  PaymentSnapshot,
  StripePaymentGateway,
} from '../../src/donations/domain/payment-gateway';

export class FakeStripePaymentGateway implements StripePaymentGateway {
  readonly payments = new Map<string, PaymentSnapshot>();
  readonly creations = new Map<string, PaymentSnapshot>();
  readonly confirmations = new Map<string, PaymentSnapshot>();
  readonly calls: string[] = [];
  outcome: PaymentSnapshot['state'] = 'succeeded';
  unavailable = false;
  beforeCreate?: () => Promise<void>;
  beforeConfirm?: (paymentId: string) => Promise<void>;
  beforeRetrieve?: () => Promise<void>;

  async create(
    donationId: string,
    amountCents: number,
  ): Promise<PaymentSnapshot> {
    const key = `donation:${donationId}:create`;
    this.calls.push(`create:${key}`);
    await this.beforeCreate?.();
    if (this.unavailable) throw new Error('Provider unavailable');
    const existing = this.creations.get(key);
    if (existing) return existing;
    const payment: PaymentSnapshot = {
      id: `pi_${randomUUID()}`,
      donationId,
      amountCents,
      liveMode: false,
      state: 'unconfirmed',
    };
    this.creations.set(key, payment);
    this.payments.set(payment.id, payment);
    return payment;
  }

  async confirm(
    donationId: string,
    paymentId: string,
    _tokenId: string,
  ): Promise<PaymentSnapshot> {
    const key = `donation:${donationId}:confirm`;
    this.calls.push(`confirm:${key}`);
    await this.beforeConfirm?.(paymentId);
    if (this.unavailable) throw new Error('Provider unavailable');
    const existing = this.confirmations.get(key);
    if (existing) return existing;
    const payment = this.payments.get(paymentId);
    if (!payment) throw new Error('Unknown payment');
    const result = {
      ...payment,
      state: this.outcome,
      ...(this.outcome === 'requires_action'
        ? { clientSecret: 'fake_action_secret' }
        : {}),
    };
    this.confirmations.set(key, result);
    this.payments.set(paymentId, result);
    return result;
  }

  async retrieve(paymentId: string): Promise<PaymentSnapshot> {
    this.calls.push(`retrieve:${paymentId}`);
    if (this.unavailable) throw new Error('Provider unavailable');
    const payment = this.payments.get(paymentId);
    if (!payment) throw new Error('Unknown payment');
    await this.beforeRetrieve?.();
    return payment;
  }
}
