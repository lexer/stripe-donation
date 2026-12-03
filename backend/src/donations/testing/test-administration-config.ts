export function readTestAdministrationPort(
  environment: NodeJS.ProcessEnv,
  databaseUrl: string,
): number | undefined {
  const value = environment.DONATION_E2E_ADMIN_PORT;
  if (!value) return undefined;
  const port = Number(value);
  if (
    environment.NODE_ENV !== 'test' ||
    new URL(databaseUrl).pathname !== '/app_test' ||
    !Number.isInteger(port) ||
    port < 1024 ||
    port > 65535
  )
    throw new Error(
      'Test administration is restricted to explicit E2E configuration',
    );
  return port;
}
