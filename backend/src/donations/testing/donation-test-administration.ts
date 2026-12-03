import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Donation } from '../domain/donation';
import { createDonationTestAdministrationModule } from './donation-test-administration.module';

export interface DonationTestStore {
  find(id: string): Promise<Donation | null>;
  remove(id: string): Promise<void>;
  close(): Promise<void>;
}

export interface TestPaymentCleanup {
  cancelOwned(paymentId: string): Promise<void>;
}

export interface TestAdministration {
  listen(port: number): Promise<void>;
  close(): Promise<void>;
}

export class DonationTestAdministration implements TestAdministration {
  private app?: NestExpressApplication;

  constructor(
    private readonly store: DonationTestStore,
    private readonly payments: TestPaymentCleanup,
  ) {}

  async listen(port: number): Promise<void> {
    this.app = await NestFactory.create<NestExpressApplication>(
      createDonationTestAdministrationModule(this.store, this.payments),
      { logger: false },
    );
    this.app.useBodyParser('json', { strict: false });
    await this.app.listen(port, '127.0.0.1');
  }

  async close(): Promise<void> {
    try {
      await this.app?.close();
    } finally {
      await this.store.close();
    }
  }
}
