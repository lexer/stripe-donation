import type { OnApplicationShutdown } from '@nestjs/common';
import postgres, { type Sql } from 'postgres';
import { Donation, type DonationState } from '../domain/donation';
import {
  DonationAlreadyExists,
  type DonationStore,
} from '../domain/donation-store';
import { UsdAmount } from '../domain/usd-amount';

interface DonationRow {
  id: string;
  amount_cents: string | null;
  confirmation_token_reference: string | null;
  stripe_payment_id: string | null;
  status: DonationState;
  safe_error_code: string | null;
}

export class PostgresDonationStore
  implements DonationStore, OnApplicationShutdown
{
  private readonly sql: Sql;
  constructor(databaseUrl: string) {
    this.sql = postgres(databaseUrl);
  }

  async create(donation: Donation): Promise<void> {
    try {
      await this.sql`
        INSERT INTO donations (id, amount_cents, confirmation_token_reference, stripe_payment_id, status, safe_error_code)
        VALUES (${donation.id}, ${donation.amount?.cents ?? null},
          ${donation.tokenReference}, ${donation.paymentReference}, ${donation.status}, ${donation.errorCode})
      `;
    } catch (error) {
      if (
        error instanceof postgres.PostgresError &&
        error.code === '23505' &&
        error.constraint_name === 'donations_pkey'
      )
        throw new DonationAlreadyExists('Donation ID already exists.');
      throw error;
    }
  }

  async find(id: string): Promise<Donation | null> {
    const rows = await this.sql<
      DonationRow[]
    >`SELECT * FROM donations WHERE id = ${id}`;
    return rows[0] ? this.map(rows[0]) : null;
  }

  async update(donation: Donation): Promise<Donation> {
    const existing = await this.find(donation.id);
    if (!existing) throw new Error('Donation does not exist.');
    const next = existing.acceptUpdate(donation);
    if (existing.terminal) return existing;
    const rows = await this.sql<DonationRow[]>`
      UPDATE donations SET stripe_payment_id = ${next.paymentReference}, status = ${next.status}, safe_error_code = ${next.errorCode}
      WHERE id = ${next.id} AND status NOT IN ('succeeded', 'declined', 'retired_missing')
        AND (stripe_payment_id IS NULL OR stripe_payment_id = ${next.paymentReference}) RETURNING *
    `;
    if (rows[0]) return this.map(rows[0]);
    const current = await this.find(donation.id);
    if (!current) throw new Error('Donation does not exist.');
    return current;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.sql.end();
  }

  private map(row: DonationRow): Donation {
    return new Donation(
      row.id,
      row.amount_cents === null
        ? null
        : new UsdAmount(Number(row.amount_cents)),
      row.confirmation_token_reference,
      row.stripe_payment_id,
      row.status,
      row.safe_error_code,
    );
  }
}
