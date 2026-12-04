import type { CardFields } from './ports';

export interface DonationCardLifecycle {
  ready(reset: boolean): Promise<void>;
  setAmount(cents: number): void;
  token(): Promise<string>;
  authenticateStripePayment(
    stripeClientSecret: string,
    isCurrentDonation: () => boolean,
  ): Promise<void>;
  dispose(): void;
}

export class DonationCardSession implements DonationCardLifecycle {
  private fieldsReady?: Promise<void>;
  private resetting?: Promise<void>;
  private initialized = false;

  constructor(private readonly fields: CardFields) {}

  async ready(reset: boolean): Promise<void> {
    const alreadyInitialized = this.initialized;
    try {
      await this.initialize();
      if (reset && alreadyInitialized && !this.resetting)
        this.resetting = this.fields.reset().finally(() => {
          this.resetting = undefined;
        });
      await this.resetting;
    } catch (error) {
      this.fieldsReady = undefined;
      this.initialized = false;
      throw error;
    }
  }

  setAmount(cents: number): void {
    this.fields.setAmount(cents);
  }

  token(): Promise<string> {
    return this.fields.token();
  }

  async authenticateStripePayment(
    stripeClientSecret: string,
    isCurrentDonation: () => boolean,
  ): Promise<void> {
    try {
      await this.initialize();
      if (isCurrentDonation())
        await this.fields.authenticateStripePayment(stripeClientSecret);
    } catch {}
  }

  dispose(): void {
    this.fields.destroy();
  }

  private initialize(): Promise<void> {
    if (!this.fieldsReady)
      this.fieldsReady = this.fields
        .initialize()
        .then(() => {
          this.initialized = true;
        })
        .catch((error: Error) => {
          this.fieldsReady = undefined;
          throw error;
        });
    return this.fieldsReady;
  }
}
