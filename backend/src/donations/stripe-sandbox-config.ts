export class StripeSandboxConfig {
  constructor(
    readonly secretKey: string,
    readonly publishableKey: string,
  ) {}

  static read(environment: NodeJS.ProcessEnv, now = Date.now()) {
    const secretKey = environment.STRIPE_SECRET_KEY;
    const publishableKey = environment.STRIPE_PUBLISHABLE_KEY;
    if (
      !secretKey ||
      !publishableKey ||
      !/^(sk|rk|rkcs)_test_[a-zA-Z0-9_]+$/.test(secretKey) ||
      !/^pk_test_[a-zA-Z0-9_]+$/.test(publishableKey)
    ) {
      throw new Error('Valid Stripe sandbox API keys are required in .env');
    }
    const expiresAt = environment.STRIPE_SANDBOX_EXPIRES_AT;
    if (expiresAt && Date.parse(expiresAt) <= now) {
      throw new Error('Stripe sandbox expired. Refresh or claim the sandbox.');
    }
    return new StripeSandboxConfig(secretKey, publishableKey);
  }
}
