import { performance } from 'node:perf_hooks';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as boardGet } from '@/app/api/board/route';
import { POST as callTasksPost } from '@/app/api/calls/[id]/tasks/route';
import { GET as callsGet, POST as callsPost } from '@/app/api/calls/route';
import { GET as exportsGet, POST as exportsPost } from '@/app/api/exports/route';
import { GET as historyGet } from '@/app/api/history/route';
import { POST as taskApprovePost } from '@/app/api/tasks/[id]/approve/route';
import { POST as taskMovePost } from '@/app/api/tasks/[id]/move/route';
import { wireDenialAudit } from '@/domain/audit/record-audit';
import {
  MemoryExportStorageAdapter,
  setExportStorageForTests,
} from '@/domain/exports/storage-interface';
import { setClockForTests } from '@/lib/clock';
import { setDbForTests, type Database } from '@/lib/db';
import { resetEnvCacheForTests } from '@/lib/env';
import { resetRateLimitsForTests } from '@/lib/rate-limit';
import { seedVolumeDatabase } from '../../scripts/seed-volume';
import { authedRequest, loginAs } from '../helpers/auth-client';
import { createTestDatabase } from '../helpers/test-db';

const TEST_ORIGIN = 'https://meetinglog.example.test';

function percentile(sortedMs: number[], p: number): number {
  if (sortedMs.length === 0) return 0;
  const idx = Math.min(sortedMs.length - 1, Math.ceil((p / 100) * sortedMs.length) - 1);
  return Number((sortedMs[Math.max(0, idx)] ?? 0).toFixed(2));
}

async function measureOp(
  db: Database,
  runs: number,
  fn: () => Promise<void>,
): Promise<{ p50Ms: number; p95Ms: number; maxQueries: number }> {
  const durations: number[] = [];
  let maxQueries = 0;

  for (let i = 0; i < runs; i += 1) {
    let queriesThisRun = 0;
    db.setQueryObserver(() => {
      queriesThisRun += 1;
    });
    const t0 = performance.now();
    try {
      await fn();
    } finally {
      db.setQueryObserver(null);
    }
    const elapsed = performance.now() - t0;
    durations.push(elapsed);
    if (queriesThisRun > maxQueries) {
      maxQueries = queriesThisRun;
    }
  }

  durations.sort((a, b) => a - b);
  return {
    p50Ms: percentile(durations, 50),
    p95Ms: percentile(durations, 95),
    maxQueries,
  };
}

async function explainAnalyze(db: Database, sql: string, params: unknown[]): Promise<string> {
  const res = await db.query<{ 'QUERY PLAN': string }>(
    `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT) ${sql}`,
    params,
  );
  return res.rows.map((r) => r['QUERY PLAN']).join('\n');
}

describe('Stage 57: Performance Smoke, N+1 Query-Count Guards & EXPLAIN ANALYZE at Default Volume', () => {
  let db: Database;
  let memoryStorage: MemoryExportStorageAdapter;

  beforeAll(async () => {
    process.env.DATABASE_URL = 'pglite://memory';
    process.env.SESSION_SECRET = 'test-session-secret-must-be-at-least-32-characters-long';
    process.env.APP_ORIGIN = TEST_ORIGIN;
    process.env.STORAGE_LOCAL_PATH = '/tmp/meetinglog-perf-exports';
    process.env.CSV_FORMULA_ESCAPE = 'true';
    resetEnvCacheForTests();
    wireDenialAudit();
    setClockForTests({ now: () => new Date('2026-12-06T12:00:00.000Z') });
    resetRateLimitsForTests();

    memoryStorage = new MemoryExportStorageAdapter();
    setExportStorageForTests(memoryStorage);

    db = await createTestDatabase();
    setDbForTests(db);
    const counts = await seedVolumeDatabase(db);
    expect(counts).toEqual({
      users: 8,
      calls: 2000,
      tasks: 6000,
      exports: 200,
    });
  }, 60_000);

  afterAll(async () => {
    setExportStorageForTests(null);
    setClockForTests(null);
    setDbForTests(null);
    await db.close();
  });

  it('meets latency and O(1) N+1 query-count budgets across reads, writes, and 2,000-row CSV export', async () => {
    const leadSession = await loginAs('lead.vol@example.test', TEST_ORIGIN);
    const repSession = await loginAs('rep1.vol@example.test', TEST_ORIGIN);
    const ownerSession = await loginAs('owner1.vol@example.test', TEST_ORIGIN);

    // 1. Calls list (team_lead over 2,000 calls, max page size limit=50)
    const callsLead = await measureOp(db, 10, async () => {
      const res = await callsGet(
        authedRequest(
          `${TEST_ORIGIN}/api/calls?limit=50`,
          leadSession,
          { method: 'GET' },
          TEST_ORIGIN,
        ),
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as { calls: unknown[] };
      expect(body.calls).toHaveLength(50);
    });
    expect(callsLead.maxQueries).toBeLessThanOrEqual(4);
    expect(callsLead.p95Ms).toBeLessThan(300);

    // 2. Board read model (team_lead over 6,000 tasks)
    const boardLead = await measureOp(db, 10, async () => {
      const res = await boardGet(
        authedRequest(`${TEST_ORIGIN}/api/board`, leadSession, { method: 'GET' }, TEST_ORIGIN),
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as { columns: Array<{ tasks: unknown[] }> };
      expect(body.columns).toHaveLength(3);
    });
    expect(boardLead.maxQueries).toBeLessThanOrEqual(4);
    expect(boardLead.p95Ms).toBeLessThan(350);

    // 3. Board read model (task_owner scoped over 6,000 tasks)
    const boardOwner = await measureOp(db, 10, async () => {
      const res = await boardGet(
        authedRequest(`${TEST_ORIGIN}/api/board`, ownerSession, { method: 'GET' }, TEST_ORIGIN),
      );
      expect(res.status).toBe(200);
    });
    expect(boardOwner.maxQueries).toBeLessThanOrEqual(4);
    expect(boardOwner.p95Ms).toBeLessThan(300);

    // 4. Write path: Call save + linked task create + move + approve
    let writeCounter = 0;
    const writePath = await measureOp(db, 5, async () => {
      writeCounter += 1;
      const cRes = await callsPost(
        authedRequest(
          `${TEST_ORIGIN}/api/calls`,
          repSession,
          {
            method: 'POST',
            body: JSON.stringify({
              contactLabel: `Perf Write Account ${writeCounter}`,
              participants: 'Rep, Perf Contact',
              calledAt: '2026-12-06T10:00:00.000Z',
              timeZone: 'Asia/Kolkata',
              notes: 'Latency smoke write verification.',
              outcome: 'Task created',
            }),
          },
          TEST_ORIGIN,
        ),
      );
      expect(cRes.status).toBe(201);
      const { call } = (await cRes.json()) as { call: { id: string } };

      const tRes = await callTasksPost(
        authedRequest(
          `${TEST_ORIGIN}/api/calls/${call.id}/tasks`,
          repSession,
          {
            method: 'POST',
            body: JSON.stringify({
              title: `Perf Follow-up ${writeCounter}`,
              notes: 'Benchmark task write',
              ownerId: 'usr_vol_owner_01',
              dueAt: '2026-12-18T12:00:00.000Z',
              timeZone: 'Asia/Kolkata',
            }),
          },
          TEST_ORIGIN,
        ),
        { params: Promise.resolve({ id: call.id }) },
      );
      expect(tRes.status).toBe(201);
      const { task } = (await tRes.json()) as { task: { id: string; version: number } };

      const mRes = await taskMovePost(
        authedRequest(
          `${TEST_ORIGIN}/api/tasks/${task.id}/move`,
          ownerSession,
          {
            method: 'POST',
            body: JSON.stringify({ toStatus: 'in_progress', version: task.version }),
          },
          TEST_ORIGIN,
        ),
        { params: Promise.resolve({ id: task.id }) },
      );
      expect(mRes.status).toBe(200);
      const { task: moved } = (await mRes.json()) as { task: { version: number } };

      const aRes = await taskApprovePost(
        authedRequest(
          `${TEST_ORIGIN}/api/tasks/${task.id}/approve`,
          leadSession,
          {
            method: 'POST',
            body: JSON.stringify({ version: moved.version }),
          },
          TEST_ORIGIN,
        ),
        { params: Promise.resolve({ id: task.id }) },
      );
      expect(aRes.status).toBe(200);
    });
    expect(writePath.p95Ms).toBeLessThan(400);

    // 5. Export generation across ~2,000 approved tasks
    let expCounter = 0;
    const exportGen = await measureOp(db, 5, async () => {
      expCounter += 1;
      const eRes = await exportsPost(
        authedRequest(
          `${TEST_ORIGIN}/api/exports`,
          leadSession,
          {
            method: 'POST',
            body: JSON.stringify({
              idempotencyKey: `perf_exp_key_${expCounter}`,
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
          },
          TEST_ORIGIN,
        ),
      );
      expect(eRes.status).toBe(201);
      const body = (await eRes.json()) as { batch: { status: string; rowCount: number } };
      expect(body.batch.status).toBe('completed');
      expect(body.batch.rowCount).toBeGreaterThanOrEqual(1980);
    });
    expect(exportGen.maxQueries).toBeLessThanOrEqual(10);
    expect(exportGen.p95Ms).toBeLessThan(1500);

    // 6. Export list over 205 batches
    const exportList = await measureOp(db, 10, async () => {
      const res = await exportsGet(
        authedRequest(`${TEST_ORIGIN}/api/exports`, leadSession, { method: 'GET' }, TEST_ORIGIN),
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as { batches: unknown[] };
      expect(body.batches).toHaveLength(100);
    });
    expect(exportList.maxQueries).toBeLessThanOrEqual(4);
    expect(exportList.p95Ms).toBeLessThan(250);

    // 7. Scoped history summary (team_lead over 2,000 calls / 6,000 tasks / 6,000 events)
    const historyLead = await measureOp(db, 10, async () => {
      const res = await historyGet(
        authedRequest(`${TEST_ORIGIN}/api/history`, leadSession, { method: 'GET' }, TEST_ORIGIN),
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        deletedCalls: unknown[];
        deletedTasks: unknown[];
        taskEvents: unknown[];
        auditEntries: unknown[];
      };
      expect(body.deletedCalls.length).toBeGreaterThan(0);
      expect(body.taskEvents).toHaveLength(100);
    });
    expect(historyLead.maxQueries).toBeLessThanOrEqual(10);
    expect(historyLead.p95Ms).toBeLessThan(350);

    process.stdout.write(
      `PERF_METRICS=${JSON.stringify({
        callsLead,
        boardLead,
        boardOwner,
        writePath,
        exportGen,
        exportList,
        historyLead,
      })}\n`,
    );
  });

  it('verifies index-backed EXPLAIN (ANALYZE, BUFFERS) query plans on hot read and export queries', async () => {
    const callsPlan = await explainAnalyze(
      db,
      `SELECT c.id, c.called_at
       FROM call_records c
       WHERE c.business_id = $1 AND c.deleted_at IS NULL
       ORDER BY c.called_at DESC, c.id ASC
       LIMIT 100`,
      ['biz_vol'],
    );
    expect(callsPlan).toMatch(/Index(?: Only)? Scan.*idx_calls_business_called_at/);

    const boardPlan = await explainAnalyze(
      db,
      `SELECT t.id, t.due_at, t.status
       FROM tasks t
       WHERE t.business_id = $1 AND t.deleted_at IS NULL
       ORDER BY t.due_at ASC, t.created_at ASC, t.id ASC
       LIMIT 500`,
      ['biz_vol'],
    );
    expect(boardPlan).toMatch(/Index(?: Only)? Scan.*idx_tasks_board_due/);

    const exportPlan = await explainAnalyze(
      db,
      `SELECT t.id, t.due_at, t.created_at
       FROM tasks t
       WHERE t.business_id = $1
         AND t.status = 'approved_or_done'
         AND t.due_at >= $2
         AND t.due_at <= $3
         AND t.deleted_at IS NULL
       ORDER BY t.due_at ASC, t.created_at ASC, t.id ASC`,
      ['biz_vol', '2026-09-01T00:00:00Z', '2026-09-30T23:59:59Z'],
    );
    expect(exportPlan).toMatch(/Index.*idx_tasks_board_hot/);

    const historyEventsPlan = await explainAnalyze(
      db,
      `SELECT e.id, e.created_at
       FROM task_events e
       WHERE e.business_id = $1
       ORDER BY e.created_at DESC, e.id DESC
       LIMIT 100`,
      ['biz_vol'],
    );
    expect(historyEventsPlan).toMatch(/Index(?: Only)? Scan.*idx_task_events_business_created/);

    process.stdout.write(
      `EXPLAIN_PLANS=${JSON.stringify({
        callsPlan,
        boardPlan,
        exportPlan,
        historyEventsPlan,
      })}\n`,
    );
  });
});
