import { createBackend } from '../../dist/app.js';
import type { DonationDependencies } from '../../src/donations/donations.module';
import { FakeStripePaymentGateway } from '../support/fake-stripe-payment-gateway';

export async function requestBackend(
  databaseUrl: string,
  path: string,
  method = 'GET',
  body?: unknown,
  dependencies: DonationDependencies = {
    gateway: new FakeStripePaymentGateway(),
  },
  headers: Record<string, string> = {},
): Promise<Response> {
  const backend = await createBackend(databaseUrl, dependencies);
  try {
    await backend.listen(0, '127.0.0.1');
    return await fetch(new URL(path, await backend.getUrl()), {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } finally {
    await backend.close();
  }
}
