import type { OnApplicationShutdown } from '@nestjs/common';
import postgres, { type Sql } from 'postgres';
import { Contributor, type ContributorStore } from './contributor';

interface ContributorRow {
  id: string;
  display_name: string;
}

export class PostgresContributorStore
  implements ContributorStore, OnApplicationShutdown
{
  private readonly sql: Sql;

  constructor(databaseUrl: string) {
    this.sql = postgres(databaseUrl);
  }

  async list(): Promise<Contributor[]> {
    const rows = await this.sql<ContributorRow[]>`
      SELECT id, display_name FROM contributors ORDER BY display_name, id
    `;
    return rows.map(
      ({ id, display_name }) => new Contributor(id, display_name),
    );
  }

  async onApplicationShutdown(): Promise<void> {
    await this.sql.end();
  }
}
