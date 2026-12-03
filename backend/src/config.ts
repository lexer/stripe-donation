export function readBackendConfig(environment: NodeJS.ProcessEnv) {
  const databaseUrl = environment.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required');
  }

  return { databaseUrl, port: Number(environment.PORT ?? 3000) };
}
