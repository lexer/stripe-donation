import { expect, test } from 'vitest';
import type { ApiErrorDto } from '../../../shared/api-error';
import { requestBackend } from './request-backend';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl) {
  throw new Error('TEST_DATABASE_URL is required');
}

test('reports ready when PostgreSQL responds', async () => {
  const response = await requestBackend(testDatabaseUrl, '/readyz');
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
});

test('returns 503 when PostgreSQL rejects the connection', async () => {
  const unavailableDatabase = new URL(testDatabaseUrl);
  unavailableDatabase.username = 'missing_readiness_test_role';
  const response = await requestBackend(unavailableDatabase.href, '/readyz');
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({
    statusCode: 503,
    error: 'Service Unavailable',
    message: 'Database unavailable',
  } satisfies ApiErrorDto);
});

test('does not expose readiness as a POST endpoint', async () => {
  const response = await requestBackend(testDatabaseUrl, '/readyz', 'POST');
  expect(response.status).toBe(404);
});
