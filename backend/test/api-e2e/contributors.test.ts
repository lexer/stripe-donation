import { expect, test } from 'vitest';
import type { ContributorDto } from '../../../shared/contributors';
import { backend } from '../support/backend-fixture';

test('lists the seeded contributors and their unique IDs', async () => {
  const response = await backend.request('/api/contributors');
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
