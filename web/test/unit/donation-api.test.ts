import { expect, test } from 'vitest';
import { HttpDonationApi } from '../../src/donations/adapters/donation-api';

class StubFetch implements Pick<typeof globalThis, 'fetch'> {
  constructor(
    private readonly status: number,
    private readonly body: string,
  ) {}
  fetch: typeof fetch = async () =>
    new Response(this.body, { status: this.status });
}

function api(status: number, body: unknown) {
  return new HttpDonationApi(new StubFetch(status, JSON.stringify(body)).fetch);
}

test('only the typed authoritative 404 is interpreted as missing', async () => {
  expect(
    await api(404, {
      statusCode: 404,
      error: 'Not Found',
      message: 'Donation does not exist.',
    }).status('id'),
  ).toBe('missing');
});

test.each([
  [404, { error: 'Not Found' }],
  [
    404,
    { statusCode: 404, error: 'Not Found', message: 'Cannot POST /unknown' },
  ],
  [404, { statusCode: 404, error: 'Not Found' }],
  [
    404,
    {
      statusCode: 503,
      error: 'Not Found',
      message: 'Donation does not exist.',
    },
  ],
  [
    503,
    { statusCode: 503, error: 'Service Unavailable', message: 'Unavailable' },
  ],
  [200, { donationId: 'wrong', status: 'succeeded' }],
  [202, { donationId: 'id', status: 'unsupported' }],
  [
    202,
    {
      donationId: 'id',
      status: 'pending',
      nextAction: { clientSecret: 'secret' },
    },
  ],
])(
  'unreadable or non-authoritative response %j remains unavailable',
  async (status, body) => {
    await expect(api(status as number, body).status('id')).rejects.toThrow();
  },
);

test('a proxy HTML 404 cannot discard a donation', async () => {
  const client = new HttpDonationApi(
    new StubFetch(404, '<html>Not found</html>').fetch,
  );
  await expect(client.status('id')).rejects.toThrow();
});
