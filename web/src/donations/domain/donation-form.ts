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
  lock(work: () => Promise<void>, availableOnly?: boolean): Promise<boolean>;
  listen(work: () => void): () => void;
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
  private fieldsReady?: Promise<void>;
  private resetting?: Promise<void>;
  private cancelTimer?: () => void;
  private stopListening?: () => void;
  private pollCount = 0;
  private observedId: string | null = null;
  private disposed = false;
  private readonly polling = new Set<string>();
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
    this.stopListening = this.identity.listen(() => {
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
    let id: string | null = null;
    let result: DonationResponseDto | undefined;
    let existing = false;
    try {
      const acquired = await this.identity.lock(async () => {
        id = this.identity.read();
        if (id) {
          existing = true;
          return;
        }
        id = this.newId();
        this.observedId = id;
        this.pollCount = 0;
        this.identity.write(id);
        let confirmationTokenId: string;
        try {
          confirmationTokenId = await this.cards.token();
        } catch {
          this.identity.clear(id);
          this.observedId = null;
          this.update({
            busy: false,
            message: 'Check your card details and try again.',
            messageKind: 'alert',
          });
          return;
        }
        try {
          result = await this.api.submit({
            donationId: id,
            amountCents,
            confirmationTokenId,
          });
        } catch {
          this.schedule(id);
        }
      }, true);
      if (!acquired || existing) await this.synchronize(true);
      else if (id && result) await this.apply(id, result);
    } catch {
      this.unavailable();
    }
  }

  dispose(): void {
    this.disposed = true;
    this.cancelTimer?.();
    this.stopListening?.();
    this.cards.destroy();
  }

  private async synchronize(reset = false): Promise<void> {
    if (this.disposed) return;
    let id: string | null = null;
    let changed = false;
    try {
      await this.identity.lock(async () => {
        id = this.identity.read();
        changed = id !== this.observedId;
        if (changed) {
          this.cancelTimer?.();
          this.pollCount = 0;
          this.observedId = id;
          this.authenticatedSecrets.clear();
        }
        if (id)
          this.update({
            busy: true,
            amount: changed || reset ? '' : this.state.amount,
            message: 'Checking your donation…',
            messageKind: 'status',
          });
        else if (changed || reset)
          this.update({
            busy: true,
            amount: '',
            message: '',
            messageKind: 'status',
          });
      });
      if (this.disposed) return;
      if (id) await this.poll(id);
      else await this.readyForm(changed || reset);
    } catch {
      this.unavailable();
    }
  }

  private ensureFields(): Promise<void> {
    if (!this.fieldsReady) {
      this.fieldsReady = (async () => {
        await this.cards.initialize();
        this.update({ ready: true });
      })().catch((error: unknown) => {
        this.fieldsReady = undefined;
        throw error;
      });
    }
    return this.fieldsReady;
  }

  private async readyForm(reset: boolean): Promise<void> {
    const alreadyInitialized = this.state.ready;
    try {
      await this.ensureFields();
      if (reset && alreadyInitialized && !this.resetting)
        this.resetting = this.cards.reset().finally(() => {
          this.resetting = undefined;
        });
      await this.resetting;
    } catch {
      this.fieldsReady = undefined;
      this.update({
        ready: false,
        busy: true,
        message:
          `${this.state.message} Could not load a new form. Reload to try again.`.trim(),
        messageKind: 'alert',
      });
      return;
    }
    await this.identity.lock(async () => {
      if (!this.identity.read())
        this.update({
          ready: true,
          busy: false,
          message: reset ? this.state.message : '',
        });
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

  private async poll(id: string): Promise<void> {
    if (!this.current(id) || this.polling.has(id)) return;
    this.cancelTimer?.();
    this.polling.add(id);
    let result: DonationResponseDto | 'missing';
    try {
      result = await this.api.status(id);
    } catch {
      this.polling.delete(id);
      this.schedule(id);
      return;
    }
    this.polling.delete(id);
    try {
      await this.apply(id, result);
    } catch {
      this.unavailable();
    }
  }

  private async apply(
    id: string,
    result: DonationResponseDto | 'missing',
  ): Promise<void> {
    let accepted = false;
    const terminal =
      result === 'missing' ||
      result.status === 'succeeded' ||
      result.status === 'declined';
    await this.identity.lock(async () => {
      if (!this.current(id)) return;
      accepted = true;
      if (terminal) {
        this.cancelTimer?.();
        this.identity.clear(id);
        this.observedId = null;
        this.authenticatedSecrets.clear();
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
      }
    });
    if (!accepted) return;
    if (terminal) {
      await this.readyForm(true);
      return;
    }
    if (
      result.nextAction &&
      !this.authenticatedSecrets.has(result.nextAction.clientSecret)
    ) {
      this.authenticatedSecrets.add(result.nextAction.clientSecret);
      void this.authenticate(id, result.nextAction.clientSecret);
    }
    this.schedule(id);
  }

  private async authenticate(id: string, secret: string): Promise<void> {
    try {
      await this.ensureFields();
      if (this.current(id)) await this.cards.authenticate(secret);
    } catch {
      this.authenticatedSecrets.delete(secret);
    }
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

  private unavailable(): void {
    this.update({
      busy: true,
      ready: false,
      message: 'Donation form unavailable. Reload to try again.',
      messageKind: 'alert',
    });
  }

  private update(change: Partial<DonationFormState>): void {
    if (this.disposed) return;
    this.state = { ...this.state, ...change };
    this.changed(this.state);
  }
}
