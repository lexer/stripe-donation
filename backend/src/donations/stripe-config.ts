export class StripeConfig {
  private constructor(
    readonly secretKey: string,
    readonly publishableKey: string,
    readonly liveMode: boolean,
  ) {}

  static read(environment: NodeJS.ProcessEnv, now = Date.now()): StripeConfig {
    const mode = environment.STRIPE_LIVE_MODE ?? 'false';
    if (mode !== 'true' && mode !== 'false')
      throw new Error('STRIPE_LIVE_MODE must be true or false.');
    const liveMode = mode === 'true';
    const secretKey = environment.STRIPE_SECRET_KEY;
    const publishableKey = environment.STRIPE_PUBLISHABLE_KEY;
    const secretPattern = liveMode
      ? /^(sk|rk)_live_[a-zA-Z0-9_]+$/
      : /^(sk|rk|rkcs)_test_[a-zA-Z0-9_]+$/;
    const publicPattern = liveMode
      ? /^pk_live_[a-zA-Z0-9_]+$/
      : /^pk_test_[a-zA-Z0-9_]+$/;
    if (
      !secretKey ||
      !publishableKey ||
      !secretPattern.test(secretKey) ||
      !publicPattern.test(publishableKey)
    ) {
      throw new Error(
        `Valid Stripe ${liveMode ? 'live' : 'sandbox'} API keys are required in .env`,
      );
    }
    const expiresAt = environment.STRIPE_SANDBOX_EXPIRES_AT;
    if (!liveMode && expiresAt && Date.parse(expiresAt) <= now)
      throw new Error('Stripe sandbox expired. Refresh or claim the sandbox.');
    return new StripeConfig(secretKey, publishableKey, liveMode);
  }
}
