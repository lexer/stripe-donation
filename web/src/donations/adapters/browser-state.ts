import type { CurrentDonation, Scheduler } from '../application/ports';

export const currentDonationKey = 'stripe-donation.current-id';

export class BrowserCurrentDonation implements CurrentDonation {
  read(): string | null {
    return localStorage.getItem(currentDonationKey);
  }
  async begin(submit: (donationId: string) => Promise<boolean>): Promise<void> {
    await navigator.locks.request(
      'stripe-donation.current',
      { ifAvailable: true },
      async (lock) => {
        if (!lock || this.read()) return;
        const id = crypto.randomUUID();
        localStorage.setItem(currentDonationKey, id);
        const submitted = await submit(id);
        if (!submitted && this.read() === id)
          localStorage.removeItem(currentDonationKey);
      },
    );
  }

  readForRecovery(): Promise<string | null> {
    return navigator.locks.request('stripe-donation.current', () =>
      this.read(),
    );
  }

  clear(id: string): Promise<boolean> {
    return navigator.locks.request('stripe-donation.current', () => {
      if (this.read() !== id) return false;
      localStorage.removeItem(currentDonationKey);
      return true;
    });
  }

  listen(work: () => void): () => void {
    const handler = (event: StorageEvent) => {
      if (event.key === currentDonationKey || event.key === null) work();
    };
    window.addEventListener('storage', handler);
    return () => window.removeEventListener('storage', handler);
  }
}

export class BrowserScheduler implements Scheduler {
  after(milliseconds: number, work: () => void): () => void {
    const timer = window.setTimeout(work, milliseconds);
    return () => window.clearTimeout(timer);
  }
}
