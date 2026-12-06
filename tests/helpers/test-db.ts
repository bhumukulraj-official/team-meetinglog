import { createDatabase, type Database } from '@/lib/db';
import { migrateUp } from '../../scripts/migrate';
import { seedDatabase } from '../../scripts/seed';

export async function createTestDatabase(): Promise<Database> {
  const db = await createDatabase('pglite://memory');
  await migrateUp(db);
  await seedDatabase(db);
  return db;
}

export async function resetTestDatabase(db: Database): Promise<void> {
  await db.execMulti(`
    TRUNCATE TABLE
      audit_entries,
      export_batches,
      task_events,
      task_assignments,
      tasks,
      call_records,
      board_columns,
      sessions,
      users,
      businesses
    CASCADE;
  `);
  await seedDatabase(db);
}
