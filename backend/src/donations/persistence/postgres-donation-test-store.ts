import postgres, { type Sql } from 'postgres';
import type { Donation } from '../domain/donation';
import type { DonationTestStore } from '../testing/donation-test-administration';
import { PostgresDonationStore } from './postgres-donation-store';

export class PostgresDonationTestStore implements DonationTestStore {
  private readonly sql: Sql;
  private readonly donations: PostgresDonationStore;

  constructor(databaseUrl: string) {
    if (new URL(databaseUrl).pathname !== '/app_test')
      throw new Error('Test administration requires app_test');
    this.sql = postgres(databaseUrl);
    this.donations = new PostgresDonationStore(databaseUrl);
  }

  find(id: string): Promise<Donation | null> {
    return this.donations.find(id);
  }

  async remove(id: string): Promise<void> {
    await this.sql`DELETE FROM donations WHERE id = ${id}`;
  }

  async close(): Promise<void> {
    await this.sql.end();
    await this.donations.onApplicationShutdown();
  }
}
