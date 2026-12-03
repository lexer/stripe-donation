export interface PaymentSnapshot {
  id: string;
  donationId: string;
  amountCents: number;
  liveMode: boolean;
  state:
    | 'unconfirmed'
    | 'requires_action'
    | 'processing'
    | 'succeeded'
    | 'declined'
    | 'unknown';
  clientSecret?: string;
  errorCode?: string;
}

export interface StripePaymentGateway {
  create(donationId: string, amountCents: number): Promise<PaymentSnapshot>;
  confirm(
    donationId: string,
    paymentId: string,
    tokenId: string,
  ): Promise<PaymentSnapshot>;
  retrieve(paymentId: string): Promise<PaymentSnapshot>;
}
