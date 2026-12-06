import { PrivateFilesystemExportStorage } from '../src/domain/exports/private-fs-storage';
import { runRetentionPurge } from '../src/domain/retention/purge';
import { createDatabase } from '../src/lib/db';
import { getEnv } from '../src/lib/env';

// One-off scheduled retention CLI (dry-run by default).
// Note: BACKUP_RETENTION_DAYS is enforced on the client's managed PostgreSQL backup store, not by this script.
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const bizIdx = args.indexOf('--business');
  const businessId = bizIdx >= 0 ? args[bizIdx + 1] : undefined;
  if (!businessId) {
    throw new Error(
      'Usage: npx tsx scripts/retention-purge.ts --business <businessId> [--apply --confirm-owner-approved-retention]',
    );
  }

  const apply = args.includes('--apply');
  const ownerApproved = args.includes('--confirm-owner-approved-retention');

  const env = getEnv();
  const db = await createDatabase(env.DATABASE_URL);
  const storage = new PrivateFilesystemExportStorage(env.EXPORT_STORAGE_DIR);

  try {
    const report = await runRetentionPurge(db, storage, {
      businessId,
      callRetentionDays: env.CALL_RETENTION_DAYS,
      exportRetentionDays: env.EXPORT_RETENTION_DAYS,
      apply,
      ownerApproved,
    });
    console.log(
      JSON.stringify({
        action: 'retention.purge',
        ...report,
        backupRetentionDaysHostManaged: env.BACKUP_RETENTION_DAYS,
      }),
    );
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
