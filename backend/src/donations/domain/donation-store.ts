import type { Donation } from './donation';

export class DonationAlreadyExists extends Error {}

export interface DonationStore {
  create(donation: Donation): Promise<void>;
  update(donation: Donation): Promise<Donation>;
  find(id: string): Promise<Donation | null>;
}
