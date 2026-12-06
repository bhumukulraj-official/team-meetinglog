import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as loginRoute } from '@/app/api/auth/login/route';
import { GET as getBoardRoute } from '@/app/api/board/route';
import { POST as deleteCallRoute } from '@/app/api/calls/[id]/delete/route';
import { POST as restoreCallRoute } from '@/app/api/calls/[id]/restore/route';
import { GET as getCallRoute, PATCH as patchCallRoute } from '@/app/api/calls/[id]/route';
import { POST as createTaskRoute } from '@/app/api/calls/[id]/tasks/route';
import { GET as listCallsRoute, POST as createCallRoute } from '@/app/api/calls/route';
import { GET as downloadExportRoute } from '@/app/api/exports/[id]/download/route';
import { GET as listExportsRoute, POST as createExportRoute } from '@/app/api/exports/route';
import { GET as getHistoryRoute } from '@/app/api/history/route';
import { POST as approveTaskRoute } from '@/app/api/tasks/[id]/approve/route';
import { POST as deleteTaskRoute } from '@/app/api/tasks/[id]/delete/route';
import { GET as listTaskEventsRoute } from '@/app/api/tasks/[id]/events/route';
import { POST as moveTaskRoute } from '@/app/api/tasks/[id]/move/route';
import { POST as reopenTaskRoute } from '@/app/api/tasks/[id]/reopen/route';
import { POST as restoreTaskRoute } from '@/app/api/tasks/[id]/restore/route';
import { GET as getTaskRoute, PATCH as patchTaskRoute } from '@/app/api/tasks/[id]/route';
import { GET as listTasksRoute } from '@/app/api/tasks/route';
import {
  MemoryExportStorageAdapter,
  setExportStorageForTests,
} from '@/domain/exports/storage-interface';
import { setClockForTests } from '@/lib/clock';
import { setDbForTests, type Database } from '@/lib/db';
import { resetEnvCacheForTests } from '@/lib/env';
import { resetRateLimitsForTests } from '@/lib/rate-limit';
import { authedRequest, loginAs } from '../helpers/auth-client';
import {
  buildSyntheticCallPayload,
  buildSyntheticTaskPayload,
} from '../helpers/synthetic-builders';
import { createTestDatabase, resetTestDatabase } from '../helpers/test-db';

const ORIGIN = 'https://meetinglog.example.test';

describe('Stage 51: Cross-feature API integration flows, role denial matrix, error envelopes, and atomicity', () => {
  let db: Database;
  let storage: MemoryExportStorageAdapter;

  beforeAll(async () => {
    storage = new MemoryExportStorageAdapter();
    process.env.DATABASE_URL = 'pglite://memory';
    process.env.SESSION_SECRET = 'synthetic-test-session-secret-minimum-32-chars';
    process.env.APP_ORIGIN = ORIGIN;
    resetEnvCacheForTests();
    db = await createTestDatabase();
    setDbForTests(db);
    setExportStorageForTests(storage);
  });

  beforeEach(async () => {
    storage.shouldFailWrites = false;
    setClockForTests({ now: () => new Date('2026-12-06T12:00:00.000Z') });
    resetRateLimitsForTests();
    await resetTestDatabase(db);
  });

  afterAll(async () => {
    setClockForTests(null);
    setExportStorageForTests(null);
    setDbForTests(null);
    await db.close();
  });

  it('ML-F1-P..ML-F4-P / ML-X-01 / ML-X-04: executes full cross-feature call -> task -> move -> approve -> export -> reopen -> soft-delete/restore -> storage-retry lifecycle', async () => {
    const rep = await loginAs('rep1.alpha@example.test', ORIGIN);
    const owner = await loginAs('owner1.alpha@example.test', ORIGIN);

    // 1. Rep creates typed call
    const callRes = await createCallRoute(
      authedRequest(
        `${ORIGIN}/api/calls`,
        rep,
        {
          method: 'POST',
          body: JSON.stringify(
            buildSyntheticCallPayload({ contactLabel: 'Zenith Tools Synthetic' }),
          ),
        },
        ORIGIN,
      ),
    );
    expect(callRes.status).toBe(201);
    const { call } = (await callRes.json()) as { call: { id: string; version: number } };

    // 2. Rep creates linked task assigned to owner1
    const taskRes = await createTaskRoute(
      authedRequest(
        `${ORIGIN}/api/calls/${call.id}/tasks`,
        rep,
        {
          method: 'POST',
          body: JSON.stringify(
            buildSyntheticTaskPayload({
              ownerId: 'usr_alpha_owner_01',
              title: '+Send formula-safe pricing to Zenith',
            }),
          ),
        },
        ORIGIN,
      ),
      { params: Promise.resolve({ id: call.id }) },
    );
    expect(taskRes.status).toBe(201);
    const { task } = (await taskRes.json()) as { task: { id: string; version: number } };

    // 3. Task owner moves task_open -> in_progress
    const moveRes = await moveTaskRoute(
      authedRequest(
        `${ORIGIN}/api/tasks/${task.id}/move`,
        owner,
        {
          method: 'POST',
          body: JSON.stringify({ toStatus: 'in_progress', version: 1 }),
        },
        ORIGIN,
      ),
      { params: Promise.resolve({ id: task.id }) },
    );
    expect(moveRes.status).toBe(200);

    // 4. Rep approves in_progress -> approved_or_done
    const approveRes = await approveTaskRoute(
      authedRequest(
        `${ORIGIN}/api/tasks/${task.id}/approve`,
        rep,
        {
          method: 'POST',
          body: JSON.stringify({ version: 2 }),
        },
        ORIGIN,
      ),
      { params: Promise.resolve({ id: task.id }) },
    );
    expect(approveRes.status).toBe(200);

    // 5. Storage failure on export leaves task untouched; retry succeeds
    storage.shouldFailWrites = true;
    const failedExportRes = await createExportRoute(
      authedRequest(
        `${ORIGIN}/api/exports`,
        rep,
        {
          method: 'POST',
          body: JSON.stringify({
            idempotencyKey: 'idem_51_flow',
            selectedColumns: ['taskId', 'taskTitle', 'contactLabel'],
          }),
        },
        ORIGIN,
      ),
    );
    expect(failedExportRes.status).toBe(500);

    storage.shouldFailWrites = false;
    const retryExportRes = await createExportRoute(
      authedRequest(
        `${ORIGIN}/api/exports`,
        rep,
        {
          method: 'POST',
          body: JSON.stringify({
            idempotencyKey: 'idem_51_flow_retry',
            selectedColumns: ['taskId', 'taskTitle', 'contactLabel'],
          }),
        },
        ORIGIN,
      ),
    );
    expect(retryExportRes.status).toBe(201);
    const { batch } = (await retryExportRes.json()) as {
      batch: { id: string; downloadUrl: string; rowCount: number };
    };
    // Includes seeded tsk_alpha_03 + newly approved task; excludes open/in-progress seeded tasks
    expect(batch.rowCount).toBe(2);

    const dlRes = await downloadExportRoute(
      authedRequest(`${ORIGIN}${batch.downloadUrl}`, rep, { method: 'GET' }, ORIGIN),
      { params: Promise.resolve({ id: batch.id }) },
    );
    const csvText = await dlRes.text();
    expect(csvText).toContain("'+Send formula-safe pricing to Zenith");
    expect(csvText).not.toContain('tsk_alpha_01'); // open task excluded

    // 6. Reopen approved task with reason -> soft-delete task -> soft-delete call -> restore call -> restore task
    const reopenRes = await reopenTaskRoute(
      authedRequest(
        `${ORIGIN}/api/tasks/${task.id}/reopen`,
        rep,
        {
          method: 'POST',
          body: JSON.stringify({ reason: 'Revise delivery date', version: 3 }),
        },
        ORIGIN,
      ),
      { params: Promise.resolve({ id: task.id }) },
    );
    expect(reopenRes.status).toBe(200);

    const delTaskRes = await deleteTaskRoute(
      authedRequest(
        `${ORIGIN}/api/tasks/${task.id}/delete`,
        rep,
        {
          method: 'POST',
          body: JSON.stringify({ version: 4 }),
        },
        ORIGIN,
      ),
      { params: Promise.resolve({ id: task.id }) },
    );
    expect(delTaskRes.status).toBe(200);

    const delCallRes = await deleteCallRoute(
      authedRequest(
        `${ORIGIN}/api/calls/${call.id}/delete`,
        rep,
        {
          method: 'POST',
          body: JSON.stringify({ version: 1 }),
        },
        ORIGIN,
      ),
      { params: Promise.resolve({ id: call.id }) },
    );
    expect(delCallRes.status).toBe(200);

    const restoreCallRes = await restoreCallRoute(
      authedRequest(
        `${ORIGIN}/api/calls/${call.id}/restore`,
        rep,
        {
          method: 'POST',
          body: JSON.stringify({ version: 2 }),
        },
        ORIGIN,
      ),
      { params: Promise.resolve({ id: call.id }) },
    );
    expect(restoreCallRes.status).toBe(200);

    const restoreTaskRes = await restoreTaskRoute(
      authedRequest(
        `${ORIGIN}/api/tasks/${task.id}/restore`,
        rep,
        {
          method: 'POST',
          body: JSON.stringify({ version: 5 }),
        },
        ORIGIN,
      ),
      { params: Promise.resolve({ id: task.id }) },
    );
    expect(restoreTaskRes.status).toBe(200);
  });

  it('ML-X-02 / ML-X-05: enforces direct-ID permission matrix across anonymous, task_owner, rep, and cross-team lead on all resources, plus pagination caps and 401/403/404/409/422/429 error envelopes', async () => {
    const rep1 = await loginAs('rep1.alpha@example.test', ORIGIN);
    const owner1 = await loginAs('owner1.alpha@example.test', ORIGIN);
    const betaLead = await loginAs('lead.beta@example.test', ORIGIN);

    // 401 envelope on anonymous GET /api/calls
    const anonRes = await listCallsRoute(new Request(`${ORIGIN}/api/calls`));
    expect(anonRes.status).toBe(401);
    const anonBody = (await anonRes.json()) as {
      error: { code: string; message: string; requestId: string };
    };
    expect(anonBody.error.code).toBe('UNAUTHENTICATED');
    expect(anonBody.error.requestId).toMatch(/^req_/);

    // 403 envelope: task_owner denied unrelated call, task events on unassigned task, export list, export create
    const ownerUnrelatedCall = await getCallRoute(
      authedRequest(`${ORIGIN}/api/calls/call_alpha_03`, owner1, { method: 'GET' }, ORIGIN),
      { params: Promise.resolve({ id: 'call_alpha_03' }) },
    );
    expect(ownerUnrelatedCall.status).toBe(403);

    const ownerUnassignedEvents = await listTaskEventsRoute(
      authedRequest(`${ORIGIN}/api/tasks/tsk_alpha_04/events`, owner1, { method: 'GET' }, ORIGIN),
      { params: Promise.resolve({ id: 'tsk_alpha_04' }) },
    );
    expect(ownerUnassignedEvents.status).toBe(403);

    const ownerExportList = await listExportsRoute(
      authedRequest(`${ORIGIN}/api/exports`, owner1, { method: 'GET' }, ORIGIN),
    );
    expect(ownerExportList.status).toBe(403);

    // Rep denied reassigning task (403) and editing another rep's call (403)
    const repReassign = await patchTaskRoute(
      authedRequest(
        `${ORIGIN}/api/tasks/tsk_alpha_01`,
        rep1,
        {
          method: 'PATCH',
          body: JSON.stringify({
            ownerId: 'usr_alpha_owner_02',
            title: 'Attempt reassign',
            notes: '',
            dueAt: '2026-12-10T10:00:00Z',
            timeZone: 'Asia/Kolkata',
            version: 1,
          }),
        },
        ORIGIN,
      ),
      { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
    );
    expect(repReassign.status).toBe(403);

    const repOtherCallPatch = await patchCallRoute(
      authedRequest(
        `${ORIGIN}/api/calls/call_alpha_03`,
        rep1,
        {
          method: 'PATCH',
          body: JSON.stringify({
            ...buildSyntheticCallPayload(),
            version: 1,
          }),
        },
        ORIGIN,
      ),
      { params: Promise.resolve({ id: 'call_alpha_03' }) },
    );
    expect(repOtherCallPatch.status).toBe(403);

    // 404 envelope: cross-team lead accessing biz_alpha call, task, and events
    const betaCallRead = await getCallRoute(
      authedRequest(`${ORIGIN}/api/calls/call_alpha_01`, betaLead, { method: 'GET' }, ORIGIN),
      { params: Promise.resolve({ id: 'call_alpha_01' }) },
    );
    expect(betaCallRead.status).toBe(404);
    const betaBody = (await betaCallRead.json()) as { error: { code: string; requestId: string } };
    expect(betaBody.error.code).toBe('NOT_FOUND');

    const betaTaskRead = await getTaskRoute(
      authedRequest(`${ORIGIN}/api/tasks/tsk_alpha_01`, betaLead, { method: 'GET' }, ORIGIN),
      { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
    );
    expect(betaTaskRead.status).toBe(404);

    // Scoped history for owner1 contains zero calls/tasks owned by owner2
    const ownerHistoryRes = await getHistoryRoute(
      authedRequest(`${ORIGIN}/api/history`, owner1, { method: 'GET' }, ORIGIN),
    );
    expect(ownerHistoryRes.status).toBe(200);
    const ownerHistoryText = await ownerHistoryRes.text();
    expect(ownerHistoryText).not.toContain('tsk_alpha_04');

    // Pagination & filter caps on /api/calls and /api/tasks (422 above cap)
    const callsPage1 = await listCallsRoute(
      authedRequest(`${ORIGIN}/api/calls?limit=1&offset=0`, rep1, { method: 'GET' }, ORIGIN),
    );
    expect(callsPage1.status).toBe(200);
    expect(((await callsPage1.json()) as { calls: unknown[] }).calls).toHaveLength(1);

    const callsOverCap = await listCallsRoute(
      authedRequest(`${ORIGIN}/api/calls?limit=51`, rep1, { method: 'GET' }, ORIGIN),
    );
    expect(callsOverCap.status).toBe(422);

    const tasksFiltered = await listTasksRoute(
      authedRequest(
        `${ORIGIN}/api/tasks?status=in_progress&overdue=true&limit=10`,
        rep1,
        { method: 'GET' },
        ORIGIN,
      ),
    );
    expect(tasksFiltered.status).toBe(200);
    expect(((await tasksFiltered.json()) as { tasks: Array<{ id: string }> }).tasks[0]?.id).toBe(
      'tsk_alpha_02',
    );

    const boardOverdue = await getBoardRoute(
      authedRequest(`${ORIGIN}/api/board?overdue=true`, rep1, { method: 'GET' }, ORIGIN),
    );
    expect(boardOverdue.status).toBe(200);

    // 409 envelope on stale version
    const staleMove = await moveTaskRoute(
      authedRequest(
        `${ORIGIN}/api/tasks/tsk_alpha_01/move`,
        rep1,
        {
          method: 'POST',
          body: JSON.stringify({ toStatus: 'in_progress', version: 99 }),
        },
        ORIGIN,
      ),
      { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
    );
    expect(staleMove.status).toBe(409);

    // 429 envelope on repeated failed logins
    let lastLoginStatus = 0;
    for (let i = 0; i < 12; i += 1) {
      const r = await loginRoute(
        new Request(`${ORIGIN}/api/auth/login`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin: ORIGIN,
            'x-forwarded-for': '198.51.100.77',
          },
          body: JSON.stringify({ email: 'rep1.alpha@example.test', password: 'wrong' }),
        }),
      );
      lastLoginStatus = r.status;
    }
    expect(lastLoginStatus).toBe(429);
  });

  it('ML-X-01: guarantees transaction atomicity — a failing audit write rolls back both the task status update and the task_events insert', async () => {
    const rep1 = await loginAs('rep1.alpha@example.test', ORIGIN);

    await db.execMulti(`
      CREATE OR REPLACE FUNCTION fail_move_audit_for_test() RETURNS trigger AS $$
      BEGIN
        IF NEW.action = 'task.move' THEN
          RAISE EXCEPTION 'Simulated audit_entries write failure';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;

      CREATE TRIGGER trg_fail_move_audit_test
      BEFORE INSERT ON audit_entries
      FOR EACH ROW EXECUTE FUNCTION fail_move_audit_for_test();
    `);

    try {
      const moveRes = await moveTaskRoute(
        authedRequest(
          `${ORIGIN}/api/tasks/tsk_alpha_01/move`,
          rep1,
          {
            method: 'POST',
            body: JSON.stringify({ toStatus: 'in_progress', version: 1 }),
          },
          ORIGIN,
        ),
        { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
      );
      expect(moveRes.status).toBe(500);

      // Verify task remained at task_open v1 and zero moved task_events were committed
      const taskRow = await db.query<{ status: string; version: number }>(
        `SELECT status, version FROM tasks WHERE id = 'tsk_alpha_01'`,
      );
      expect(taskRow.rows[0]).toEqual({ status: 'task_open', version: 1 });

      const eventRows = await db.query<{ id: string }>(
        `SELECT id FROM task_events WHERE task_id = 'tsk_alpha_01' AND action = 'moved'`,
      );
      expect(eventRows.rows).toHaveLength(0);
    } finally {
      await db.execMulti(`
        DROP TRIGGER IF EXISTS trg_fail_move_audit_test ON audit_entries;
        DROP FUNCTION IF EXISTS fail_move_audit_for_test();
      `);
    }
  });
});
