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
  async lock(
    work: () => Promise<void>,
    availableOnly = false,
  ): Promise<boolean> {
    return await navigator.locks.request(
      'stripe-donation.current',
      { ifAvailable: availableOnly },
      async (lock) => {
        if (!lock) return false;
        await work();
        return true;
      },
    );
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
