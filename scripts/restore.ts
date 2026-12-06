import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import zlib from 'node:zlib';
import { PrivateFilesystemExportStorage } from '../src/domain/exports/private-fs-storage';
import { createDatabase, type Database, type DbQueryable } from '../src/lib/db';
import { BACKUP_MAGIC, type BackupTableCounts, type EncryptedBackupPayloadV1 } from './backup';
import { migrateUp } from './migrate';

export interface RestoreSummary {
  action: 'restore';
  restoredAt: string;
  durationMs: number;
  exportFilesRestored: number;
  counts: BackupTableCounts;
}

export function decryptArchiveBytes(
  archiveBytes: Buffer,
  passphrase: string,
): EncryptedBackupPayloadV1 {
  if (!passphrase || passphrase.length < 32) {
    throw new Error('BACKUP_ENCRYPTION_KEY must be at least 32 characters long');
  }
  const minBytes = BACKUP_MAGIC.byteLength + 16 + 12 + 16;
  if (archiveBytes.byteLength < minBytes) {
    throw new Error('Invalid or truncated backup archive');
  }
  const magic = archiveBytes.subarray(0, BACKUP_MAGIC.byteLength);
  if (!magic.equals(BACKUP_MAGIC)) {
    throw new Error('Unrecognized backup archive header');
  }
  let offset = BACKUP_MAGIC.byteLength;
  const salt = archiveBytes.subarray(offset, offset + 16);
  offset += 16;
  const iv = archiveBytes.subarray(offset, offset + 12);
  offset += 12;
  const authTag = archiveBytes.subarray(offset, offset + 16);
  offset += 16;
  const ciphertext = archiveBytes.subarray(offset);

  const key = crypto.scryptSync(passphrase, salt, 32);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const compressed = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  const jsonBytes = zlib.gunzipSync(compressed);
  const parsed = JSON.parse(jsonBytes.toString('utf8')) as EncryptedBackupPayloadV1;
  if (parsed.formatVersion !== 1 || !parsed.tables) {
    throw new Error('Unsupported backup payload format version');
  }
  return parsed;
}

async function insertTableRows(
  tx: DbQueryable,
  tableName: string,
  rows: Record<string, unknown>[],
): Promise<void> {
  for (const row of rows) {
    const cols = Object.keys(row);
    if (cols.length === 0) continue;
    for (const col of cols) {
      if (!/^[a-z_][a-z0-9_]*$/.test(col)) {
        throw new Error(`Unsafe column identifier rejected in restore: ${col}`);
      }
    }
    const placeholders = cols.map((_, idx) => `$${idx + 1}`).join(', ');
    const values = cols.map((c) => row[c]);
    await tx.query(
      `INSERT INTO ${tableName} (${cols.join(', ')}) VALUES (${placeholders})`,
      values,
    );
  }
}

export async function restoreDatabaseAndExports(options: {
  targetDb: Database;
  targetDatabaseUrl: string;
  targetExportStorageDir: string;
  inputPath: string;
  encryptionKey: string;
  allowRestore: boolean;
}): Promise<RestoreSummary> {
  if (!options.allowRestore) {
    throw new Error(
      'Refusing restore without explicit confirmation (BACKUP_RESTORE_CONFIRM=isolated-restore)',
    );
  }
  if (/prod/i.test(options.targetDatabaseUrl)) {
    throw new Error(
      'Refusing automated restore into a target database URL matching "prod"; restore only into an isolated database',
    );
  }

  const t0 = performance.now();
  const archiveBytes = await fs.readFile(options.inputPath);
  const payload = decryptArchiveBytes(archiveBytes, options.encryptionKey);

  // Ensure schema migrations exist on the isolated target database
  await migrateUp(options.targetDb);

  // Refuse to overwrite a non-empty database (must be a fresh isolated restore target)
  const existingCheck = await options.targetDb.query<{ cnt: number }>(
    `SELECT COUNT(*)::int AS cnt FROM businesses`,
  );
  if (Number(existingCheck.rows[0]?.cnt ?? 0) > 0) {
    throw new Error(
      'Target database is non-empty; restore is only permitted into an empty isolated database',
    );
  }

  await options.targetDb.withTransaction(async (tx) => {
    await insertTableRows(tx, 'businesses', payload.tables.businesses);
    await insertTableRows(tx, 'users', payload.tables.users);
    await insertTableRows(tx, 'board_columns', payload.tables.board_columns);
    await insertTableRows(tx, 'call_records', payload.tables.call_records);
    await insertTableRows(tx, 'tasks', payload.tables.tasks);
    await insertTableRows(tx, 'task_assignments', payload.tables.task_assignments);
    await insertTableRows(tx, 'task_events', payload.tables.task_events);
    await insertTableRows(tx, 'export_batches', payload.tables.export_batches);
    await insertTableRows(tx, 'audit_entries', payload.tables.audit_entries);
  });

  const storage = new PrivateFilesystemExportStorage(options.targetExportStorageDir);
  for (const file of payload.exportFiles) {
    await storage.put(file.fileKey, file.utf8Content);
  }

  const countsRes = await options.targetDb.query<BackupTableCounts>(
    `SELECT
       (SELECT COUNT(*)::int FROM businesses) AS businesses,
       (SELECT COUNT(*)::int FROM users) AS users,
       (SELECT COUNT(*)::int FROM board_columns) AS "boardColumns",
       (SELECT COUNT(*)::int FROM call_records) AS calls,
       (SELECT COUNT(*)::int FROM tasks) AS tasks,
       (SELECT COUNT(*)::int FROM task_assignments) AS "taskAssignments",
       (SELECT COUNT(*)::int FROM task_events) AS "taskEvents",
       (SELECT COUNT(*)::int FROM export_batches) AS exports,
       (SELECT COUNT(*)::int FROM audit_entries) AS "auditEntries"`,
  );

  const durationMs = Number((performance.now() - t0).toFixed(2));
  return {
    action: 'restore',
    restoredAt: new Date().toISOString(),
    durationMs,
    exportFilesRestored: payload.exportFiles.length,
    counts: countsRes.rows[0] ?? {
      businesses: 0,
      users: 0,
      boardColumns: 0,
      calls: 0,
      tasks: 0,
      taskAssignments: 0,
      taskEvents: 0,
      exports: 0,
      auditEntries: 0,
    },
  };
}

async function main(): Promise<void> {
  const targetDatabaseUrl = process.env.RESTORE_DATABASE_URL ?? '';
  const targetExportStorageDir = process.env.RESTORE_EXPORT_STORAGE_DIR ?? '';
  const inputPath = process.env.BACKUP_INPUT_PATH ?? '';
  const encryptionKey = process.env.BACKUP_ENCRYPTION_KEY ?? '';
  const confirm = process.env.BACKUP_RESTORE_CONFIRM === 'isolated-restore';

  if (!targetDatabaseUrl || !targetExportStorageDir || !inputPath) {
    throw new Error(
      'RESTORE_DATABASE_URL, RESTORE_EXPORT_STORAGE_DIR, and BACKUP_INPUT_PATH are required',
    );
  }

  const targetDb = await createDatabase(targetDatabaseUrl);
  try {
    const summary = await restoreDatabaseAndExports({
      targetDb,
      targetDatabaseUrl,
      targetExportStorageDir,
      inputPath,
      encryptionKey,
      allowRestore: confirm,
    });
    process.stdout.write(`${JSON.stringify(summary)}\n`);
  } finally {
    await targetDb.close();
  }
}

const isEntrypoint = process.argv[1]?.endsWith('restore.ts');
if (isEntrypoint) {
  main().catch((err: unknown) => {
    process.stderr.write(`Restore failed: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  });
}
