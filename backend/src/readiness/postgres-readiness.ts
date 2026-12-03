import postgres from 'postgres';

const probeDeadlineMs = 1000;

export class PostgresReadiness {
  constructor(private readonly databaseUrl: string) {}

  async check(): Promise<void> {
    const sql = postgres(this.databaseUrl, {
      max: 1,
      fetch_types: false,
      connect_timeout: probeDeadlineMs / 1000,
      connection: { statement_timeout: probeDeadlineMs },
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error('Readiness probe timed out')),
        probeDeadlineMs,
      );
    });
    try {
      await Promise.race([sql`SELECT 1`, deadline]);
    } finally {
      clearTimeout(timer);
      void sql.end({ timeout: 0 });
    }
  }
}
