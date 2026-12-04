import type { DonationSubmissionDto } from '../../../../shared/donations';
import {
  DomainConflictException,
  DomainGoneException,
} from '../../errors/domain-exceptions';
import { Donation } from './donation';
import { DonationAlreadyExists, type DonationStore } from './donation-store';
import type { PaymentSnapshot, StripePaymentGateway } from './payment-gateway';

export interface DonationResult {
  donation: Donation;
  nextActionSecret?: string;
}

export interface DonationOperations {
  submit(submission: DonationSubmissionDto): Promise<DonationResult | null>;
  status(id: string): Promise<DonationResult>;
}

export class DonationService implements DonationOperations {
  constructor(
    private readonly store: DonationStore,
    private readonly gateway: StripePaymentGateway,
  ) {}

  async submit(
    submission: DonationSubmissionDto,
  ): Promise<DonationResult | null> {
    const donation = Donation.submitted(submission);
    try {
      await this.store.create(donation);
    } catch (error) {
      if (!(error instanceof DonationAlreadyExists)) throw error;
      const existing = (await this.current(donation.id)).donation;
      if (existing.status === 'retired_missing')
        throw new DomainGoneException('This donation ID is retired.');
      if (!existing.accepts(donation))
        throw new DomainConflictException('Donation parameters cannot change.');
      return null;
    }
    return this.advance(donation);
  }

  async status(id: string): Promise<DonationResult> {
    const retired = Donation.retired(id.toLowerCase());
    let donation = await this.store.find(retired.id);
    if (!donation) {
      try {
        await this.store.create(retired);
        return { donation: retired };
      } catch (error) {
        if (!(error instanceof DonationAlreadyExists)) throw error;
      }
      donation = (await this.current(retired.id)).donation;
    }
    return donation.terminal ? { donation } : this.advance(donation);
  }

  private async advance(initial: Donation): Promise<DonationResult> {
    let donation = initial;
    try {
      let payment: PaymentSnapshot;
      if (donation.paymentReference)
        payment = await this.gateway.retrieve(donation.paymentReference);
      else {
        payment = await this.gateway.create(
          donation.id,
          donation.amount?.cents ?? 0,
        );
      }
      donation = await this.store.update(donation.checkpoint(payment));
      if (donation.terminal || donation.paymentReference !== payment.id)
        return { donation };
      if (payment.state === 'unconfirmed') {
        payment = await this.gateway.confirm(
          donation.id,
          payment.id,
          donation.tokenReference ?? '',
        );
      }
      return await this.persistOutcome(donation, payment);
    } catch {
      return this.current(donation.id);
    }
  }

  private async persistOutcome(
    donation: Donation,
    payment: PaymentSnapshot,
  ): Promise<DonationResult> {
    const saved = await this.store.update(donation.resolve(payment));
    return {
      donation: saved,
      nextActionSecret:
        saved.status === 'requires_action' &&
        payment.state === 'requires_action'
          ? payment.clientSecret
          : undefined,
    };
  }

  private async current(id: string): Promise<DonationResult> {
    const donation = await this.store.find(id);
    if (!donation) throw new Error('Reserved donation is unavailable.');
    return { donation };
  }
}
