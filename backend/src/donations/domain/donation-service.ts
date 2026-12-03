import type { DonationSubmissionDto } from '../../../../shared/donations';
import { Donation } from './donation';
import { DonationAlreadyExists, type DonationStore } from './donation-store';
import type { PaymentSnapshot, StripePaymentGateway } from './payment-gateway';

export class DonationConflict extends Error {}
export class RetiredDonation extends Error {}
export class MissingDonation extends Error {}

export interface DonationResult {
  donation: Donation;
  nextActionSecret?: string;
}

export interface DonationOperations {
  submit(submission: DonationSubmissionDto): Promise<DonationResult>;
  status(id: string): Promise<DonationResult>;
}

export class DonationService implements DonationOperations {
  constructor(
    private readonly store: DonationStore,
    private readonly gateway: StripePaymentGateway,
  ) {}

  async submit(submission: DonationSubmissionDto): Promise<DonationResult> {
    const donation = Donation.submitted(submission);
    try {
      await this.store.create(donation);
    } catch (error) {
      if (!(error instanceof DonationAlreadyExists)) throw error;
      const existing = (await this.current(donation.id)).donation;
      if (existing.status === 'retired_missing') throw new RetiredDonation();
      if (!existing.accepts(submission)) throw new DonationConflict();
      return existing.status === 'requires_action'
        ? this.replayAuthentication(existing)
        : { donation: existing };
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

  private async replayAuthentication(
    donation: Donation,
  ): Promise<DonationResult> {
    try {
      if (!donation.paymentReference) return { donation };
      return await this.persistOutcome(
        donation,
        await this.gateway.retrieve(donation.paymentReference),
      );
    } catch {
      return this.current(donation.id);
    }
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
