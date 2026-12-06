import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { wireDenialAudit } from '@/domain/audit/record-audit';
import { approveTaskOnBoard, moveTaskOnBoard } from '@/domain/board/service';
import { createCallRecord } from '@/domain/calls/service';
import { PrivateFilesystemExportStorage } from '@/domain/exports/private-fs-storage';
import { createApprovedCsvExport } from '@/domain/exports/service';
import { setExportStorageForTests } from '@/domain/exports/storage-interface';
import { createTaskForCall } from '@/domain/tasks/service';
import { createDatabase, type Database } from '@/lib/db';
import { resetEnvCacheForTests } from '@/lib/env';
import { backupDatabaseAndExports } from '../../scripts/backup';
import { restoreDatabaseAndExports } from '../../scripts/restore';
import { createTestDatabase } from '../helpers/test-db';

describe('Stage 71: Encrypted Backup & Isolated Restore Verification (ML-X-07)', () => {
  let sourceDb: Database;
  let tmpRoot: string;
  let sourceExportDir: string;
  let restoredExportDir: string;
  let backupFilePath: string;
  const encryptionKey = 'synthetic-backup-encryption-passphrase-min-32-chars';

  beforeAll(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ml-backup-test-'));
    sourceExportDir = path.join(tmpRoot, 'source-exports');
    restoredExportDir = path.join(tmpRoot, 'restored-exports');
    backupFilePath = path.join(tmpRoot, 'staging-snapshot.mlbak');

    process.env.APP_ORIGIN = 'https://meetinglog.example.test';
    process.env.DATABASE_URL = 'pglite://memory';
    process.env.SESSION_SECRET = 'synthetic-test-session-secret-minimum-32-chars';
    process.env.EXPORT_STORAGE_DIR = sourceExportDir;
    process.env.CSV_FORMULA_ESCAPE = 'true';
    resetEnvCacheForTests();
    wireDenialAudit();

    setExportStorageForTests(new PrivateFilesystemExportStorage(sourceExportDir));
    sourceDb = await createTestDatabase();
  });

  afterAll(async () => {
    setExportStorageForTests(null);
    await sourceDb.close();
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  it('ML-X-07: backs up encrypted DB + private CSV files, refuses non-isolated targets or bad keys, and restores exact counts, versions, board state, CSV artifact, and audit trail into an isolated database', async () => {
    const repActor = {
      userId: 'usr_alpha_rep_01',
      businessId: 'biz_alpha',
      email: 'rep1.alpha@example.test',
      displayName: 'Rohan Rep (Synthetic)',
      role: 'rep' as const,
      active: true as const,
      sessionId: 'ses_drill_rep',
      csrfToken: 'csrf_drill_rep',
    };
    const ownerActor = {
      userId: 'usr_alpha_owner_01',
      businessId: 'biz_alpha',
      email: 'owner1.alpha@example.test',
      displayName: 'Kiran Owner (Synthetic)',
      role: 'task_owner' as const,
      active: true as const,
      sessionId: 'ses_drill_owner',
      csrfToken: 'csrf_drill_owner',
    };
    const leadActor = {
      userId: 'usr_alpha_lead_01',
      businessId: 'biz_alpha',
      email: 'lead.alpha@example.test',
      displayName: 'Asha Lead (Synthetic)',
      role: 'team_lead' as const,
      active: true as const,
      sessionId: 'ses_drill_lead',
      csrfToken: 'csrf_drill_lead',
    };

    // Create representative call -> task -> move -> approve -> CSV export
    const createdCall = await createCallRecord(sourceDb, repActor, {
      contactLabel: 'Restore Drill Synthetic Co',
      participants: 'Rohan, Drill Contact',
      calledAt: '2026-12-06T10:00:00.000Z',
      timeZone: 'Asia/Kolkata',
      notes: 'Synthetic note to verify encrypted backup and isolated restore.',
      outcome: 'Approved follow-up',
    });

    const { task: createdTask } = await createTaskForCall(sourceDb, repActor, createdCall.id, {
      title: '=SUM(7,8) Restore Drill Follow-up',
      notes: 'Verify version and CSV file restore.',
      ownerId: 'usr_alpha_owner_01',
      dueAt: '2026-12-19T12:00:00.000Z',
      timeZone: 'Asia/Kolkata',
    });

    const { task: movedTask } = await moveTaskOnBoard(sourceDb, ownerActor, createdTask.id, {
      toStatus: 'in_progress',
      version: createdTask.version,
    });
    const { task: approvedTask } = await approveTaskOnBoard(sourceDb, leadActor, createdTask.id, {
      reason: 'Approved before backup snapshot',
      version: movedTask.version,
    });
    expect(approvedTask.version).toBe(3);

    const { batch } = await createApprovedCsvExport(sourceDb, leadActor, {
      idempotencyKey: 'idem_restore_drill_01',
      selectedColumns: ['taskId', 'callId', 'taskTitle', 'ownerName', 'status'],
    });
    expect(batch.status).toBe('completed');

    // 1. Run encrypted backup
    const backupSummary = await backupDatabaseAndExports({
      db: sourceDb,
      exportStorageDir: sourceExportDir,
      outputPath: backupFilePath,
      encryptionKey,
    });
    expect(backupSummary.counts.calls).toBeGreaterThanOrEqual(5);
    expect(backupSummary.counts.tasks).toBeGreaterThanOrEqual(5);
    expect(backupSummary.counts.exports).toBe(1);
    expect(backupSummary.exportFilesBackedUp).toBe(1);

    // Confirm file on disk is ciphertext (contains no plaintext synthetic strings)
    const rawBytes = await fs.readFile(backupFilePath);
    expect(rawBytes.toString('utf8')).not.toContain('Restore Drill Synthetic Co');
    expect(rawBytes.toString('utf8')).not.toContain('Restore Drill Follow-up');

    // 2. Safety guards: refuse restore into non-empty DB, prod URL, or wrong key
    await expect(
      restoreDatabaseAndExports({
        targetDb: sourceDb,
        targetDatabaseUrl: 'pglite://memory',
        targetExportStorageDir: restoredExportDir,
        inputPath: backupFilePath,
        encryptionKey,
        allowRestore: true,
      }),
    ).rejects.toThrow(/non-empty|isolated/i);

    const isolatedDb = await createDatabase('pglite://memory');
    try {
      await expect(
        restoreDatabaseAndExports({
          targetDb: isolatedDb,
          targetDatabaseUrl: 'postgresql://user:pass@prod-db.internal:5432/meetinglog_prod',
          targetExportStorageDir: restoredExportDir,
          inputPath: backupFilePath,
          encryptionKey,
          allowRestore: true,
        }),
      ).rejects.toThrow(/prod/i);

      await expect(
        restoreDatabaseAndExports({
          targetDb: isolatedDb,
          targetDatabaseUrl: 'pglite://memory',
          targetExportStorageDir: restoredExportDir,
          inputPath: backupFilePath,
          encryptionKey: 'wrong-encryption-passphrase-at-least-32-chars!!',
          allowRestore: true,
        }),
      ).rejects.toThrow();

      // 3. Valid restore into empty isolated database
      const restoreSummary = await restoreDatabaseAndExports({
        targetDb: isolatedDb,
        targetDatabaseUrl: 'pglite://memory',
        targetExportStorageDir: restoredExportDir,
        inputPath: backupFilePath,
        encryptionKey,
        allowRestore: true,
      });

      expect(restoreSummary.counts).toEqual(backupSummary.counts);
      expect(restoreSummary.exportFilesRestored).toBe(1);

      // Verify representative call, task version/status, export batch, CSV file, and audit count
      const restoredCall = await isolatedDb.query<{ id: string; version: number }>(
        `SELECT id, version FROM call_records WHERE id = $1`,
        [createdCall.id],
      );
      expect(restoredCall.rows[0]).toEqual({
        id: createdCall.id,
        version: createdCall.version,
      });

      const restoredTask = await isolatedDb.query<{
        id: string;
        status: string;
        version: number;
        owner_id: string;
      }>(`SELECT id, status, version, owner_id FROM tasks WHERE id = $1`, [createdTask.id]);
      expect(restoredTask.rows[0]).toEqual({
        id: createdTask.id,
        status: 'approved_or_done',
        version: 3,
        owner_id: 'usr_alpha_owner_01',
      });

      const restoredBatchRow = await isolatedDb.query<{
        id: string;
        export_number: number;
        status: string;
        file_key: string;
      }>(`SELECT id, export_number, status, file_key FROM export_batches WHERE id = $1`, [
        batch.id,
      ]);
      expect(restoredBatchRow.rows[0]?.status).toBe('completed');
      expect(restoredBatchRow.rows[0]?.export_number).toBe(1);

      const restoredStorage = new PrivateFilesystemExportStorage(restoredExportDir);
      const restoredCsv = await restoredStorage.get(restoredBatchRow.rows[0]?.file_key ?? '');
      expect(restoredCsv).toContain("'=SUM(7,8) Restore Drill Follow-up");

      // Verify append-only triggers remain active after restore
      await expect(
        isolatedDb.query(`DELETE FROM audit_entries WHERE business_id = 'biz_alpha'`),
      ).rejects.toThrow(/append-only/i);
    } finally {
      await isolatedDb.close();
    }
  });
});
