import type { DonationCardLifecycle } from './donation-card-session';
import type {
  DonationStatus,
  DonationStatusObserver,
  DonationStatusTracking,
} from './donation-status-tracker';
import type { DonationSubmitting } from './donation-submission';
import type { CurrentDonation } from './ports';

export interface DonationFormState {
  amount: string;
  busy: boolean;
  ready: boolean;
  message: string;
  messageKind: 'status' | 'alert';
}

export interface DonationForm {
  start(): Promise<void>;
  setAmount(amount: string): void;
  submit(): Promise<void>;
  dispose(): void;
}

export class DonationFormController
  implements DonationForm, DonationStatusObserver
{
  state: DonationFormState = {
    amount: '',
    busy: true,
    ready: false,
    message: 'Loading secure donation form…',
    messageKind: 'status',
  };
  private stopListening?: () => void;
  private observedId: string | null = null;
  private disposed = false;

  constructor(
    private readonly submission: DonationSubmitting,
    private readonly status: DonationStatusTracking,
    private readonly cards: DonationCardLifecycle,
    private readonly currentDonation: CurrentDonation,
    private readonly changed: (state: DonationFormState) => void,
  ) {}

  async start(): Promise<void> {
    this.status.start(this);
    this.stopListening = this.currentDonation.listen(() => {
      void this.synchronize(true);
    });
    await this.synchronize();
  }

  setAmount(amount: string): void {
    if (this.state.busy || !this.state.ready) return;
    this.update({ amount });
    try {
      this.cards.setAmount(this.parseAmount(amount));
    } catch {}
  }

  async submit(): Promise<void> {
    if (this.state.busy || !this.state.ready) return;
    let amountCents: number;
    try {
      amountCents = this.parseAmount(this.state.amount);
    } catch {
      this.update({
        message:
          'Enter a USD amount between $0.50 and $100.00, with at most two decimal places.',
        messageKind: 'alert',
      });
      return;
    }
    this.update({
      busy: true,
      message: 'Processing your donation…',
      messageKind: 'status',
    });
    try {
      const result = await this.submission.submit(amountCents, (id) => {
        this.observedId = id;
        this.status.reset();
      });
      if (result.kind === 'existing') await this.synchronize(true);
      else if (result.kind === 'invalid-card') await this.invalidCard();
      else if (result.payment)
        await this.resolved(result.donationId, result.payment);
      else this.status.schedule(result.donationId);
    } catch {
      this.unavailable();
    }
  }

  async resolved(id: string, result: DonationStatus): Promise<void> {
    if (!this.status.current(id)) return;
    const terminal =
      result === 'missing' ||
      result.status === 'succeeded' ||
      result.status === 'declined';
    if (terminal) {
      if (!(await this.currentDonation.clear(id))) return;
      if (this.disposed) return;
      if (this.currentDonation.read()) return this.synchronize(true);
      this.status.reset();
      this.observedId = null;
      this.update({
        amount: '',
        busy: true,
        message:
          result === 'missing'
            ? ''
            : result.status === 'succeeded'
              ? 'Thank you. Your donation succeeded.'
              : 'Your card was declined. Please try another card.',
        messageKind:
          result !== 'missing' && result.status === 'declined'
            ? 'alert'
            : 'status',
      });
      await this.readyForm(true);
      return;
    }
    if (result.nextAction)
      void this.cards.authenticateStripePayment(
        result.nextAction.clientSecret,
        () => this.status.current(id),
      );
    this.status.schedule(id);
  }

  unavailable(): void {
    this.update({
      busy: true,
      ready: false,
      message: 'Donation form unavailable. Reload to try again.',
      messageKind: 'alert',
    });
  }

  dispose(): void {
    this.disposed = true;
    this.status.dispose();
    this.stopListening?.();
    this.cards.dispose();
  }

  private async synchronize(reset = false): Promise<void> {
    if (this.disposed) return;
    try {
      const id = await this.currentDonation.readForRecovery();
      if (this.disposed) return;
      const changed = id !== this.observedId;
      if (changed) {
        this.status.reset();
        this.observedId = id;
      }
      if (id) {
        this.update({
          busy: true,
          amount: changed || reset ? '' : this.state.amount,
          message: 'Checking your donation…',
          messageKind: 'status',
        });
        await this.status.check(id);
      } else {
        if (changed || reset)
          this.update({
            busy: true,
            amount: '',
            message: '',
            messageKind: 'status',
          });
        await this.readyForm(changed || reset);
      }
    } catch {
      this.unavailable();
    }
  }

  private async invalidCard(): Promise<void> {
    if (this.currentDonation.read()) return this.synchronize(true);
    this.observedId = null;
    this.update({
      busy: false,
      message: 'Check your card details and try again.',
      messageKind: 'alert',
    });
  }

  private async readyForm(reset: boolean): Promise<void> {
    try {
      await this.cards.ready(reset);
    } catch {
      this.update({
        ready: false,
        busy: true,
        message:
          `${this.state.message} Could not load a new form. Reload to try again.`.trim(),
        messageKind: 'alert',
      });
      return;
    }
    if (!this.currentDonation.read())
      this.update({
        ready: true,
        busy: false,
        message: reset ? this.state.message : '',
      });
  }

  private parseAmount(value: string): number {
    if (!/^\d+(\.\d{1,2})?$/.test(value)) throw new Error('Invalid amount');
    const [dollars, fraction = ''] = value.split('.');
    const cents = Number(dollars) * 100 + Number(fraction.padEnd(2, '0'));
    if (!Number.isSafeInteger(cents) || cents < 50 || cents > 10_000)
      throw new Error('Invalid amount');
    return cents;
  }

  private update(change: Partial<DonationFormState>): void {
    if (this.disposed) return;
    this.state = { ...this.state, ...change };
    this.changed(this.state);
  }
}
