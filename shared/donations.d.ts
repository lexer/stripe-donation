export interface DonationSubmissionDto {
  donationId: string;
  amountCents: number;
  confirmationTokenId: string;
}

export type DonationStatusDto =
  | 'pending'
  | 'requires_action'
  | 'processing'
  | 'succeeded'
  | 'declined';

export interface DonationResponseDto {
  donationId: string;
  status: DonationStatusDto;
  nextAction?: { clientSecret: string };
  errorCode?: string;
}
