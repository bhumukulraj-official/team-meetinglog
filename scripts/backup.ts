import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import zlib from 'node:zlib';
import { createDatabase, type Database } from '../src/lib/db';
import { getEnv } from '../src/lib/env';

export const BACKUP_MAGIC = Buffer.from('MLBAK01\0', 'utf8'); // 8-byte header

export interface BackupTableCounts {
  businesses: number;
  users: number;
  boardColumns: number;
  calls: number;
  tasks: number;
  taskAssignments: number;
  taskEvents: number;
  exports: number;
  auditEntries: number;
}

export interface BackupSummary {
  action: 'backup';
  createdAt: string;
  durationMs: number;
  byteLength: number;
  exportFilesBackedUp: number;
  counts: BackupTableCounts;
}

export interface EncryptedBackupPayloadV1 {
  formatVersion: 1;
  createdAt: string;
  tables: {
    businesses: Record<string, unknown>[];
    users: Record<string, unknown>[];
    board_columns: Record<string, unknown>[];
    call_records: Record<string, unknown>[];
    tasks: Record<string, unknown>[];
    task_assignments: Record<string, unknown>[];
    task_events: Record<string, unknown>[];
    export_batches: Record<string, unknown>[];
    audit_entries: Record<string, unknown>[];
  };
  exportFiles: Array<{ fileKey: string; utf8Content: string }>;
}

async function collectExportCsvFiles(
  rootDir: string,
): Promise<Array<{ fileKey: string; utf8Content: string }>> {
  const out: Array<{ fileKey: string; utf8Content: string }> = [];
  let bizEntries: Array<{ name: string; isDirectory(): boolean }> = [];
  try {
    bizEntries = await fs.readdir(rootDir, { withFileTypes: true });
  } catch (err: unknown) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: string }).code === 'ENOENT'
    ) {
      return out;
    }
    throw err;
  }

  for (const biz of bizEntries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!biz.isDirectory()) continue;
    const subDir = path.join(rootDir, biz.name);
    const files = await fs.readdir(subDir, { withFileTypes: true });
    for (const f of files.sort((a, b) => a.name.localeCompare(b.name))) {
      if (!f.isFile() || !f.name.endsWith('.csv')) continue;
      const utf8Content = await fs.readFile(path.join(subDir, f.name), 'utf8');
      out.push({
        fileKey: `${biz.name}/${f.name}`,
        utf8Content,
      });
    }
  }
  return out;
}

export function encryptArchiveBytes(plaintextJson: Buffer, passphrase: string): Buffer {
  if (!passphrase || passphrase.length < 32) {
    throw new Error('BACKUP_ENCRYPTION_KEY must be at least 32 characters long');
  }
  const compressed = zlib.gzipSync(plaintextJson, { level: 9 });
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(passphrase, salt, 32);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const authTag = cipher.getAuthTag(); // 16 bytes

  return Buffer.concat([BACKUP_MAGIC, salt, iv, authTag, ciphertext]);
}

export async function backupDatabaseAndExports(options: {
  db: Database;
  exportStorageDir: string;
  outputPath: string;
  encryptionKey: string;
}): Promise<BackupSummary> {
  const t0 = performance.now();
  const createdAt = new Date().toISOString();

  const [
    businesses,
    users,
    boardColumns,
    calls,
    tasks,
    taskAssignments,
    taskEvents,
    exportsRes,
    auditEntries,
  ] = await Promise.all([
    options.db.query<Record<string, unknown>>(`SELECT * FROM businesses ORDER BY id ASC`),
    options.db.query<Record<string, unknown>>(
      `SELECT * FROM users ORDER BY business_id ASC, id ASC`,
    ),
    options.db.query<Record<string, unknown>>(
      `SELECT * FROM board_columns ORDER BY business_id ASC, position ASC, id ASC`,
    ),
    options.db.query<Record<string, unknown>>(
      `SELECT * FROM call_records ORDER BY business_id ASC, id ASC`,
    ),
    options.db.query<Record<string, unknown>>(
      `SELECT * FROM tasks ORDER BY business_id ASC, id ASC`,
    ),
    options.db.query<Record<string, unknown>>(
      `SELECT * FROM task_assignments ORDER BY created_at ASC, id ASC`,
    ),
    options.db.query<Record<string, unknown>>(
      `SELECT * FROM task_events ORDER BY created_at ASC, id ASC`,
    ),
    options.db.query<Record<string, unknown>>(
      `SELECT * FROM export_batches ORDER BY business_id ASC, export_number ASC`,
    ),
    options.db.query<Record<string, unknown>>(
      `SELECT * FROM audit_entries ORDER BY timestamp ASC, id ASC`,
    ),
  ]);

  const exportFiles = await collectExportCsvFiles(options.exportStorageDir);

  const payload: EncryptedBackupPayloadV1 = {
    formatVersion: 1,
    createdAt,
    tables: {
      businesses: businesses.rows,
      users: users.rows,
      board_columns: boardColumns.rows,
      call_records: calls.rows,
      tasks: tasks.rows,
      task_assignments: taskAssignments.rows,
      task_events: taskEvents.rows,
      export_batches: exportsRes.rows,
      audit_entries: auditEntries.rows,
    },
    exportFiles,
  };

  const encrypted = encryptArchiveBytes(
    Buffer.from(JSON.stringify(payload), 'utf8'),
    options.encryptionKey,
  );
  await fs.mkdir(path.dirname(options.outputPath), { recursive: true, mode: 0o700 });
  await fs.writeFile(options.outputPath, encrypted, { mode: 0o600 });

  const durationMs = Number((performance.now() - t0).toFixed(2));
  return {
    action: 'backup',
    createdAt,
    durationMs,
    byteLength: encrypted.byteLength,
    exportFilesBackedUp: exportFiles.length,
    counts: {
      businesses: businesses.rows.length,
      users: users.rows.length,
      boardColumns: boardColumns.rows.length,
      calls: calls.rows.length,
      tasks: tasks.rows.length,
      taskAssignments: taskAssignments.rows.length,
      taskEvents: taskEvents.rows.length,
      exports: exportsRes.rows.length,
      auditEntries: auditEntries.rows.length,
    },
  };
}

async function main(): Promise<void> {
  const env = getEnv();
  const encryptionKey = process.env.BACKUP_ENCRYPTION_KEY ?? '';
  const outputPath = process.env.BACKUP_OUTPUT_PATH ?? '';
  if (!outputPath) {
    throw new Error('BACKUP_OUTPUT_PATH environment variable is required');
  }
  const db = await createDatabase(env.DATABASE_URL);
  try {
    const summary = await backupDatabaseAndExports({
      db,
      exportStorageDir: env.EXPORT_STORAGE_DIR,
      outputPath,
      encryptionKey,
    });
    process.stdout.write(`${JSON.stringify(summary)}\n`);
  } finally {
    await db.close();
  }
}

const isEntrypoint = process.argv[1]?.endsWith('backup.ts');
if (isEntrypoint) {
  main().catch((err: unknown) => {
    process.stderr.write(`Backup failed: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  });
}
