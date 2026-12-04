import { afterAll, beforeAll, beforeEach } from 'vitest';
import type { DonationSubmissionDto } from '../../../shared/donations';
import { createBackend } from '../../dist/app.js';
import { stripeFixture } from './stripe-fixture';

class BackendFixture {
  private app?: Awaited<ReturnType<typeof createBackend>>;
  private baseUrl?: URL;
  readonly databaseUrl: string;

  constructor() {
    const databaseUrl = process.env.TEST_DATABASE_URL;
    if (!databaseUrl || new URL(databaseUrl).pathname !== '/app_test')
      throw new Error('TEST_DATABASE_URL must point to app_test');
    this.databaseUrl = databaseUrl;
  }

  async start(): Promise<void> {
    this.app = await createBackend(this.databaseUrl, {
      gateway: stripeFixture,
    });
    await this.app.listen(0, '127.0.0.1');
    this.baseUrl = new URL(await this.app.getUrl());
  }

  async request(
    path: string,
    method = 'GET',
    body?: DonationSubmissionDto,
  ): Promise<Response> {
    if (!this.baseUrl) throw new Error('Backend fixture has not started');
    return fetch(new URL(path, this.baseUrl), {
      method,
      ...(body === undefined
        ? {}
        : {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }),
    });
  }

  async close(): Promise<void> {
    await this.app?.close();
  }
}

export const backend = new BackendFixture();
beforeAll(() => backend.start());
beforeEach(() => stripeFixture.reset());
afterAll(() => backend.close());
