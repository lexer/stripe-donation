import { expect, test } from 'vitest';
import { readTestAdministrationPort } from '../../src/donations/testing/test-administration-config';

test('ordinary startup has no test administration listener', () => {
  expect(
    readTestAdministrationPort({}, 'postgres://localhost/app_dev'),
  ).toBeUndefined();
});

test('explicit E2E enables only a valid unpublished listener on app_test', () => {
  expect(
    readTestAdministrationPort(
      { NODE_ENV: 'test', DONATION_E2E_ADMIN_PORT: '4177' },
      'postgres://localhost/app_test',
    ),
  ).toBe(4177);
});

test.each([
  [{ NODE_ENV: 'production', DONATION_E2E_ADMIN_PORT: '4177' }, 'app_test'],
  [{ NODE_ENV: 'test', DONATION_E2E_ADMIN_PORT: '4177' }, 'app_dev'],
  [{ NODE_ENV: 'test', DONATION_E2E_ADMIN_PORT: 'invalid' }, 'app_test'],
  [{ NODE_ENV: 'test', DONATION_E2E_ADMIN_PORT: '80' }, 'app_test'],
])(
  'rejects unsafe administration configuration %j',
  (environment, database) => {
    expect(() =>
      readTestAdministrationPort(
        environment,
        `postgres://localhost/${database}`,
      ),
    ).toThrow();
  },
);
