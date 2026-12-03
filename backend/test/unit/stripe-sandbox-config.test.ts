import { describe, expect, it } from 'vitest';
import { StripeSandboxConfig } from '../../src/donations/stripe-sandbox-config';

describe('Stripe sandbox prerequisites', () => {
  it.each(['sk_test_fixture', 'rk_test_fixture', 'rkcs_test_fixture'])(
    'accepts sandbox key format %s',
    (secretKey) => {
      const config = StripeSandboxConfig.read({
        STRIPE_SECRET_KEY: secretKey,
        STRIPE_PUBLISHABLE_KEY: 'pk_test_fixture',
      });
      expect(config.publishableKey).toBe('pk_test_fixture');
    },
  );

  it.each([
    {},
    {
      STRIPE_SECRET_KEY: 'sk_live_fixture',
      STRIPE_PUBLISHABLE_KEY: 'pk_test_fixture',
    },
    {
      STRIPE_SECRET_KEY: 'sk_test_fixture',
      STRIPE_PUBLISHABLE_KEY: 'pk_live_fixture',
    },
  ])(
    'rejects absent or live-mode credentials without exposing them',
    (environment) => {
      expect(() => StripeSandboxConfig.read(environment)).toThrow(
        'Valid Stripe sandbox API keys are required in .env',
      );
    },
  );

  it('rejects an expired temporary sandbox', () => {
    expect(() =>
      StripeSandboxConfig.read(
        {
          STRIPE_SECRET_KEY: 'rkcs_test_fixture',
          STRIPE_PUBLISHABLE_KEY: 'pk_test_fixture',
          STRIPE_SANDBOX_EXPIRES_AT: '2026-12-02',
        },
        Date.parse('2026-12-03'),
      ),
    ).toThrow('Stripe sandbox expired. Refresh or claim the sandbox.');
  });
});
