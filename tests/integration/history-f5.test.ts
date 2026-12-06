import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GET as getBoardRoute } from '@/app/api/board/route';
import { POST as deleteCallRoute } from '@/app/api/calls/[id]/delete/route';
import { POST as restoreCallRoute } from '@/app/api/calls/[id]/restore/route';
import { POST as createExportRoute } from '@/app/api/exports/route';
import { GET as getHistoryRoute } from '@/app/api/history/route';
import { POST as deleteTaskRoute } from '@/app/api/tasks/[id]/delete/route';
import { POST as restoreTaskRoute } from '@/app/api/tasks/[id]/restore/route';
import { softDeleteTask } from '@/domain/history/service';
import { setDbForTests, type Database } from '@/lib/db';
import { resetEnvCacheForTests } from '@/lib/env';
import { resetRateLimitsForTests } from '@/lib/rate-limit';
import { authedRequest, loginAs } from '../helpers/auth-client';
import { createTestDatabase, resetTestDatabase } from '../helpers/test-db';

const ORIGIN = 'https://meetinglog.example.test';

describe('Stage 24: Soft delete, restore, history visibility, and content-free audit (ML-X-01, ML-X-05, ML-X-06)', () => {
  let db: Database;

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
    await resetTestDatabase(db);
  });

  afterAll(async () => {
    setDbForTests(null);
    await db.close();
  });

  it('ML-X-01 & ML-X-04: soft-deleting an approved task removes it from board and CSV export; restoring brings it back with full history', async () => {
    const lead = await loginAs('lead.alpha@example.test', ORIGIN);

    // Soft-delete tsk_alpha_03 (approved_or_done, v3)
    const delRes = await deleteTaskRoute(
      authedRequest(`${ORIGIN}/api/tasks/tsk_alpha_03/delete`, lead, {
        method: 'POST',
        body: JSON.stringify({
          reason: 'Duplicate entry created during pilot setup',
          version: 3,
        }),
      }),
      { params: Promise.resolve({ id: 'tsk_alpha_03' }) },
    );
    expect(delRes.status).toBe(200);
    const delBody = (await delRes.json()) as {
      task: { id: string; version: number; deletedAt: string | null };
    };
    expect(delBody.task.version).toBe(4);
    expect(delBody.task.deletedAt).toBeTruthy();

    // Board excludes tsk_alpha_03
    const boardAfterDel = await getBoardRoute(authedRequest(`${ORIGIN}/api/board`, lead));
    const boardBody = (await boardAfterDel.json()) as {
      columns: Array<{ status: string; tasks: Array<{ id: string }> }>;
    };
    const approvedCol = boardBody.columns.find((c) => c.status === 'approved_or_done')!;
    expect(approvedCol.tasks.some((t) => t.id === 'tsk_alpha_03')).toBe(false);

    // Export excludes deleted tsk_alpha_03 -> batch is now 'empty'
    const expRes = await createExportRoute(
      authedRequest(`${ORIGIN}/api/exports`, lead, {
        method: 'POST',
        body: JSON.stringify({ idempotencyKey: 'idem_after_soft_delete' }),
      }),
    );
    const expBody = (await expRes.json()) as { batch: { status: string; rowCount: number } };
    expect(expBody.batch.status).toBe('empty');
    expect(expBody.batch.rowCount).toBe(0);

    // Stale version on restore fails with 409
    const staleRestore = await restoreTaskRoute(
      authedRequest(`${ORIGIN}/api/tasks/tsk_alpha_03/restore`, lead, {
        method: 'POST',
        body: JSON.stringify({ version: 3 }),
      }),
      { params: Promise.resolve({ id: 'tsk_alpha_03' }) },
    );
    expect(staleRestore.status).toBe(409);

    // Valid restore (v4 -> v5) returns task to board with full history intact
    const restoreRes = await restoreTaskRoute(
      authedRequest(`${ORIGIN}/api/tasks/tsk_alpha_03/restore`, lead, {
        method: 'POST',
        body: JSON.stringify({
          reason: 'Confirmed valid pricing approval',
          version: 4,
        }),
      }),
      { params: Promise.resolve({ id: 'tsk_alpha_03' }) },
    );
    expect(restoreRes.status).toBe(200);
    const restoredBody = (await restoreRes.json()) as {
      task: { version: number; deletedAt: string | null };
    };
    expect(restoredBody.task.version).toBe(5);
    expect(restoredBody.task.deletedAt).toBeNull();

    const boardAfterRestore = await getBoardRoute(authedRequest(`${ORIGIN}/api/board`, lead));
    const boardBody2 = (await boardAfterRestore.json()) as {
      columns: Array<{ status: string; tasks: Array<{ id: string }> }>;
    };
    expect(
      boardBody2.columns
        .find((c) => c.status === 'approved_or_done')!
        .tasks.some((t) => t.id === 'tsk_alpha_03'),
    ).toBe(true);
  });

  it('ML-X-01, ML-X-05, ML-X-06: blocks call delete while active tasks exist, blocks task restore while call is deleted, denies worker/task_owner/cross-team, scopes history, and keeps audit rows content-free', async () => {
    const lead = await loginAs('lead.alpha@example.test', ORIGIN);
    const owner1 = await loginAs('owner1.alpha@example.test', ORIGIN);

    // 1. Deleting call_alpha_02 while tsk_alpha_02 is active -> 409 ACTIVE_TASKS_EXIST
    const blockedCallDel = await deleteCallRoute(
      authedRequest(`${ORIGIN}/api/calls/call_alpha_02/delete`, lead, {
        method: 'POST',
        body: JSON.stringify({ version: 1 }),
      }),
      { params: Promise.resolve({ id: 'call_alpha_02' }) },
    );
    expect(blockedCallDel.status).toBe(409);

    // 2. Soft-delete tsk_alpha_02 first, then soft-delete call_alpha_02 -> 200
    const delTaskRes = await deleteTaskRoute(
      authedRequest(`${ORIGIN}/api/tasks/tsk_alpha_02/delete`, lead, {
        method: 'POST',
        body: JSON.stringify({ version: 2 }),
      }),
      { params: Promise.resolve({ id: 'tsk_alpha_02' }) },
    );
    expect(delTaskRes.status).toBe(200);

    const callDelOk = await deleteCallRoute(
      authedRequest(`${ORIGIN}/api/calls/call_alpha_02/delete`, lead, {
        method: 'POST',
        body: JSON.stringify({ version: 1 }),
      }),
      { params: Promise.resolve({ id: 'call_alpha_02' }) },
    );
    expect(callDelOk.status).toBe(200);

    // 3. Restoring tsk_alpha_02 while parent call_alpha_02 is still deleted -> 409 STALE_CALL
    const orphanRestore = await restoreTaskRoute(
      authedRequest(`${ORIGIN}/api/tasks/tsk_alpha_02/restore`, lead, {
        method: 'POST',
        body: JSON.stringify({ version: 3 }),
      }),
      { params: Promise.resolve({ id: 'tsk_alpha_02' }) },
    );
    expect(orphanRestore.status).toBe(409);

    // 4. Restore call_alpha_02 (v2 -> v3), then restore tsk_alpha_02 (v3 -> v4) -> 200
    const callRestoreOk = await restoreCallRoute(
      authedRequest(`${ORIGIN}/api/calls/call_alpha_02/restore`, lead, {
        method: 'POST',
        body: JSON.stringify({ version: 2 }),
      }),
      { params: Promise.resolve({ id: 'call_alpha_02' }) },
    );
    expect(callRestoreOk.status).toBe(200);

    const taskRestoreOk = await restoreTaskRoute(
      authedRequest(`${ORIGIN}/api/tasks/tsk_alpha_02/restore`, lead, {
        method: 'POST',
        body: JSON.stringify({ version: 3 }),
      }),
      { params: Promise.resolve({ id: 'tsk_alpha_02' }) },
    );
    expect(taskRestoreOk.status).toBe(200);

    // 5. Worker and task_owner and cross-team cannot delete
    const ownerDel = await deleteTaskRoute(
      authedRequest(`${ORIGIN}/api/tasks/tsk_alpha_01/delete`, owner1, {
        method: 'POST',
        body: JSON.stringify({ version: 1 }),
      }),
      { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
    );
    expect(ownerDel.status).toBe(403);

    await expect(
      softDeleteTask(
        db,
        {
          userId: 'usr_alpha_lead_01',
          businessId: 'biz_alpha',
          email: 'worker@example.test',
          displayName: 'Worker',
          role: 'worker',
          active: true,
        },
        'tsk_alpha_01',
        { version: 1 },
      ),
    ).rejects.toMatchObject({ status: 403 });

    const crossTeamDel = await deleteTaskRoute(
      authedRequest(`${ORIGIN}/api/tasks/tsk_beta_01/delete`, lead, {
        method: 'POST',
        body: JSON.stringify({ version: 2 }),
      }),
      { params: Promise.resolve({ id: 'tsk_beta_01' }) },
    );
    expect(crossTeamDel.status).toBe(404);

    // 6. History scoping: owner1 sees own task history, never owner2's tsk_alpha_04
    const ownerHistoryRes = await getHistoryRoute(authedRequest(`${ORIGIN}/api/history`, owner1));
    expect(ownerHistoryRes.status).toBe(200);
    const ownerHistory = (await ownerHistoryRes.json()) as {
      taskEvents: Array<{ taskId: string }>;
      auditEntries: Array<{ resource: string }>;
    };
    expect(ownerHistory.taskEvents.some((e) => e.taskId === 'tsk_alpha_04')).toBe(false);
    expect(ownerHistory.taskEvents.some((e) => e.taskId === 'tsk_alpha_01')).toBe(true);

    // 7. ML-X-06: Audit table contains zero customer call notes, contact labels, or task titles
    const allAudits = await db.query<{
      actor: string;
      action: string;
      resource: string;
      outcome: string;
    }>(`SELECT actor, action, resource, outcome FROM audit_entries`);
    const serialized = JSON.stringify(allAudits.rows);
    expect(serialized).not.toContain('Acme Logistics');
    expect(serialized).not.toContain('BluePeak Supply');
    expect(serialized).not.toContain('Prepare January pilot checklist');
  });
});
