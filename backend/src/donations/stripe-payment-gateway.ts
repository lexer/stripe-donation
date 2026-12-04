import Stripe from 'stripe';
import type {
  PaymentSnapshot,
  StripePaymentGateway,
} from './domain/payment-gateway';
import { StripeConfig } from './stripe-config';

export class RealStripePaymentGateway implements StripePaymentGateway {
  private readonly stripe: Stripe;
  private readonly liveMode: boolean;

  constructor(environment: NodeJS.ProcessEnv) {
    const config = StripeConfig.read(environment);
    this.liveMode = config.liveMode;
    this.stripe = new Stripe(config.secretKey, {
      timeout: 10_000,
      maxNetworkRetries: 1,
    });
  }

  async create(
    donationId: string,
    amountCents: number,
  ): Promise<PaymentSnapshot> {
    return this.map(
      await this.stripe.paymentIntents.create(
        {
          amount: amountCents,
          currency: 'usd',
          allowed_payment_method_types: ['card'],
          metadata: { donation_id: donationId },
        },
        { idempotencyKey: `donation:${donationId}:create` },
      ),
    );
  }

  async confirm(
    donationId: string,
    paymentId: string,
    tokenId: string,
  ): Promise<PaymentSnapshot> {
    try {
      return this.map(
        await this.stripe.paymentIntents.confirm(
          paymentId,
          {
            confirmation_token: tokenId,
            use_stripe_sdk: true,
          },
          { idempotencyKey: `donation:${donationId}:confirm` },
        ),
      );
    } catch (error) {
      if (
        error instanceof Stripe.errors.StripeCardError &&
        error.payment_intent
      )
        return this.map(error.payment_intent);
      throw new Error('Payment provider outcome is unavailable.');
    }
  }

  async retrieve(paymentId: string): Promise<PaymentSnapshot> {
    return this.map(await this.stripe.paymentIntents.retrieve(paymentId));
  }

  private map(payment: Stripe.PaymentIntent): PaymentSnapshot {
    if (payment.livemode !== this.liveMode)
      throw new Error('Stripe payment mode does not match its configuration.');
    let state: PaymentSnapshot['state'] = 'unknown';
    if (payment.status === 'succeeded') state = 'succeeded';
    else if (payment.status === 'processing') state = 'processing';
    else if (payment.status === 'requires_action') state = 'requires_action';
    else if (payment.status === 'requires_confirmation') state = 'unconfirmed';
    else if (payment.status === 'requires_payment_method')
      state = payment.last_payment_error ? 'declined' : 'unconfirmed';
    else if (payment.status === 'canceled') state = 'declined';
    return {
      id: payment.id,
      donationId: payment.metadata.donation_id ?? '',
      amountCents: payment.amount,
      state,
      clientSecret: payment.client_secret ?? undefined,
      errorCode: state === 'declined' ? 'card_declined' : undefined,
    };
  }
}
