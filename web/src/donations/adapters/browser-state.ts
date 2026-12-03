import type { DonationIdentity, Scheduler } from '../domain/donation-form';

export const currentDonationKey = 'stripe-donation.current-id';

export class LocalDonationIdentity implements DonationIdentity {
  read(): string | null {
    return localStorage.getItem(currentDonationKey);
  }
  write(id: string): void {
    localStorage.setItem(currentDonationKey, id);
  }
  clear(id: string): void {
    if (this.read() === id) localStorage.removeItem(currentDonationKey);
  }
}

export class BrowserScheduler implements Scheduler {
  after(milliseconds: number, work: () => void): () => void {
    const timer = window.setTimeout(work, milliseconds);
    return () => window.clearTimeout(timer);
  }
}
