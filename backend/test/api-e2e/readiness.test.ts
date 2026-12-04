import { expect, test } from 'vitest';
import { backend } from '../support/backend-fixture';

test('reports ready when PostgreSQL responds', async () => {
  const response = await backend.request('/readyz');
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
});
