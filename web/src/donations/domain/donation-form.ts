import type {
  DonationResponseDto,
  DonationSubmissionDto,
} from '../../../../shared/donations';

export interface DonationApi {
  submit(submission: DonationSubmissionDto): Promise<DonationResponseDto>;
  status(id: string): Promise<DonationResponseDto | 'missing'>;
}

export interface CardFields {
  initialize(): Promise<void>;
  setAmount(cents: number): void;
  token(): Promise<string>;
  authenticate(secret: string): Promise<void>;
  reset(): Promise<void>;
  destroy(): void;
}

export interface DonationIdentity {
  read(): string | null;
  write(id: string): void;
  clear(id: string): void;
}

export interface Scheduler {
  after(milliseconds: number, work: () => void): () => void;
}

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

export class DonationFormModel implements DonationForm {
  state: DonationFormState = {
    amount: '',
    busy: true,
    ready: false,
    message: 'Loading secure donation form…',
    messageKind: 'status',
  };
  private cancelTimer?: () => void;
  private pollCount = 0;
  private disposed = false;
  private readonly authenticatedSecrets = new Set<string>();

  constructor(
    private readonly api: DonationApi,
    private readonly cards: CardFields,
    private readonly identity: DonationIdentity,
    private readonly scheduler: Scheduler,
    private readonly newId: () => string,
    private readonly changed: (state: DonationFormState) => void,
  ) {}

  async start(): Promise<void> {
    try {
      await this.cards.initialize();
      const id = this.identity.read();
      if (id) {
        this.update({
          ready: true,
          busy: true,
          message: 'Checking your donation…',
        });
        await this.poll(id);
      } else this.update({ ready: true, busy: false, message: '' });
    } catch {
      this.update({
        busy: true,
        message: 'Donation form unavailable. Reload to try again.',
        messageKind: 'alert',
      });
    }
  }

  setAmount(amount: string): void {
    if (this.state.busy) return;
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
    const existing = this.identity.read();
    if (existing) {
      this.update({
        busy: true,
        message: 'Checking your donation…',
        messageKind: 'status',
      });
      await this.poll(existing);
      return;
    }
    const id = this.newId();
    this.pollCount = 0;
    this.update({
      busy: true,
      message: 'Processing your donation…',
      messageKind: 'status',
    });
    this.identity.write(id);
    let confirmationTokenId: string;
    try {
      confirmationTokenId = await this.cards.token();
    } catch {
      this.identity.clear(id);
      this.update({
        busy: false,
        message: 'Check your card details and try again.',
        messageKind: 'alert',
      });
      return;
    }
    try {
      await this.apply(
        id,
        await this.api.submit({
          donationId: id,
          amountCents,
          confirmationTokenId,
        }),
      );
    } catch {
      this.schedule(id);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.cancelTimer?.();
    this.cards.destroy();
  }

  private parseAmount(value: string): number {
    if (!/^\d+(\.\d{1,2})?$/.test(value)) throw new Error('Invalid amount');
    const [dollars, fraction = ''] = value.split('.');
    const cents = Number(dollars) * 100 + Number(fraction.padEnd(2, '0'));
    if (!Number.isSafeInteger(cents) || cents < 50 || cents > 10_000)
      throw new Error('Invalid amount');
    return cents;
  }

  private async poll(id: string): Promise<void> {
    if (!this.current(id)) return;
    try {
      await this.apply(id, await this.api.status(id));
    } catch {
      this.schedule(id);
    }
  }

  private async apply(
    id: string,
    result: DonationResponseDto | 'missing',
  ): Promise<void> {
    if (!this.current(id)) return;
    if (
      result === 'missing' ||
      result.status === 'succeeded' ||
      result.status === 'declined'
    ) {
      this.cancelTimer?.();
      this.identity.clear(id);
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
      try {
        await this.cards.reset();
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
      if (!this.identity.read()) this.update({ busy: false });
      return;
    }
    if (
      result.nextAction &&
      !this.authenticatedSecrets.has(result.nextAction.clientSecret)
    ) {
      this.authenticatedSecrets.add(result.nextAction.clientSecret);
      try {
        await this.cards.authenticate(result.nextAction.clientSecret);
      } catch {}
      if (this.current(id)) await this.poll(id);
      return;
    }
    this.schedule(id);
  }

  private schedule(id: string): void {
    if (!this.current(id)) return;
    this.cancelTimer?.();
    const delay = [1000, 2000, 4000, 5000][Math.min(this.pollCount++, 3)];
    this.cancelTimer = this.scheduler.after(delay ?? 5000, () => {
      void this.poll(id);
    });
  }

  private current(id: string): boolean {
    return !this.disposed && this.identity.read() === id;
  }

  private update(change: Partial<DonationFormState>): void {
    if (this.disposed) return;
    this.state = { ...this.state, ...change };
    this.changed(this.state);
  }
}
