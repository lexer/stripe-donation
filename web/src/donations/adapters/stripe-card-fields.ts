import type {
  Stripe,
  StripeElements,
  StripeElementsOptions,
  StripePaymentElement,
} from '@stripe/stripe-js';
import { loadStripe } from '@stripe/stripe-js/pure';
import type { CardFields } from '../application/ports';

export class StripeCardFields implements CardFields {
  private stripe?: Stripe;
  private elements?: StripeElements;
  private payment?: StripePaymentElement;
  private amount = 100;
  private stripeAuthenticationClientSecret?: string;

  constructor(
    private readonly host: HTMLElement,
    private readonly publishableKey: string,
  ) {}

  async initialize(): Promise<void> {
    this.stripe = (await loadStripe(this.publishableKey)) ?? undefined;
    if (!this.stripe) throw new Error('Secure fields unavailable');
    await this.reset();
  }

  setAmount(cents: number): void {
    this.amount = cents;
    this.elements?.update({ amount: cents });
  }

  async token(): Promise<string> {
    if (!this.elements || !this.stripe)
      throw new Error('Secure fields unavailable');
    const submitted = await this.elements.submit();
    if (submitted.error) throw new Error('Invalid card details');
    const result = await this.stripe.createConfirmationToken({
      elements: this.elements,
      params: { return_url: new URL('/', window.location.origin).href },
    });
    if (result.error) throw new Error('Invalid card details');
    return result.confirmationToken.id;
  }

  async authenticateStripePayment(stripeClientSecret: string): Promise<void> {
    if (!this.stripe) throw new Error('Secure fields unavailable');
    if (this.stripeAuthenticationClientSecret === stripeClientSecret) return;
    this.stripeAuthenticationClientSecret = stripeClientSecret;
    try {
      const result = await this.stripe.handleNextAction({
        clientSecret: stripeClientSecret,
      });
      if (result.error)
        throw new Error('Stripe authentication could not be completed.');
    } catch (error) {
      if (this.stripeAuthenticationClientSecret === stripeClientSecret)
        this.stripeAuthenticationClientSecret = undefined;
      throw error;
    }
  }

  reset(): Promise<void> {
    this.stripeAuthenticationClientSecret = undefined;
    this.payment?.destroy();
    if (!this.stripe)
      return Promise.reject(new Error('Secure fields unavailable'));
    this.amount = 100;
    const options: StripeElementsOptions = {
      mode: 'payment',
      amount: this.amount,
      currency: 'usd',
      paymentMethodCreation: 'manual',
      allowedPaymentMethodTypes: ['card'],
      appearance: {
        theme: 'flat',
        variables: {
          colorPrimary: '#163d34',
          colorBackground: '#f5f6f4',
          colorText: '#172c27',
          colorDanger: '#a33432',
          fontFamily: 'system-ui, sans-serif',
          borderRadius: '10px',
        },
      },
    };
    this.elements = this.stripe.elements(options);
    this.payment = this.elements.create('payment', {
      layout: 'tabs',
      wallets: { applePay: 'never', googlePay: 'never', link: 'never' },
    });
    return new Promise((resolve, reject) => {
      const timeout = window.setTimeout(
        () => reject(new Error('Secure fields unavailable')),
        30_000,
      );
      this.payment?.on('ready', () => {
        window.clearTimeout(timeout);
        resolve();
      });
      this.payment?.on('loaderror', () => {
        window.clearTimeout(timeout);
        reject(new Error('Secure fields unavailable'));
      });
      this.payment?.mount(this.host);
    });
  }

  destroy(): void {
    this.payment?.destroy();
  }
}
