import { createBackend } from '../../dist/app.js';

export async function requestBackend(
  databaseUrl: string,
  path: string,
  method = 'GET',
): Promise<Response> {
  const backend = await createBackend(databaseUrl);
  try {
    await backend.listen(0, '127.0.0.1');
    return await fetch(new URL(path, await backend.getUrl()), { method });
  } finally {
    await backend.close();
  }
}
