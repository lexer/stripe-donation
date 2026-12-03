import type {
  DonationResponseDto,
  DonationSubmissionDto,
} from '../../../shared/donations';
import type {
  CardFields,
  DonationApi,
  DonationIdentity,
  Scheduler,
} from '../../src/donations/domain/donation-form';

class SharedIdentityState {
  id: string | null = null;
  readonly listeners = new Map<object, () => void>();
  tail = Promise.resolve();
  queued = 0;
}

export class MemoryIdentity implements DonationIdentity {
  constructor(private readonly shared = new SharedIdentityState()) {}
  get id() {
    return this.shared.id;
  }
  set id(id: string | null) {
    this.shared.id = id;
  }
  read() {
    return this.shared.id;
  }
  write(id: string) {
    this.shared.id = id;
    this.notifyOthers();
  }
  clear(id: string) {
    if (this.read() === id) {
      this.shared.id = null;
      this.notifyOthers();
    }
  }
  fork() {
    return new MemoryIdentity(this.shared);
  }
  external(id: string | null) {
    this.shared.id = id;
    for (const work of this.shared.listeners.values()) work();
  }
  listen(work: () => void) {
    this.shared.listeners.set(this, work);
    return () => {
      this.shared.listeners.delete(this);
    };
  }
  async lock(
    work: () => Promise<void>,
    availableOnly = false,
  ): Promise<boolean> {
    if (availableOnly && this.shared.queued > 0) return false;
    this.shared.queued += 1;
    const previous = this.shared.tail;
    let release = () => {};
    this.shared.tail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      await work();
      return true;
    } finally {
      this.shared.queued -= 1;
      release();
    }
  }
  private notifyOthers() {
    for (const [owner, work] of this.shared.listeners)
      if (owner !== this) work();
  }
}

export class FakeCardFields implements CardFields {
  resets = 0;
  tokens = 0;
  authentications = 0;
  amount = 100;
  invalid = false;
  unavailable = false;
  async initialize() {
    if (this.unavailable) throw new Error('Secure fields unavailable');
  }
  setAmount(cents: number) {
    this.amount = cents;
  }
  async token() {
    this.tokens += 1;
    if (this.invalid) throw new Error('Invalid card');
    return 'ctoken_test';
  }
  async authenticate() {
    this.authentications += 1;
  }
  async reset() {
    this.resets += 1;
    if (this.unavailable) throw new Error('Secure fields unavailable');
  }
  destroy() {}
}

export class FakeDonationApi implements DonationApi {
  readonly submissions: DonationSubmissionDto[] = [];
  readonly lookups: string[] = [];
  submitResult?: (value: DonationSubmissionDto) => Promise<DonationResponseDto>;
  statusResult?: (id: string) => Promise<DonationResponseDto | 'missing'>;
  async submit(value: DonationSubmissionDto): Promise<DonationResponseDto> {
    this.submissions.push(value);
    return this.submitResult
      ? this.submitResult(value)
      : { donationId: value.donationId, status: 'succeeded' };
  }
  async status(id: string): Promise<DonationResponseDto | 'missing'> {
    this.lookups.push(id);
    return this.statusResult
      ? this.statusResult(id)
      : { donationId: id, status: 'pending' };
  }
}

export class ManualScheduler implements Scheduler {
  readonly tasks: {
    milliseconds: number;
    work: () => void;
    cancelled: boolean;
  }[] = [];
  after(milliseconds: number, work: () => void) {
    const task = { milliseconds, work, cancelled: false };
    this.tasks.push(task);
    return () => {
      task.cancelled = true;
    };
  }
  next() {
    const task = this.tasks.find((item) => !item.cancelled);
    if (!task) throw new Error('No scheduled task');
    task.cancelled = true;
    task.work();
  }
}

export class Deferred<T> {
  readonly promise: Promise<T>;
  resolve: (value: T) => void = () => {};
  reject: (error: Error) => void = () => {};
  constructor() {
    this.promise = new Promise((resolve, reject) => {
      this.resolve = resolve;
      this.reject = reject;
    });
  }
}

export async function settle() {
  for (let index = 0; index < 20; index += 1) await Promise.resolve();
}
