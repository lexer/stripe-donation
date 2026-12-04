import { randomUUID } from 'node:crypto';
import postgres, { type Sql } from 'postgres';
import type { DonationSubmissionDto } from '../../../shared/donations';

function connectTestDatabase(databaseUrl: string): Sql {
  if (new URL(databaseUrl).pathname !== '/app_test')
    throw new Error('Isolated app_test database required');
  return postgres(databaseUrl);
}

export class DonationFixture {
  private readonly sql: Sql;
  readonly submission: DonationSubmissionDto = {
    donationId: randomUUID(),
    amountCents: 100,
    confirmationTokenId: 'ctoken_test',
  };

  constructor(readonly databaseUrl: string) {
    this.sql = connectTestDatabase(databaseUrl);
  }

  async preparePending(paymentId?: string): Promise<void> {
    await this.sql`
      INSERT INTO donations
        (id, amount_cents, confirmation_token_reference, stripe_payment_id, status, safe_error_code)
      VALUES
        (${this.submission.donationId}, ${this.submission.amountCents},
         ${this.submission.confirmationTokenId}, ${paymentId ?? null}, 'pending', null)
    `;
  }

  async close(): Promise<void> {
    try {
      await this
        .sql`DELETE FROM donations WHERE id = ${this.submission.donationId}`;
    } finally {
      await this.sql.end();
    }
  }

  static async clearAll(databaseUrl: string): Promise<void> {
    const sql = connectTestDatabase(databaseUrl);
    try {
      await sql`DELETE FROM donations`;
    } finally {
      await sql.end();
    }
  }
}
