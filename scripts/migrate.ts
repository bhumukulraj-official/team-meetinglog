import fs from 'node:fs/promises';
import path from 'node:path';
import { createDatabase, type Database } from '../src/lib/db';
import { getEnv } from '../src/lib/env';

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'db/migrations');

async function ensureMigrationsTable(db: Database): Promise<void> {
  await db.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

export async function migrateUp(db: Database): Promise<string[]> {
  await ensureMigrationsTable(db);
  const files = (await fs.readdir(MIGRATIONS_DIR))
    .filter((name) => name.endsWith('.up.sql'))
    .sort();

  const appliedRes = await db.query<{ version: string }>(
    `SELECT version FROM schema_migrations ORDER BY version ASC`,
  );
  const applied = new Set(appliedRes.rows.map((r) => r.version));

  const newlyApplied: string[] = [];
  for (const file of files) {
    const version = file.replace(/\.up\.sql$/, '');
    if (applied.has(version)) {
      continue;
    }
    const sql = await fs.readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
    await db.execMulti(sql);
    await db.query(`INSERT INTO schema_migrations (version) VALUES ($1)`, [version]);
    newlyApplied.push(version);
  }
  return newlyApplied;
}

export async function migrateDown(db: Database): Promise<string | null> {
  await ensureMigrationsTable(db);
  const lastRes = await db.query<{ version: string }>(
    `SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1`,
  );
  const latest = lastRes.rows[0]?.version;
  if (!latest) {
    return null;
  }
  const downPath = path.join(MIGRATIONS_DIR, `${latest}.down.sql`);
  const sql = await fs.readFile(downPath, 'utf8');
  await db.execMulti(sql);
  await db.query(`DELETE FROM schema_migrations WHERE version = $1`, [latest]);
  return latest;
}

async function main(): Promise<void> {
  const direction = process.argv[2] ?? 'up';
  const env = getEnv();
  const db = await createDatabase(env.DATABASE_URL);
  try {
    if (direction === 'up') {
      const applied = await migrateUp(db);
      console.log(JSON.stringify({ action: 'migrate_up', applied }));
    } else if (direction === 'down') {
      const rolledBack = await migrateDown(db);
      console.log(JSON.stringify({ action: 'migrate_down', rolledBack }));
    } else {
      throw new Error(`Unsupported migrate command: ${direction}`);
    }
  } finally {
    await db.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
