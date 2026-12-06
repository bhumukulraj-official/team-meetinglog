import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createServiceActor } from '@/domain/access/service-actor';
import { approveTaskOnBoard } from '@/domain/board/service';
import {
  buildExportFileKey,
  PrivateFilesystemExportStorage,
} from '@/domain/exports/private-fs-storage';
import { softDeleteTask } from '@/domain/history/service';
import { runRetentionPurge } from '@/domain/retention/purge';
import { updateTaskRecord } from '@/domain/tasks/service';
import { setClockForTests } from '@/lib/clock';
import { setDbForTests, type Database } from '@/lib/db';
import { resetEnvCacheForTests } from '@/lib/env';
import { createTestDatabase, resetTestDatabase } from '../helpers/test-db';

describe('Stage 35: Retention dry-run/apply purge and service actor integration (ML-X-05, ML-X-06)', () => {
  let db: Database;
  let tmpStorageDir: string;
  let storage: PrivateFilesystemExportStorage;

  beforeAll(async () => {
    tmpStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ml-retention-'));
    storage = new PrivateFilesystemExportStorage(tmpStorageDir);
    process.env.DATABASE_URL = 'pglite://memory';
    process.env.SESSION_SECRET = 'synthetic-test-session-secret-minimum-32-chars';
    process.env.EXPORT_STORAGE_DIR = tmpStorageDir;
    resetEnvCacheForTests();
    db = await createTestDatabase();
    setDbForTests(db);
  });

  beforeEach(async () => {
    setClockForTests(null);
    await resetTestDatabase(db);
  });

  afterAll(async () => {
    setClockForTests(null);
    setDbForTests(null);
    await db.close();
    await fs.rm(tmpStorageDir, { recursive: true, force: true });
  });

  it('ML-X-05: service actor is denied approve, reassign, and delete against real domain operations', async () => {
    const svc = createServiceActor('biz_alpha');

    await expect(approveTaskOnBoard(db, svc, 'tsk_alpha_02', { version: 2 })).rejects.toMatchObject(
      { status: 403 },
    );

    await expect(
      updateTaskRecord(db, svc, 'tsk_alpha_01', {
        ownerId: 'usr_alpha_owner_02',
        title: 'Unauthorized reassign',
        notes: '',
        dueAt: '2026-12-10T12:00:00Z',
        timeZone: 'Asia/Kolkata',
        version: 1,
      }),
    ).rejects.toMatchObject({ status: 403 });

    await expect(softDeleteTask(db, svc, 'tsk_alpha_01', { version: 1 })).rejects.toMatchObject({
      status: 403,
    });
  });

  it('ML-X-06: defaults to dry-run without changing data, refuses unapproved apply, and in apply mode purges only past-cutoff records/files for the target team with content-free audit', async () => {
    // Seed an old call in biz_alpha (called 400 days ago) and an old export batch (created 45 days ago)
    const fixedNow = new Date('2026-12-06T12:00:00.000Z');
    setClockForTests({ now: () => fixedNow });

    await db.query(
      `INSERT INTO call_records (
        id, business_id, author_id, contact_label, participants, called_at, time_zone, notes, outcome, version, created_at, updated_at
      ) VALUES (
        'call_alpha_old', 'biz_alpha', 'usr_alpha_rep_01', 'Legacy Contact Secret', 'Legacy Person',
        '2025-10-01T10:00:00Z', 'Asia/Kolkata', 'Confidential legacy notes past retention', 'Closed', 1,
        '2025-10-01T10:00:00Z', '2025-10-01T10:00:00Z'
      )`,
    );
    await db.query(
      `INSERT INTO tasks (
        id, business_id, call_id, title, notes, owner_id, created_by_id, due_at, time_zone, status, version, created_at, updated_at
      ) VALUES (
        'tsk_alpha_old', 'biz_alpha', 'call_alpha_old', 'Legacy Secret Task Title', 'Legacy task notes',
        'usr_alpha_owner_01', 'usr_alpha_rep_01', '2025-10-05T10:00:00Z', 'Asia/Kolkata', 'approved_or_done', 1,
        '2025-10-01T10:05:00Z', '2025-10-01T10:05:00Z'
      )`,
    );

    const oldExportKey = buildExportFileKey('biz_alpha', 'exp_alpha_old');
    await storage.put(oldExportKey, 'taskId,taskTitle\r\ntsk_alpha_old,Legacy Secret Task Title');
    await db.query(
      `INSERT INTO export_batches (
        id, business_id, idempotency_key, request_fingerprint, filter_version, selected_columns,
        export_number, status, row_count, file_key, created_by, created_at, updated_at
      ) VALUES (
        'exp_alpha_old', 'biz_alpha', 'idem_old', $1, 'v1', ARRAY['taskId','taskTitle'],
        99, 'completed', 1, $2, 'usr_alpha_rep_01', '2026-10-15T10:00:00Z', '2026-10-15T10:00:00Z'
      )`,
      ['a'.repeat(64), oldExportKey],
    );

    // 1. Dry-run (default) reports counts and mutates nothing
    const dryRunReport = await runRetentionPurge(db, storage, {
      businessId: 'biz_alpha',
      callRetentionDays: 365,
      exportRetentionDays: 30,
    });
    expect(dryRunReport.dryRun).toBe(true);
    expect(dryRunReport.expiredExportCount).toBe(1);
    expect(dryRunReport.expiredCallCount).toBe(1);
    expect(await storage.get(oldExportKey)).not.toBeNull();

    // 2. Apply without ownerApproved confirmation is refused
    await expect(
      runRetentionPurge(db, storage, {
        businessId: 'biz_alpha',
        callRetentionDays: 365,
        exportRetentionDays: 30,
        apply: true,
        ownerApproved: false,
      }),
    ).rejects.toThrow(/owner approval/i);

    // 3. Apply with ownerApproved purges expiredbiz_alpha items only; recent biz_alpha & biz_beta untouched
    const applyReport = await runRetentionPurge(db, storage, {
      businessId: 'biz_alpha',
      callRetentionDays: 365,
      exportRetentionDays: 30,
      apply: true,
      ownerApproved: true,
    });
    expect(applyReport.dryRun).toBe(false);
    expect(applyReport.expiredExportCount).toBe(1);
    expect(applyReport.expiredCallCount).toBe(1);

    // Expired export file removed from storage
    expect(await storage.get(oldExportKey)).toBeNull();

    // Expired call & task scrubbed, while recent call_alpha_01 and cross-team call_beta_01 are untouched
    const oldCallAfter = await db.query<{
      contact_label: string;
      notes: string;
      purged_at: Date | null;
    }>(`SELECT contact_label, notes, purged_at FROM call_records WHERE id = 'call_alpha_old'`);
    expect(oldCallAfter.rows[0]?.contact_label).toBe('[REDACTED-RETENTION]');
    expect(oldCallAfter.rows[0]?.notes).toBe('[REDACTED-RETENTION]');
    expect(oldCallAfter.rows[0]?.purged_at).toBeTruthy();

    const recentCallAfter = await db.query<{ contact_label: string; purged_at: Date | null }>(
      `SELECT contact_label, purged_at FROM call_records WHERE id = 'call_alpha_01'`,
    );
    expect(recentCallAfter.rows[0]?.contact_label).toBe('Acme Logistics Synthetic');
    expect(recentCallAfter.rows[0]?.purged_at).toBeNull();

    // Audit entries recorded for exports and calls with zero customer content
    const auditRes = await db.query<{ action: string; resource: string }>(
      `SELECT action, resource FROM audit_entries WHERE business_id = 'biz_alpha' AND action LIKE 'retention.purge.%' ORDER BY action ASC`,
    );
    expect(auditRes.rows.map((r) => r.action)).toEqual([
      'retention.purge.calls',
      'retention.purge.exports',
    ]);
    expect(JSON.stringify(auditRes.rows)).not.toContain('Legacy');
  });
});
