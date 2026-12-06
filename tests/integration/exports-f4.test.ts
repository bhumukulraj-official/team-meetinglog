import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GET as downloadExportRoute } from '@/app/api/exports/[id]/download/route';
import { GET as listExportsRoute, POST as createExportRoute } from '@/app/api/exports/route';
import {
  MemoryExportStorageAdapter,
  setExportStorageForTests,
} from '@/domain/exports/storage-interface';
import { setDbForTests, type Database } from '@/lib/db';
import { resetEnvCacheForTests } from '@/lib/env';
import { resetRateLimitsForTests } from '@/lib/rate-limit';
import { authedRequest, loginAs } from '../helpers/auth-client';
import { createTestDatabase, resetTestDatabase } from '../helpers/test-db';

const ORIGIN = 'https://meetinglog.example.test';

describe('Feature F4: Approved-task CSV export, idempotency, failure retry, and access control (ML-F4-P, ML-F4-F, ML-X-04)', () => {
  let db: Database;
  let memoryStorage: MemoryExportStorageAdapter;

  beforeAll(async () => {
    process.env.APP_ORIGIN = ORIGIN;
    process.env.DATABASE_URL = 'pglite://memory';
    process.env.SESSION_SECRET = 'synthetic-test-session-secret-minimum-32-chars';
    resetEnvCacheForTests();
    db = await createTestDatabase();
    setDbForTests(db);
  });

  beforeEach(async () => {
    resetRateLimitsForTests();
    memoryStorage = new MemoryExportStorageAdapter();
    setExportStorageForTests(memoryStorage);
    await resetTestDatabase(db);
  });

  afterAll(async () => {
    setExportStorageForTests(null);
    setDbForTests(null);
    await db.close();
  });

  it('ML-F4-P & ML-X-04: exports only approved non-deleted team tasks with formula escaping, supports idempotent replay, and rejects conflicting filter on same key (409)', async () => {
    const rep = await loginAs('rep1.alpha@example.test', ORIGIN);

    // Seed has tsk_alpha_03 in approved_or_done with title "=SUM(10,20) Approved pricing sheet review",
    // plus open/in_progress tasks tsk_alpha_01, 02, 04 and beta's approved tsk_beta_01.
    const createRes = await createExportRoute(
      authedRequest(`${ORIGIN}/api/exports`, rep, {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey: 'idem_alpha_export_01',
          selectedColumns: [
            'taskId',
            'callId',
            'contactLabel',
            'taskTitle',
            'ownerName',
            'dueAt',
            'status',
            'approvedAt',
          ],
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    const createdBody = (await createRes.json()) as {
      batch: {
        id: string;
        status: string;
        rowCount: number;
        exportNumber: number;
      };
      replayed: boolean;
    };
    expect(createdBody.replayed).toBe(false);
    expect(createdBody.batch.status).toBe('completed');
    expect(createdBody.batch.rowCount).toBe(1);
    expect(createdBody.batch.exportNumber).toBe(1);

    // Replay with exact same idempotencyKey + filter returns 200 and same batch ID
    const replayRes = await createExportRoute(
      authedRequest(`${ORIGIN}/api/exports`, rep, {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey: 'idem_alpha_export_01',
          selectedColumns: [
            'taskId',
            'callId',
            'contactLabel',
            'taskTitle',
            'ownerName',
            'dueAt',
            'status',
            'approvedAt',
          ],
        }),
      }),
    );
    expect(replayRes.status).toBe(200);
    const replayBody = (await replayRes.json()) as {
      batch: { id: string; exportNumber: number };
      replayed: boolean;
    };
    expect(replayBody.replayed).toBe(true);
    expect(replayBody.batch.id).toBe(createdBody.batch.id);
    expect(replayBody.batch.exportNumber).toBe(1);

    // Same idempotencyKey with a DIFFERENT filter/column list returns 409 IDEMPOTENCY_CONFLICT
    const conflictRes = await createExportRoute(
      authedRequest(`${ORIGIN}/api/exports`, rep, {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey: 'idem_alpha_export_01',
          selectedColumns: ['taskId', 'taskTitle'],
        }),
      }),
    );
    expect(conflictRes.status).toBe(409);

    // Download CSV and verify formula escaping + absence of unapproved and cross-team tasks
    const dlRes = await downloadExportRoute(
      authedRequest(`${ORIGIN}/api/exports/${createdBody.batch.id}/download`, rep),
      { params: Promise.resolve({ id: createdBody.batch.id }) },
    );
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get('content-type')).toContain('text/csv');
    const csvText = await dlRes.text();
    expect(csvText).toContain('tsk_alpha_03');
    expect(csvText).toContain("'=SUM(10,20) Approved pricing sheet review");
    expect(csvText).not.toContain('tsk_alpha_01');
    expect(csvText).not.toContain('tsk_beta_01');
  });

  it('ML-F4-F: handles empty approved set cleanly, marks failed storage batch as retryable without mutating tasks, and denies task_owner, anonymous, and cross-team access', async () => {
    const rep = await loginAs('rep1.alpha@example.test', ORIGIN);
    const owner = await loginAs('owner1.alpha@example.test', ORIGIN);
    const betaLead = await loginAs('lead.beta@example.test', ORIGIN);

    // 1. Empty date window with zero approved tasks -> status 'empty', rowCount 0
    const emptyRes = await createExportRoute(
      authedRequest(`${ORIGIN}/api/exports`, rep, {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey: 'idem_empty_window',
          dueFrom: '2027-01-01T00:00:00Z',
          dueTo: '2027-01-31T23:59:59Z',
        }),
      }),
    );
    expect(emptyRes.status).toBe(201);
    const emptyBody = (await emptyRes.json()) as {
      batch: { status: string; rowCount: number };
    };
    expect(emptyBody.batch.status).toBe('empty');
    expect(emptyBody.batch.rowCount).toBe(0);

    // 2. Failing storage marks batch 'failed', leaves tasks untouched, and retry succeeds!
    const tasksBefore = await db.query<{ id: string; status: string; version: number }>(
      `SELECT id, status, version FROM tasks WHERE business_id = 'biz_alpha' ORDER BY id ASC`,
    );

    memoryStorage.shouldFailWrites = true;
    const failRes = await createExportRoute(
      authedRequest(`${ORIGIN}/api/exports`, rep, {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey: 'idem_retryable_export',
        }),
      }),
    );
    expect(failRes.status).toBe(500);

    const tasksAfterFail = await db.query<{ id: string; status: string; version: number }>(
      `SELECT id, status, version FROM tasks WHERE business_id = 'biz_alpha' ORDER BY id ASC`,
    );
    expect(tasksAfterFail.rows).toEqual(tasksBefore.rows);

    // Verify failed batch is recorded in history
    const listAfterFail = await listExportsRoute(authedRequest(`${ORIGIN}/api/exports`, rep));
    const listBody = (await listAfterFail.json()) as {
      batches: Array<{ idempotencyKey: string; status: string }>;
    };
    expect(listBody.batches.find((b) => b.idempotencyKey === 'idem_retryable_export')?.status).toBe(
      'failed',
    );

    // Restore storage and retry with the same idempotencyKey -> succeeds!
    memoryStorage.shouldFailWrites = false;
    const retryRes = await createExportRoute(
      authedRequest(`${ORIGIN}/api/exports`, rep, {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey: 'idem_retryable_export',
        }),
      }),
    );
    expect(retryRes.status).toBe(201);
    const retryBody = (await retryRes.json()) as {
      batch: { id: string; status: string; rowCount: number };
    };
    expect(retryBody.batch.status).toBe('completed');
    expect(retryBody.batch.rowCount).toBe(1);

    // 3. Permissions: anonymous (401), task_owner (403), cross-team download (404)
    const anonRes = await listExportsRoute(new Request(`${ORIGIN}/api/exports`));
    expect(anonRes.status).toBe(401);

    const ownerExportRes = await createExportRoute(
      authedRequest(`${ORIGIN}/api/exports`, owner, {
        method: 'POST',
        body: JSON.stringify({ idempotencyKey: 'idem_owner_denied' }),
      }),
    );
    expect(ownerExportRes.status).toBe(403);

    const crossTeamDl = await downloadExportRoute(
      authedRequest(`${ORIGIN}/api/exports/${retryBody.batch.id}/download`, betaLead),
      { params: Promise.resolve({ id: retryBody.batch.id }) },
    );
    expect(crossTeamDl.status).toBe(404);
  });
});
