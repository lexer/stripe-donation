import type { DonationResponseDto } from '../../../../shared/donations';
import type { CurrentDonation, DonationApi, Scheduler } from './ports';

export type DonationStatus = DonationResponseDto | 'missing';

export interface DonationStatusObserver {
  resolved(id: string, result: DonationStatus): Promise<void>;
  unavailable(): void;
}

export interface DonationStatusTracking {
  start(observer: DonationStatusObserver): void;
  current(id: string): boolean;
  reset(): void;
  check(id: string): Promise<void>;
  schedule(id: string): void;
  dispose(): void;
}

export class DonationStatusTracker implements DonationStatusTracking {
  private observer?: DonationStatusObserver;
  private cancelTimer?: () => void;
  private pollCount = 0;
  private disposed = false;
  private readonly polling = new Set<string>();

  constructor(
    private readonly api: Pick<DonationApi, 'status'>,
    private readonly currentDonation: CurrentDonation,
    private readonly scheduler: Scheduler,
  ) {}

  start(observer: DonationStatusObserver): void {
    this.observer = observer;
  }

  current(id: string): boolean {
    return !this.disposed && this.currentDonation.read() === id;
  }

  reset(): void {
    this.cancelTimer?.();
    this.pollCount = 0;
  }

  async check(id: string): Promise<void> {
    if (!this.current(id) || this.polling.has(id)) return;
    this.cancelTimer?.();
    this.polling.add(id);
    let result: DonationStatus;
    try {
      result = await this.api.status(id);
    } catch {
      this.polling.delete(id);
      this.schedule(id);
      return;
    }
    this.polling.delete(id);
    try {
      await this.observer?.resolved(id, result);
    } catch {
      this.observer?.unavailable();
    }
  }

  schedule(id: string): void {
    if (!this.current(id)) return;
    this.cancelTimer?.();
    const delay = [1000, 2000, 4000, 5000][Math.min(this.pollCount++, 3)];
    this.cancelTimer = this.scheduler.after(delay ?? 5000, () => {
      void this.check(id);
    });
  }

  dispose(): void {
    this.disposed = true;
    this.cancelTimer?.();
  }
}
