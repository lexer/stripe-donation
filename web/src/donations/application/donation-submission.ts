import type { DonationResponseDto } from '../../../../shared/donations';
import type { CardFields, CurrentDonation, DonationApi } from './ports';

export type DonationSubmissionResult =
  | { kind: 'existing' }
  | { kind: 'invalid-card' }
  | {
      kind: 'submitted';
      donationId: string;
      payment: DonationResponseDto | null;
    };

export interface DonationSubmitting {
  submit(
    amountCents: number,
    started: (id: string) => void,
  ): Promise<DonationSubmissionResult>;
}

export class DonationSubmission implements DonationSubmitting {
  constructor(
    private readonly api: Pick<DonationApi, 'submit'>,
    private readonly cards: Pick<CardFields, 'token'>,
    private readonly currentDonation: CurrentDonation,
  ) {}

  async submit(
    amountCents: number,
    started: (id: string) => void,
  ): Promise<DonationSubmissionResult> {
    let result: DonationSubmissionResult = { kind: 'existing' };
    await this.currentDonation.begin(async (donationId) => {
      started(donationId);
      let confirmationTokenId: string;
      try {
        confirmationTokenId = await this.cards.token();
      } catch {
        result = { kind: 'invalid-card' };
        return false;
      }
      let payment: DonationResponseDto | null;
      try {
        payment = await this.api.submit({
          donationId,
          amountCents,
          confirmationTokenId,
        });
      } catch {
        payment = null;
      }
      result = { kind: 'submitted', donationId, payment };
      return true;
    });
    return result;
  }
}
