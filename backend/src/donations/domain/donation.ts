import type { DonationSubmissionDto } from '../../../../shared/donations';
import { DomainValidationException } from './domain-validation-exception';
import type { PaymentSnapshot } from './payment-gateway';
import { UsdAmount } from './usd-amount';

export type DonationState =
  | 'pending'
  | 'requires_action'
  | 'processing'
  | 'succeeded'
  | 'declined'
  | 'retired_missing';

export class Donation {
  constructor(
    readonly id: string,
    readonly amount: UsdAmount | null,
    readonly tokenReference: string | null,
    readonly paymentReference: string | null,
    readonly status: DonationState,
    readonly errorCode: string | null = null,
  ) {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
        id,
      )
    )
      throw new DomainValidationException('Invalid donation ID.');
    if (
      ![
        'pending',
        'requires_action',
        'processing',
        'succeeded',
        'declined',
        'retired_missing',
      ].includes(status)
    )
      throw new DomainValidationException('Invalid donation state.');
    if (status === 'retired_missing') {
      if (
        amount !== null ||
        tokenReference !== null ||
        paymentReference !== null ||
        errorCode !== null
      )
        throw new DomainValidationException(
          'A retired donation contains only its identity.',
        );
    } else {
      if (
        !amount ||
        !tokenReference ||
        !/^ctoken_[a-zA-Z0-9_]{1,200}$/.test(tokenReference)
      )
        throw new DomainValidationException(
          'Submitted donations require immutable payment parameters.',
        );
      if (
        paymentReference !== null &&
        !/^pi_[a-zA-Z0-9_-]{1,200}$/.test(paymentReference)
      )
        throw new DomainValidationException('Invalid payment reference.');
      if (status !== 'pending' && !paymentReference)
        throw new DomainValidationException(
          'Payment progress requires a payment reference.',
        );
    }
    if (
      errorCode !== null &&
      (status !== 'declined' || !/^[a-z_]{1,80}$/.test(errorCode))
    )
      throw new DomainValidationException('Invalid safe payment error.');
    Object.freeze(this);
  }

  static submitted(input: unknown): Donation {
    if (typeof input !== 'object' || input === null || Array.isArray(input))
      throw new DomainValidationException('Invalid donation submission.');
    const submission = input as Record<string, unknown>;
    if (
      Object.keys(submission).sort().join(',') !==
        'amountCents,confirmationTokenId,donationId' ||
      typeof submission.donationId !== 'string' ||
      typeof submission.amountCents !== 'number' ||
      typeof submission.confirmationTokenId !== 'string'
    )
      throw new DomainValidationException('Invalid donation submission.');
    return new Donation(
      submission.donationId.toLowerCase(),
      new UsdAmount(submission.amountCents),
      submission.confirmationTokenId,
      null,
      'pending',
    );
  }

  static retired(id: string): Donation {
    return new Donation(id, null, null, null, 'retired_missing');
  }

  get terminal(): boolean {
    return ['succeeded', 'declined', 'retired_missing'].includes(this.status);
  }

  accepts(submission: DonationSubmissionDto): boolean {
    return (
      this.status !== 'retired_missing' &&
      submission.donationId.toLowerCase() === this.id &&
      submission.amountCents === this.amount?.cents &&
      submission.confirmationTokenId === this.tokenReference
    );
  }

  acceptUpdate(proposed: Donation): Donation {
    if (
      proposed.id !== this.id ||
      proposed.amount?.cents !== this.amount?.cents ||
      proposed.tokenReference !== this.tokenReference
    )
      throw new DomainValidationException('Donation parameters cannot change.');
    if (this.terminal) return this;
    if (
      this.paymentReference &&
      this.paymentReference !== proposed.paymentReference
    )
      throw new DomainValidationException('Payment reference cannot change.');
    return proposed;
  }

  checkpoint(payment: PaymentSnapshot): Donation {
    this.verifyPayment(payment);
    if (this.terminal) return this;
    return new Donation(
      this.id,
      this.amount,
      this.tokenReference,
      payment.id,
      this.status,
      this.errorCode,
    );
  }

  resolve(payment: PaymentSnapshot): Donation {
    this.verifyPayment(payment);
    if (this.terminal) return this;
    const status =
      payment.state === 'unconfirmed' || payment.state === 'unknown'
        ? 'pending'
        : payment.state;
    return new Donation(
      this.id,
      this.amount,
      this.tokenReference,
      payment.id,
      status,
      status === 'declined' ? (payment.errorCode ?? 'card_declined') : null,
    );
  }

  private verifyPayment(payment: PaymentSnapshot): void {
    if (
      payment.liveMode ||
      payment.donationId !== this.id ||
      payment.amountCents !== this.amount?.cents ||
      !payment.id.startsWith('pi_') ||
      (this.paymentReference !== null && this.paymentReference !== payment.id)
    )
      throw new DomainValidationException(
        'Payment does not match the reserved donation.',
      );
  }
}
