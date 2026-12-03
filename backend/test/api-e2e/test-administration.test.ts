import { afterEach, beforeEach, expect, test } from 'vitest';
import type { ApiErrorDto } from '../../../shared/api-error';
import { Donation } from '../../src/donations/domain/donation';
import { PostgresDonationTestStore } from '../../src/donations/persistence/postgres-donation-test-store';
import {
  DonationTestAdministration,
  type TestPaymentCleanup,
} from '../../src/donations/testing/donation-test-administration';
import { DonationFixture } from '../support/donation-fixture';
import { requestBackend } from './request-backend';

class UnusedCleanup implements TestPaymentCleanup {
  async cancelOwned(): Promise<void> {
    throw new Error('Unexpected payment cleanup');
  }
}

let fixture: DonationFixture;
beforeEach(() => {
  fixture = new DonationFixture(process.env.TEST_DATABASE_URL ?? '');
});
afterEach(async () => {
  await fixture.close();
});

async function request(path: string, method = 'GET', body?: unknown) {
  const administration = new DonationTestAdministration(
    new PostgresDonationTestStore(fixture.databaseUrl),
    new UnusedCleanup(),
  );
  const port = 4178;
  await administration.listen(port);
  try {
    return await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      ...(body
        ? {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }
        : {}),
    });
  } finally {
    await administration.close();
  }
}

test('isolated test listener reports readiness', async () => {
  expect((await request('/readyz')).status).toBe(200);
});

test('isolated cleanup removes only the scenario donation', async () => {
  await fixture.store.create(Donation.retired(fixture.submission.donationId));
  const response = await request('/cleanup', 'POST', {
    ids: [fixture.submission.donationId],
  });
  expect(response.status).toBe(204);
  expect(await fixture.store.find(fixture.submission.donationId)).toBeNull();
});

test.each([{ ids: ['invalid'] }, { ids: 'invalid' }, [], 'invalid', 100])(
  'isolated cleanup rejects invalid input %j with the standard error DTO',
  async (body) => {
    const response = await request('/cleanup', 'POST', body);
    expect(response.status).toBe(422);
    const error: ApiErrorDto = await response.json();
    expect(error).toMatchObject({
      statusCode: 422,
      error: 'Unprocessable Entity',
    });
    expect(Array.isArray(error.message)).toBe(true);
  },
);

test('unknown private route returns the standard error DTO', async () => {
  const response = await request('/unknown');
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({
    statusCode: 404,
    error: 'Not Found',
    message: 'Cannot GET /unknown',
  } satisfies ApiErrorDto);
});

test('production application has no cleanup endpoint', async () => {
  const response = await requestBackend(
    fixture.databaseUrl,
    '/cleanup',
    'POST',
    { ids: [] },
    fixture.dependencies(),
  );
  expect(response.status).toBe(404);
});
