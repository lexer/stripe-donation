import type {
  DonationResponseDto,
  DonationSubmissionDto,
} from '../../../../shared/donations';

export interface DonationApi {
  submit(
    submission: DonationSubmissionDto,
  ): Promise<DonationResponseDto | null>;
  status(id: string): Promise<DonationResponseDto | 'missing'>;
}

export interface CardFields {
  initialize(): Promise<void>;
  setAmount(cents: number): void;
  token(): Promise<string>;
  authenticateStripePayment(stripeClientSecret: string): Promise<void>;
  reset(): Promise<void>;
  destroy(): void;
}

export interface CurrentDonation {
  read(): string | null;
  readForRecovery(): Promise<string | null>;
  begin(submit: (donationId: string) => Promise<boolean>): Promise<void>;
  clear(id: string): Promise<boolean>;
  listen(work: () => void): () => void;
}

export interface Scheduler {
  after(milliseconds: number, work: () => void): () => void;
}
