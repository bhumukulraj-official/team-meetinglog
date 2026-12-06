import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GET as getBoardRoute } from '@/app/api/board/route';
import { POST as approveTaskRoute } from '@/app/api/tasks/[id]/approve/route';
import { GET as getTaskEventsRoute } from '@/app/api/tasks/[id]/events/route';
import { POST as moveTaskRoute } from '@/app/api/tasks/[id]/move/route';
import { POST as reopenTaskRoute } from '@/app/api/tasks/[id]/reopen/route';
import { setDbForTests, type Database } from '@/lib/db';
import { resetEnvCacheForTests } from '@/lib/env';
import { resetRateLimitsForTests } from '@/lib/rate-limit';
import { authedRequest, loginAs } from '../helpers/auth-client';
import { createTestDatabase, resetTestDatabase } from '../helpers/test-db';

const ORIGIN = 'https://meetinglog.example.test';

describe('Feature F3: Internal board transitions, optimistic concurrency, and permissions (ML-F3-P, ML-F3-F)', () => {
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

  it('ML-F3-P: moves task through Open -> In Progress -> Approved / Done and reopens with reason, incrementing version and appending TaskEvents', async () => {
    const owner1 = await loginAs('owner1.alpha@example.test', ORIGIN);
    const lead = await loginAs('lead.alpha@example.test', ORIGIN);

    // 1. Task owner moves assigned tsk_alpha_01 from task_open (v1) -> in_progress (v2)
    const moveRes = await moveTaskRoute(
      authedRequest(`${ORIGIN}/api/tasks/tsk_alpha_01/move`, owner1, {
        method: 'POST',
        body: JSON.stringify({
          toStatus: 'in_progress',
          reason: 'Started drafting scope summary',
          version: 1,
        }),
      }),
      { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
    );
    expect(moveRes.status).toBe(200);
    const movedBody = (await moveRes.json()) as {
      task: { status: string; version: number };
    };
    expect(movedBody.task.status).toBe('in_progress');
    expect(movedBody.task.version).toBe(2);

    // 2. Team lead approves tsk_alpha_01 from in_progress (v2) -> approved_or_done (v3)
    const approveRes = await approveTaskRoute(
      authedRequest(`${ORIGIN}/api/tasks/tsk_alpha_01/approve`, lead, {
        method: 'POST',
        body: JSON.stringify({
          reason: 'Reviewed and verified against call notes',
          version: 2,
        }),
      }),
      { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
    );
    expect(approveRes.status).toBe(200);
    const approvedBody = (await approveRes.json()) as {
      task: {
        status: string;
        version: number;
        approvedById: string | null;
        approvedAt: string | null;
      };
    };
    expect(approvedBody.task.status).toBe('approved_or_done');
    expect(approvedBody.task.version).toBe(3);
    expect(approvedBody.task.approvedById).toBe('usr_alpha_lead_01');
    expect(approvedBody.task.approvedAt).toBeTruthy();

    // 3. Reopen tsk_alpha_01 from approved_or_done (v3) -> in_progress (v4) with mandatory reason
    const reopenRes = await reopenTaskRoute(
      authedRequest(`${ORIGIN}/api/tasks/tsk_alpha_01/reopen`, lead, {
        method: 'POST',
        body: JSON.stringify({
          reason: 'Client requested revised payment milestone',
          version: 3,
        }),
      }),
      { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
    );
    expect(reopenRes.status).toBe(200);
    const reopenedBody = (await reopenRes.json()) as {
      task: { status: string; version: number; approvedAt: string | null };
    };
    expect(reopenedBody.task.status).toBe('in_progress');
    expect(reopenedBody.task.version).toBe(4);
    expect(reopenedBody.task.approvedAt).toBeNull();

    // 4. Verify append-only TaskEvent history preserves full lifecycle
    const eventsRes = await getTaskEventsRoute(
      authedRequest(`${ORIGIN}/api/tasks/tsk_alpha_01/events`, lead),
      { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
    );
    expect(eventsRes.status).toBe(200);
    const eventsBody = (await eventsRes.json()) as {
      events: Array<{
        action: string;
        fromState: string | null;
        toState: string;
        reason: string | null;
      }>;
    };
    expect(eventsBody.events.map((e) => e.action)).toEqual([
      'created',
      'moved',
      'approved',
      'reopened',
    ]);

    // 5. Board read model groups tasks into configured columns with deterministic ordering
    const boardRes = await getBoardRoute(authedRequest(`${ORIGIN}/api/board`, lead));
    expect(boardRes.status).toBe(200);
    const boardBody = (await boardRes.json()) as {
      columns: Array<{
        status: string;
        name: string;
        tasks: Array<{ id: string; dueAt: string }>;
      }>;
    };
    expect(boardBody.columns.map((c) => c.status)).toEqual([
      'task_open',
      'in_progress',
      'approved_or_done',
    ]);
    const inProgressCol = boardBody.columns.find((c) => c.status === 'in_progress')!;
    // tsk_alpha_02 due 2026-12-04 comes before tsk_alpha_01 due 2026-12-10
    expect(inProgressCol.tasks.map((t) => t.id)).toEqual(['tsk_alpha_02', 'tsk_alpha_01']);
  });

  it('ML-F3-F: rejects illegal transitions, missing reopen reason, stale version (409), unassigned task_owner moves, anonymous, and cross-team IDs', async () => {
    const owner1 = await loginAs('owner1.alpha@example.test', ORIGIN);
    const lead = await loginAs('lead.alpha@example.test', ORIGIN);

    // Anonymous denied -> 401
    const anonBoard = await getBoardRoute(new Request(`${ORIGIN}/api/board`));
    expect(anonBoard.status).toBe(401);

    // Illegal transition task_open -> approved_or_done -> 422 INVALID_TRANSITION, stays task_open
    const skipRes = await moveTaskRoute(
      authedRequest(`${ORIGIN}/api/tasks/tsk_alpha_01/move`, lead, {
        method: 'POST',
        body: JSON.stringify({
          toStatus: 'approved_or_done',
          version: 1,
        }),
      }),
      { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
    );
    expect(skipRes.status).toBe(422);

    // Reopen without reason -> 422
    const reopenNoReason = await reopenTaskRoute(
      authedRequest(`${ORIGIN}/api/tasks/tsk_alpha_03/reopen`, lead, {
        method: 'POST',
        body: JSON.stringify({
          reason: '   ',
          version: 3,
        }),
      }),
      { params: Promise.resolve({ id: 'tsk_alpha_03' }) },
    );
    expect(reopenNoReason.status).toBe(422);

    // Stale version on move -> 409 STALE_VERSION; prior column preserved
    const staleRes = await moveTaskRoute(
      authedRequest(`${ORIGIN}/api/tasks/tsk_alpha_02/move`, lead, {
        method: 'POST',
        body: JSON.stringify({
          toStatus: 'approved_or_done',
          version: 1, // actual version is 2
        }),
      }),
      { params: Promise.resolve({ id: 'tsk_alpha_02' }) },
    );
    expect(staleRes.status).toBe(409);

    // Task owner 1 cannot move unassigned task tsk_alpha_04 (owned by owner2) -> 403
    const unassignedMove = await moveTaskRoute(
      authedRequest(`${ORIGIN}/api/tasks/tsk_alpha_04/move`, owner1, {
        method: 'POST',
        body: JSON.stringify({
          toStatus: 'in_progress',
          version: 1,
        }),
      }),
      { params: Promise.resolve({ id: 'tsk_alpha_04' }) },
    );
    expect(unassignedMove.status).toBe(403);

    // Task owner 1 cannot approve even their own task tsk_alpha_02 -> 403
    const ownerApprove = await approveTaskRoute(
      authedRequest(`${ORIGIN}/api/tasks/tsk_alpha_02/approve`, owner1, {
        method: 'POST',
        body: JSON.stringify({
          version: 2,
        }),
      }),
      { params: Promise.resolve({ id: 'tsk_alpha_02' }) },
    );
    expect(ownerApprove.status).toBe(403);

    // Cross-team task ID returns 404
    const crossTeamMove = await moveTaskRoute(
      authedRequest(`${ORIGIN}/api/tasks/tsk_beta_01/move`, lead, {
        method: 'POST',
        body: JSON.stringify({
          toStatus: 'in_progress',
          reason: 'Cross team',
          version: 2,
        }),
      }),
      { params: Promise.resolve({ id: 'tsk_beta_01' }) },
    );
    expect(crossTeamMove.status).toBe(404);
  });
});
