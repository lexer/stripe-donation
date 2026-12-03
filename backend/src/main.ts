import { createBackend } from './app';
import { readBackendConfig } from './config';

async function main(): Promise<void> {
  const { databaseUrl, port } = readBackendConfig(process.env);
  const app = await createBackend(databaseUrl);
  await app.listen(port, '0.0.0.0');
}

void main();
