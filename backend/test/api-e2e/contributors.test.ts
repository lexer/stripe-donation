import { expect, test } from 'vitest';
import type { ContributorDto } from '../../../shared/contributors';
import { requestBackend } from './request-backend';

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) {
  throw new Error('TEST_DATABASE_URL is required');
}

test('lists the seeded contributors and their unique IDs', async () => {
  const response = await requestBackend(databaseUrl, '/api/contributors');
  expect(response.status).toBe(200);
  const contributors: ContributorDto[] = await response.json();
  expect(contributors).toEqual([
    {
      id: '00000000-0000-4000-8000-000000000001',
      displayName: 'Iris Testwell',
    },
    { id: '00000000-0000-4000-8000-000000000002', displayName: 'Theo Fixture' },
  ]);
});
