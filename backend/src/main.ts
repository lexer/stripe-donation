import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createBackend } from './app';
import { readBackendConfig } from './config';
import { PostgresDonationTestStore } from './donations/persistence/postgres-donation-test-store';
import { RealStripePaymentGateway } from './donations/stripe-payment-gateway';
import { StripeSandboxConfig } from './donations/stripe-sandbox-config';
import { DonationTestAdministration } from './donations/testing/donation-test-administration';
import { readTestAdministrationPort } from './donations/testing/test-administration-config';

async function main(): Promise<void> {
  const environmentFile = resolve(__dirname, '../../.env');
  if (existsSync(environmentFile)) process.loadEnvFile(environmentFile);
  const { databaseUrl, port } = readBackendConfig(process.env);
  const adminPort = readTestAdministrationPort(process.env, databaseUrl);
  const configuration = StripeSandboxConfig.read(process.env);
  const gateway = new RealStripePaymentGateway(
    configuration.secretKey,
    adminPort ? `e2e_${randomUUID()}` : 'donation',
  );
  const app = await createBackend(databaseUrl, {
    gateway,
  });
  await app.listen(port, '0.0.0.0');
  const admin = adminPort
    ? new DonationTestAdministration(
        new PostgresDonationTestStore(databaseUrl),
        gateway,
      )
    : undefined;
  if (admin && adminPort) await admin.listen(adminPort);
  const close = async () => {
    await admin?.close();
    await app.close();
  };
  process.once('SIGTERM', () => {
    void close();
  });
  process.once('SIGINT', () => {
    void close();
  });
}

void main();
