import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import postgres from 'postgres';

type SeedDatabase = 'app_dev' | 'app_test';

interface ContributorSeedRow {
  id: string;
  display_name: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isContributor(value: unknown): value is ContributorSeedRow {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.display_name === 'string'
  );
}

async function loadContributors(
  database: SeedDatabase,
): Promise<ContributorSeedRow[]> {
  const filename = resolve(__dirname, '../../db/seed.json');
  const seed: unknown = JSON.parse(await readFile(filename, 'utf8'));
  const fixtures = isRecord(seed) ? seed[database] : undefined;
  if (
    !isRecord(fixtures) ||
    !Array.isArray(fixtures.contributors) ||
    !fixtures.contributors.every(isContributor)
  ) {
    throw new Error(`Invalid ${database} contributors in seed.json`);
  }
  return fixtures.contributors;
}

async function seed(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required');
  }

  const url = new URL(databaseUrl);
  const database = url.pathname.slice(1);
  if (
    (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') ||
    url.hostname !== '127.0.0.1' ||
    url.port !== '5432' ||
    url.search !== '' ||
    (database !== 'app_test' && database !== 'app_dev')
  ) {
    throw new Error('Seeding requires the local worktree database URL');
  }

  const contributors = await loadContributors(database);
  if (contributors.length === 0) {
    return;
  }

  const sql = postgres(databaseUrl);
  try {
    await sql.begin(async (transaction) => {
      await transaction`
        INSERT INTO contributors ${transaction(contributors, 'id', 'display_name')}
        ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name
      `;
    });
  } finally {
    await sql.end();
  }
}

void seed();
