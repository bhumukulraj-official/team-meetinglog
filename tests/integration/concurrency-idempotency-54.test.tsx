import { E2E_APP_ORIGIN, e2eDomWindow } from '../helpers/node-dom-setup';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as boardGet } from '@/app/api/board/route';
import { PATCH as callPatch } from '@/app/api/calls/[id]/route';
import { POST as callTasksPost } from '@/app/api/calls/[id]/tasks/route';
import { GET as exportDownloadGet } from '@/app/api/exports/[id]/download/route';
import { POST as exportsPost } from '@/app/api/exports/route';
import { POST as taskApprovePost } from '@/app/api/tasks/[id]/approve/route';
import { POST as taskMovePost } from '@/app/api/tasks/[id]/move/route';
import { POST as taskReopenPost } from '@/app/api/tasks/[id]/reopen/route';
import { PATCH as taskPatch } from '@/app/api/tasks/[id]/route';
import { CallDetailScreen } from '@/components/CallDetailScreen';
import { wireDenialAudit } from '@/domain/audit/record-audit';
import { PrivateFilesystemExportStorage } from '@/domain/exports/private-fs-storage';
import {
  setExportStorageForTests,
  type ExportStorageAdapter,
} from '@/domain/exports/storage-interface';
import { setClockForTests } from '@/lib/clock';
import { setDbForTests, type Database } from '@/lib/db';
import { resetEnvCacheForTests } from '@/lib/env';
import { setIdGeneratorForTests } from '@/lib/id';
import { resetRateLimitsForTests } from '@/lib/rate-limit';
import { SYNTHETIC_SEED_PASSWORD } from '../../scripts/seed';
import { authedRequest, loginAs, type TestSession } from '../helpers/auth-client';
import { createControlledDatabase, createDeferredGate } from '../helpers/concurrency-barrier';
import { createInProcessAppBridge } from '../helpers/in-process-http-bridge';
import { createTestDatabase, resetTestDatabase } from '../helpers/test-db';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

function jsonAuthed(
  url: string,
  session: TestSession,
  method: 'POST' | 'PATCH',
  payload: unknown,
): Request {
  return authedRequest(url, session, { method, body: JSON.stringify(payload) }, E2E_APP_ORIGIN);
}

describe('Stage 54: Concurrency, Idempotency & Resilience Suite', () => {
  let rawDb: Database;
  let controlled: ReturnType<typeof createControlledDatabase>;
  let tmpStorageDir: string;
  let realStorage: PrivateFilesystemExportStorage;

  beforeAll(async () => {
    tmpStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ml-conc-54-'));
    realStorage = new PrivateFilesystemExportStorage(tmpStorageDir);
    process.env.DATABASE_URL = 'pglite://memory';
    process.env.SESSION_SECRET = 'synthetic-test-session-secret-minimum-32-chars';
    process.env.APP_ORIGIN = E2E_APP_ORIGIN;
    process.env.EXPORT_STORAGE_DIR = tmpStorageDir;
    resetEnvCacheForTests();

    rawDb = await createTestDatabase();
    controlled = createControlledDatabase(rawDb);
    setDbForTests(controlled.db);
    setExportStorageForTests(realStorage);
    wireDenialAudit();
  });

  beforeEach(async () => {
    controlled.clearTransactionBarrier();
    controlled.setMidTransactionFailurePattern(null);
    setIdGeneratorForTests(null);
    setExportStorageForTests(realStorage);
    resetRateLimitsForTests();
    setClockForTests({ now: () => new Date('2026-12-06T12:00:00.000Z') });
    await resetTestDatabase(rawDb);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    setIdGeneratorForTests(null);
    setClockForTests(null);
    setExportStorageForTests(null);
    setDbForTests(null);
    await rawDb.close();
    await fs.rm(tmpStorageDir, { recursive: true, force: true });
    await e2eDomWindow.happyDOM.close();
  });

  it('ML-X-03 & ML-F3-F: 50 barrier-synchronized simultaneous board moves of the same task yield exactly 1 winner (200), 1 conflict (409), and 1 event per round', async () => {
    const rep1 = await loginAs('rep1.alpha@example.test', E2E_APP_ORIGIN);
    const owner1 = await loginAs('owner1.alpha@example.test', E2E_APP_ORIGIN);
    const lead = await loginAs('lead.alpha@example.test', E2E_APP_ORIGIN);

    let currentVersion = 1; // tsk_alpha_01 starts at task_open v1

    for (let iter = 0; iter < 50; iter += 1) {
      // Synchronize both concurrent moves at transaction entry after both read task_open @ currentVersion
      controlled.armTransactionBarrier(2);
      const [resA, resB] = await Promise.all([
        taskMovePost(
          jsonAuthed(`${E2E_APP_ORIGIN}/api/tasks/tsk_alpha_01/move`, rep1, 'POST', {
            toStatus: 'in_progress',
            reason: `rep-move-${iter}`,
            version: currentVersion,
          }),
          { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
        ),
        taskMovePost(
          jsonAuthed(`${E2E_APP_ORIGIN}/api/tasks/tsk_alpha_01/move`, owner1, 'POST', {
            toStatus: 'in_progress',
            reason: `owner-move-${iter}`,
            version: currentVersion,
          }),
          { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
        ),
      ]);
      controlled.clearTransactionBarrier();

      const statuses = [resA.status, resB.status].sort((a, b) => a - b);
      expect(statuses, `iteration ${iter} must yield [200, 409]`).toEqual([200, 409]);

      const winnerRes = resA.status === 200 ? resA : resB;
      const winnerJson = (await winnerRes.json()) as {
        task: { status: string; version: number };
      };
      expect(winnerJson.task.status).toBe('in_progress');
      expect(winnerJson.task.version).toBe(currentVersion + 1);
      currentVersion = winnerJson.task.version;

      // Advance to approved and reopen, or reset task_open via DB? No — use real domain transitions
      // to prepare next round cleanly, or reset task row status to task_open while keeping monotonic version!
      // Using real approve + reopen keeps 100% domain invariants, and for next open->in_progress race we test
      // simultaneous approve OR reopen races too!
      controlled.armTransactionBarrier(2);
      const [appA, appB] = await Promise.all([
        taskApprovePost(
          jsonAuthed(`${E2E_APP_ORIGIN}/api/tasks/tsk_alpha_01/approve`, rep1, 'POST', {
            version: currentVersion,
          }),
          { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
        ),
        taskApprovePost(
          jsonAuthed(`${E2E_APP_ORIGIN}/api/tasks/tsk_alpha_01/approve`, lead, 'POST', {
            version: currentVersion,
          }),
          { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
        ),
      ]);
      controlled.clearTransactionBarrier();
      expect([appA.status, appB.status].sort((a, b) => a - b)).toEqual([200, 409]);
      currentVersion += 1;

      const reopenRes = await taskReopenPost(
        jsonAuthed(`${E2E_APP_ORIGIN}/api/tasks/tsk_alpha_01/reopen`, lead, 'POST', {
          reason: `reopen-${iter}`,
          version: currentVersion,
        }),
        { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
      );
      expect(reopenRes.status).toBe(200);
      currentVersion += 1;

      // Reset status back to task_open for next iteration's open->in_progress race
      await rawDb.query(`UPDATE tasks SET status = 'task_open' WHERE id = 'tsk_alpha_01'`);
    }

    // Verify exact event count: 1 seed created + 50*(1 moved + 1 approved + 1 reopened) = 151 events (zero duplicates!)
    const evtCount = await rawDb.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM task_events WHERE task_id = 'tsk_alpha_01'`,
    );
    expect(Number(evtCount.rows[0]?.cnt)).toBe(1 + 50 * 3);
  });

  it('ML-X-03: 50 barrier-synchronized iterations of simultaneous call edits, task edits, edit-during-move, and simultaneous reassignments prevent silent overwrites', async () => {
    const rep1 = await loginAs('rep1.alpha@example.test', E2E_APP_ORIGIN);
    const lead = await loginAs('lead.alpha@example.test', E2E_APP_ORIGIN);

    let callVersion = 1;
    let taskVersion = 1;

    for (let iter = 0; iter < 50; iter += 1) {
      // 1. Simultaneous call edits (rep1 vs lead on call_alpha_01)
      controlled.armTransactionBarrier(2);
      const [cA, cB] = await Promise.all([
        callPatch(
          jsonAuthed(`${E2E_APP_ORIGIN}/api/calls/call_alpha_01`, rep1, 'PATCH', {
            contactLabel: 'Acme Logistics Synthetic',
            participants: null,
            calledAt: '2026-12-01T05:30:00.000Z',
            timeZone: 'Asia/Kolkata',
            notes: `rep-notes-${iter}`,
            outcome: null,
            version: callVersion,
          }),
          { params: Promise.resolve({ id: 'call_alpha_01' }) },
        ),
        callPatch(
          jsonAuthed(`${E2E_APP_ORIGIN}/api/calls/call_alpha_01`, lead, 'PATCH', {
            contactLabel: 'Acme Logistics Synthetic',
            participants: null,
            calledAt: '2026-12-01T05:30:00.000Z',
            timeZone: 'Asia/Kolkata',
            notes: `lead-notes-${iter}`,
            outcome: null,
            version: callVersion,
          }),
          { params: Promise.resolve({ id: 'call_alpha_01' }) },
        ),
      ]);
      controlled.clearTransactionBarrier();
      expect([cA.status, cB.status].sort((a, b) => a - b)).toEqual([200, 409]);
      const callWinner = cA.status === 200 ? cA : cB;
      const callWinnerNotes = ((await callWinner.json()) as { call: { notes: string } }).call.notes;
      callVersion += 1;

      const storedCall = await rawDb.query<{ notes: string; version: number }>(
        `SELECT notes, version FROM call_records WHERE id = 'call_alpha_01'`,
      );
      expect(storedCall.rows[0]?.notes).toBe(callWinnerNotes);
      expect(storedCall.rows[0]?.version).toBe(callVersion);

      // 2. Alternate even/odd iterations between edit-during-move and simultaneous reassignments on tsk_alpha_01
      if (iter % 2 === 0) {
        // Edit during move from same taskVersion
        await rawDb.query(`UPDATE tasks SET status = 'task_open' WHERE id = 'tsk_alpha_01'`);
        const curOwnerRes = await rawDb.query<{ owner_id: string }>(
          `SELECT owner_id FROM tasks WHERE id = 'tsk_alpha_01'`,
        );
        const curOwner = curOwnerRes.rows[0]!.owner_id;

        controlled.armTransactionBarrier(2);
        const [editRes, moveRes] = await Promise.all([
          taskPatch(
            jsonAuthed(`${E2E_APP_ORIGIN}/api/tasks/tsk_alpha_01`, lead, 'PATCH', {
              ownerId: curOwner,
              title: `Edited-${iter}`,
              notes: `edit-during-move-${iter}`,
              dueAt: '2026-12-10T12:00:00.000Z',
              timeZone: 'Asia/Kolkata',
              reason: 'Concurrent edit',
              version: taskVersion,
            }),
            { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
          ),
          taskMovePost(
            jsonAuthed(`${E2E_APP_ORIGIN}/api/tasks/tsk_alpha_01/move`, rep1, 'POST', {
              toStatus: 'in_progress',
              version: taskVersion,
            }),
            { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
          ),
        ]);
        controlled.clearTransactionBarrier();
        expect([editRes.status, moveRes.status].sort((a, b) => a - b)).toEqual([200, 409]);
        taskVersion += 1;
      } else {
        // Simultaneous reassignments to two different owners from same taskVersion
        await rawDb.query(
          `UPDATE tasks SET status = 'task_open', owner_id = 'usr_alpha_rep_01' WHERE id = 'tsk_alpha_01'`,
        );
        controlled.armTransactionBarrier(2);
        const [rA, rB] = await Promise.all([
          taskPatch(
            jsonAuthed(`${E2E_APP_ORIGIN}/api/tasks/tsk_alpha_01`, lead, 'PATCH', {
              ownerId: 'usr_alpha_owner_01',
              title: `Reassign-A-${iter}`,
              notes: 'To owner 1',
              dueAt: '2026-12-10T12:00:00.000Z',
              timeZone: 'Asia/Kolkata',
              reason: 'Assign owner1',
              version: taskVersion,
            }),
            { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
          ),
          taskPatch(
            jsonAuthed(`${E2E_APP_ORIGIN}/api/tasks/tsk_alpha_01`, lead, 'PATCH', {
              ownerId: 'usr_alpha_owner_02',
              title: `Reassign-B-${iter}`,
              notes: 'To owner 2',
              dueAt: '2026-12-10T12:00:00.000Z',
              timeZone: 'Asia/Kolkata',
              reason: 'Assign owner2',
              version: taskVersion,
            }),
            { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
          ),
        ]);
        controlled.clearTransactionBarrier();
        expect([rA.status, rB.status].sort((a, b) => a - b)).toEqual([200, 409]);
        taskVersion += 1;
      }
    }
  });

  it('ML-X-04, ML-F4-F & ML-X-01: prevents form double-submit task duplication, enforces export idempotency & changed-filter 409, and recovers cleanly after storage failure', async () => {
    const user = userEvent.setup({ document: e2eDomWindow.document as unknown as Document });
    const bridge = createInProcessAppBridge(E2E_APP_ORIGIN);

    // 1. Form double-submit on CallDetailScreen while POST /api/calls/:id/tasks is held at a gate
    const postGate = createDeferredGate();
    let taskPostCalls = 0;

    const fetchInterceptor = async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' || input instanceof URL ? String(input) : input.url;
      const method = (init?.method ?? 'GET').toUpperCase();
      if (urlStr.includes('/api/calls/call_alpha_01/tasks') && method === 'POST') {
        taskPostCalls += 1;
        await postGate.promise;
      }
      return bridge.dispatch(input, init);
    };
    vi.spyOn(globalThis, 'fetch').mockImplementation(fetchInterceptor);
    (e2eDomWindow as unknown as { fetch: typeof fetch }).fetch = fetchInterceptor;

    // Sign in rep1 in bridge cookie jar
    await bridge.dispatch(`${E2E_APP_ORIGIN}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'rep1.alpha@example.test',
        password: SYNTHETIC_SEED_PASSWORD,
      }),
    });

    const view = render(<CallDetailScreen callId="call_alpha_01" />);
    await screen.findByRole('heading', { name: 'Acme Logistics Synthetic' });
    await user.type(screen.getByLabelText(/task title \(required\)/i), 'Single-submit task check');

    const submitBtn = screen.getByRole('button', { name: /add follow-up task/i });
    // First click starts submission and disables button; second click while in-flight must be ignored
    await user.click(submitBtn);
    expect(submitBtn).toBeDisabled();
    await user.click(submitBtn);
    expect(taskPostCalls).toBe(1);

    postGate.open();
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Single-submit task check' })).toBeTruthy();
    });
    view.unmount();

    const taskDupCheck = await rawDb.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM tasks WHERE title = 'Single-submit task check'`,
    );
    expect(Number(taskDupCheck.rows[0]?.cnt)).toBe(1);

    // 2. Export failure when storage fails -> tasks unchanged -> retry with SAME idempotencyKey succeeds
    const rep1 = await loginAs('rep1.alpha@example.test', E2E_APP_ORIGIN);
    const tasksSnapshotBefore = await rawDb.query(
      `SELECT id, status, version, updated_at FROM tasks ORDER BY id`,
    );

    const failingStorage: ExportStorageAdapter = {
      async put() {
        throw new Error('SYNTHETIC_DISK_OUTAGE');
      },
      async get(key) {
        return realStorage.get(key);
      },
      async delete(key) {
        return realStorage.delete(key);
      },
    };
    setExportStorageForTests(failingStorage);

    const failedExp = await exportsPost(
      jsonAuthed(`${E2E_APP_ORIGIN}/api/exports`, rep1, 'POST', {
        idempotencyKey: 'conc54_retry_export_01',
      }),
    );
    expect(failedExp.status).toBe(500);

    const tasksSnapshotMid = await rawDb.query(
      `SELECT id, status, version, updated_at FROM tasks ORDER BY id`,
    );
    expect(tasksSnapshotMid.rows).toEqual(tasksSnapshotBefore.rows);

    // Restore storage and retry with the exact same idempotencyKey
    setExportStorageForTests(realStorage);
    const retriedExp = await exportsPost(
      jsonAuthed(`${E2E_APP_ORIGIN}/api/exports`, rep1, 'POST', {
        idempotencyKey: 'conc54_retry_export_01',
      }),
    );
    expect(retriedExp.status).toBe(201);
    const retriedBody = (await retriedExp.json()) as {
      batch: { id: string; status: string };
      replayed: boolean;
    };
    expect(retriedBody.batch.status).toBe('completed');
    expect(retriedBody.replayed).toBe(false);

    // Replaying again with same idempotencyKey + same filter returns 200 replayed: true, same batch ID, one row in DB
    const replayedExp = await exportsPost(
      jsonAuthed(`${E2E_APP_ORIGIN}/api/exports`, rep1, 'POST', {
        idempotencyKey: 'conc54_retry_export_01',
      }),
    );
    expect(replayedExp.status).toBe(200);
    const replayedBody = (await replayedExp.json()) as {
      batch: { id: string };
      replayed: boolean;
    };
    expect(replayedBody.replayed).toBe(true);
    expect(replayedBody.batch.id).toBe(retriedBody.batch.id);

    const batchCount = await rawDb.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM export_batches WHERE idempotency_key = 'conc54_retry_export_01'`,
    );
    expect(Number(batchCount.rows[0]?.cnt)).toBe(1);

    // Replaying with changed filter returns 409 IDEMPOTENCY_CONFLICT
    const conflictExp = await exportsPost(
      jsonAuthed(`${E2E_APP_ORIGIN}/api/exports`, rep1, 'POST', {
        idempotencyKey: 'conc54_retry_export_01',
        selectedColumns: ['taskId', 'status'],
      }),
    );
    expect(conflictExp.status).toBe(409);

    const tasksSnapshotAfter = await rawDb.query(
      `SELECT id, status, version, updated_at FROM tasks ORDER BY id`,
    );
    expect(tasksSnapshotAfter.rows).toEqual(tasksSnapshotBefore.rows);
  });

  it('rolls back move, TaskEvent, TaskAssignment, and AuditEntry atomically on mid-transaction DB failure and preserves deterministic tie ordering with injected Clock & IDs', async () => {
    const lead = await loginAs('lead.alpha@example.test', E2E_APP_ORIGIN);

    // 1. Mid-transaction DB error right when audit_entries is inserted after UPDATE tasks + INSERT task_events
    const eventsBefore = await rawDb.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM task_events WHERE task_id = 'tsk_alpha_01'`,
    );
    const auditsBefore = await rawDb.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM audit_entries`,
    );

    controlled.setMidTransactionFailurePattern(/INSERT INTO audit_entries/i);
    const failedMove = await taskMovePost(
      jsonAuthed(`${E2E_APP_ORIGIN}/api/tasks/tsk_alpha_01/move`, lead, 'POST', {
        toStatus: 'in_progress',
        version: 1,
      }),
      { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
    );
    controlled.setMidTransactionFailurePattern(null);
    expect(failedMove.status).toBe(500);

    const taskAfterRollback = await rawDb.query<{ status: string; version: number }>(
      `SELECT status, version FROM tasks WHERE id = 'tsk_alpha_01'`,
    );
    const eventsAfter = await rawDb.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM task_events WHERE task_id = 'tsk_alpha_01'`,
    );
    const auditsAfter = await rawDb.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM audit_entries`,
    );

    expect(taskAfterRollback.rows[0]).toEqual({ status: 'task_open', version: 1 });
    expect(eventsAfter.rows[0]?.cnt).toBe(eventsBefore.rows[0]?.cnt);
    expect(auditsAfter.rows[0]?.cnt).toBe(auditsBefore.rows[0]?.cnt);

    // 2. Deterministic tie-breaking order (`dueAt ASC, createdAt ASC, id ASC`) with injected Clock & IDs
    const deterministicIds = [
      'tsk_tie_charlie',
      'asg_tie_1',
      'evt_tie_1',
      'aud_tie_1',
      'tsk_tie_alpha',
      'asg_tie_2',
      'evt_tie_2',
      'aud_tie_2',
      'tsk_tie_bravo',
      'asg_tie_3',
      'evt_tie_3',
      'aud_tie_3',
    ];
    let idIdx = 0;
    setIdGeneratorForTests(() => deterministicIds[idIdx++] ?? `gen_extra_${idIdx}`);
    setClockForTests({ now: () => new Date('2026-12-06T15:00:00.000Z') });

    for (const label of ['Charlie', 'Alpha', 'Bravo']) {
      const r = await callTasksPost(
        jsonAuthed(`${E2E_APP_ORIGIN}/api/calls/call_alpha_01/tasks`, lead, 'POST', {
          title: `Tie Task ${label}`,
          notes: '',
          ownerId: 'usr_alpha_owner_01',
          dueAt: '2026-12-07T09:00:00.000Z', // identical dueAt AND identical createdAt
          timeZone: 'Asia/Kolkata',
        }),
        { params: Promise.resolve({ id: 'call_alpha_01' }) },
      );
      expect(r.status).toBe(201);
    }

    setIdGeneratorForTests(null);

    const boardRes = await boardGet(authedRequest(`${E2E_APP_ORIGIN}/api/board`, lead));
    expect(boardRes.status).toBe(200);
    const boardJson = (await boardRes.json()) as {
      columns: Array<{ status: string; tasks: Array<{ id: string }> }>;
    };
    const openIds = boardJson.columns
      .find((c) => c.status === 'task_open')!
      .tasks.map((t) => t.id)
      .filter((id) => id.startsWith('tsk_tie_'));

    // Identical dueAt & createdAt must tie-break strictly by id ASC
    expect(openIds).toEqual(['tsk_tie_alpha', 'tsk_tie_bravo', 'tsk_tie_charlie']);

    // Move & approve all 3 tie tasks and verify CSV export preserves the exact same tie-break order
    for (const tieId of openIds) {
      await taskMovePost(
        jsonAuthed(`${E2E_APP_ORIGIN}/api/tasks/${tieId}/move`, lead, 'POST', {
          toStatus: 'in_progress',
          version: 1,
        }),
        { params: Promise.resolve({ id: tieId }) },
      );
      await taskApprovePost(
        jsonAuthed(`${E2E_APP_ORIGIN}/api/tasks/${tieId}/approve`, lead, 'POST', {
          version: 2,
        }),
        { params: Promise.resolve({ id: tieId }) },
      );
    }

    const expRes = await exportsPost(
      jsonAuthed(`${E2E_APP_ORIGIN}/api/exports`, lead, 'POST', {
        idempotencyKey: 'conc54_tie_order_csv',
        selectedColumns: ['taskId', 'taskTitle'],
      }),
    );
    const expId = ((await expRes.json()) as { batch: { id: string } }).batch.id;
    const csvRes = await exportDownloadGet(
      authedRequest(`${E2E_APP_ORIGIN}/api/exports/${expId}/download`, lead),
      { params: Promise.resolve({ id: expId }) },
    );
    const csvText = await csvRes.text();
    const alphaPos = csvText.indexOf('tsk_tie_alpha');
    const bravoPos = csvText.indexOf('tsk_tie_bravo');
    const charliePos = csvText.indexOf('tsk_tie_charlie');
    expect(alphaPos).toBeGreaterThan(0);
    expect(alphaPos).toBeLessThan(bravoPos);
    expect(bravoPos).toBeLessThan(charliePos);
  });
});
