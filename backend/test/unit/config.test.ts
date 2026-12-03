import { expect, test } from 'vitest';
import { readBackendConfig } from '../../src/config';

test('uses port 3000 when no port is configured', () => {
  const config = readBackendConfig({
    DATABASE_URL: 'postgres://localhost/app',
  });
  expect(config.port).toBe(3000);
});

test('requires a database URL', () => {
  expect(() => readBackendConfig({})).toThrow('DATABASE_URL is required');
});
