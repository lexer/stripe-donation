import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createBackend } from './app';
import { readBackendConfig } from './config';
import { RealStripePaymentGateway } from './donations/stripe-payment-gateway';
import { StripeSandboxConfig } from './donations/stripe-sandbox-config';

async function main(): Promise<void> {
  const environmentFile = resolve(__dirname, '../../.env');
  if (existsSync(environmentFile)) process.loadEnvFile(environmentFile);
  const { databaseUrl, port } = readBackendConfig(process.env);
  const stripe = StripeSandboxConfig.read(process.env);
  const app = await createBackend(databaseUrl, {
    gateway: new RealStripePaymentGateway(stripe.secretKey),
  });
  await app.listen(port, '0.0.0.0');
}

void main();
