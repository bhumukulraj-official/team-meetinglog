import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GET as getCallRoute } from '@/app/api/calls/[id]/route';
import {
  GET as listCallTasksRoute,
  POST as createCallTaskRoute,
} from '@/app/api/calls/[id]/tasks/route';
import { GET as getTaskRoute, PATCH as patchTaskRoute } from '@/app/api/tasks/[id]/route';
import { GET as listTasksRoute } from '@/app/api/tasks/route';
import { setClockForTests } from '@/lib/clock';
import { setDbForTests, type Database } from '@/lib/db';
import { resetEnvCacheForTests } from '@/lib/env';
import { resetRateLimitsForTests } from '@/lib/rate-limit';
import { deactivateUser } from '../../scripts/provision';
import { authedRequest, loginAs } from '../helpers/auth-client';
import { createTestDatabase, resetTestDatabase } from '../helpers/test-db';

const ORIGIN = 'https://meetinglog.example.test';

describe('Feature F2: Tasks linked to calls API & service integration (ML-F2-P, ML-F2-F)', () => {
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
    setClockForTests(null);
    await resetTestDatabase(db);
  });

  afterAll(async () => {
    setClockForTests(null);
    setDbForTests(null);
    await db.close();
  });

  it('ML-F2-P: creates linked task with assignment & event history, supports team-lead reassignment with version check, and computes overdue state', async () => {
    setClockForTests({ now: () => new Date('2026-12-06T12:00:00.000Z') });
    const rep = await loginAs('rep1.alpha@example.test', ORIGIN);
    const lead = await loginAs('lead.alpha@example.test', ORIGIN);

    // Rep creates task on own call_alpha_02 assigned to owner2 (who initially had no task on call_alpha_02)
    const createRes = await createCallTaskRoute(
      authedRequest(`${ORIGIN}/api/calls/call_alpha_02/tasks`, rep, {
        method: 'POST',
        body: JSON.stringify({
          ownerId: 'usr_alpha_owner_02',
          title: 'Prepare custom pilot onboarding checklist',
          notes: 'Cover user provisioning and CSV verification.',
          dueAt: '2026-12-06T23:59:00+05:30',
          timeZone: 'Asia/Kolkata',
        }),
      }),
      { params: Promise.resolve({ id: 'call_alpha_02' }) },
    );
    expect(createRes.status).toBe(201);
    const createdBody = (await createRes.json()) as {
      task: {
        id: string;
        callId: string;
        ownerId: string;
        ownerName: string;
        status: string;
        version: number;
        isOverdue: boolean;
      };
    };
    expect(createdBody.task.callId).toBe('call_alpha_02');
    expect(createdBody.task.ownerId).toBe('usr_alpha_owner_02');
    expect(createdBody.task.status).toBe('task_open');
    expect(createdBody.task.version).toBe(1);
    expect(createdBody.task.isOverdue).toBe(false);

    const taskId = createdBody.task.id;

    // Task owner 2 can now read the linked call_alpha_02!
    const owner2 = await loginAs('owner2.alpha@example.test', ORIGIN);
    const callReadByOwner2 = await getCallRoute(
      authedRequest(`${ORIGIN}/api/calls/call_alpha_02`, owner2),
      { params: Promise.resolve({ id: 'call_alpha_02' }) },
    );
    expect(callReadByOwner2.status).toBe(200);

    // Advance clock past 23:59 IST (18:29 UTC) -> task becomes overdue
    setClockForTests({ now: () => new Date('2026-12-06T19:00:00.000Z') });
    const listRes = await listCallTasksRoute(
      authedRequest(`${ORIGIN}/api/calls/call_alpha_02/tasks`, rep),
      { params: Promise.resolve({ id: 'call_alpha_02' }) },
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      tasks: Array<{ id: string; isOverdue: boolean }>;
    };
    const found = listBody.tasks.find((t) => t.id === taskId);
    expect(found?.isOverdue).toBe(true);

    // Rep cannot reassign task owner (ML-03 conservative policy: only team_lead reassigns)
    const repReassignDenied = await patchTaskRoute(
      authedRequest(`${ORIGIN}/api/tasks/${taskId}`, rep, {
        method: 'PATCH',
        body: JSON.stringify({
          ownerId: 'usr_alpha_owner_01',
          title: 'Rep reassign attempt',
          notes: 'Should deny',
          dueAt: '2026-12-08T12:00:00.000Z',
          timeZone: 'Asia/Kolkata',
          version: 1,
        }),
      }),
      { params: Promise.resolve({ id: taskId }) },
    );
    expect(repReassignDenied.status).toBe(403);

    // Team lead reassigns task from owner2 to owner1 -> appends TaskAssignment and increments version
    const patchRes = await patchTaskRoute(
      authedRequest(`${ORIGIN}/api/tasks/${taskId}`, lead, {
        method: 'PATCH',
        body: JSON.stringify({
          ownerId: 'usr_alpha_owner_01',
          title: 'Prepare custom pilot onboarding checklist (updated)',
          notes: 'Cover user provisioning and CSV verification.',
          dueAt: '2026-12-08T12:00:00.000Z',
          timeZone: 'Asia/Kolkata',
          reason: 'Balancing workload across owners',
          version: 1,
        }),
      }),
      { params: Promise.resolve({ id: taskId }) },
    );
    expect(patchRes.status).toBe(200);
    const patchedBody = (await patchRes.json()) as {
      task: { ownerId: string; version: number; isOverdue: boolean };
      assignments: Array<{ fromOwnerId: string | null; toOwnerId: string }>;
    };
    expect(patchedBody.task.ownerId).toBe('usr_alpha_owner_01');
    expect(patchedBody.task.version).toBe(2);
    expect(patchedBody.task.isOverdue).toBe(false);
    expect(patchedBody.assignments).toHaveLength(2);
    expect(patchedBody.assignments[0]).toMatchObject({
      fromOwnerId: null,
      toOwnerId: 'usr_alpha_owner_02',
    });
    expect(patchedBody.assignments[1]).toMatchObject({
      fromOwnerId: 'usr_alpha_owner_02',
      toOwnerId: 'usr_alpha_owner_01',
    });

    // Stale version 1 write fails with 409 STALE_VERSION
    const staleRes = await patchTaskRoute(
      authedRequest(`${ORIGIN}/api/tasks/${taskId}`, lead, {
        method: 'PATCH',
        body: JSON.stringify({
          ownerId: 'usr_alpha_owner_01',
          title: 'Stale write',
          notes: '',
          dueAt: '2026-12-08T12:00:00.000Z',
          timeZone: 'Asia/Kolkata',
          version: 1,
        }),
      }),
      { params: Promise.resolve({ id: taskId }) },
    );
    expect(staleRes.status).toBe(409);

    // GET /api/tasks for owner1 lists only owner1's tasks
    const owner1 = await loginAs('owner1.alpha@example.test', ORIGIN);
    const owner1TasksRes = await listTasksRoute(authedRequest(`${ORIGIN}/api/tasks`, owner1));
    expect(owner1TasksRes.status).toBe(200);
    const owner1TasksBody = (await owner1TasksRes.json()) as {
      tasks: Array<{ ownerId: string }>;
    };
    expect(owner1TasksBody.tasks.length).toBeGreaterThanOrEqual(2);
    expect(owner1TasksBody.tasks.every((t) => t.ownerId === 'usr_alpha_owner_01')).toBe(true);

    // GET /api/tasks/[id] returns task and assignment history
    const detailRes = await getTaskRoute(authedRequest(`${ORIGIN}/api/tasks/${taskId}`, owner1), {
      params: Promise.resolve({ id: taskId }),
    });
    expect(detailRes.status).toBe(200);
  });

  it('ML-F2-F: rejects unlinked/non-existent callId, cross-business callId or ownerId, inactive ownerId, and unauthorized roles', async () => {
    const rep1 = await loginAs('rep1.alpha@example.test', ORIGIN);
    const owner = await loginAs('owner1.alpha@example.test', ORIGIN);

    // Non-existent callId -> 404
    const missingCallRes = await createCallTaskRoute(
      authedRequest(`${ORIGIN}/api/calls/call_missing_999/tasks`, rep1, {
        method: 'POST',
        body: JSON.stringify({
          ownerId: 'usr_alpha_owner_01',
          title: 'Orphan task',
          dueAt: '2026-12-09T10:00:00Z',
        }),
      }),
      { params: Promise.resolve({ id: 'call_missing_999' }) },
    );
    expect(missingCallRes.status).toBe(404);

    // Cross-business callId -> 404
    const crossBizCallRes = await createCallTaskRoute(
      authedRequest(`${ORIGIN}/api/calls/call_beta_01/tasks`, rep1, {
        method: 'POST',
        body: JSON.stringify({
          ownerId: 'usr_alpha_owner_01',
          title: 'Cross team call task',
          dueAt: '2026-12-09T10:00:00Z',
        }),
      }),
      { params: Promise.resolve({ id: 'call_beta_01' }) },
    );
    expect(crossBizCallRes.status).toBe(404);

    // Rep1 creating task on rep2's call (call_alpha_03 authored by usr_alpha_rep_02) -> 403
    const otherRepCallRes = await createCallTaskRoute(
      authedRequest(`${ORIGIN}/api/calls/call_alpha_03/tasks`, rep1, {
        method: 'POST',
        body: JSON.stringify({
          ownerId: 'usr_alpha_owner_01',
          title: 'Unauthorized call task',
          dueAt: '2026-12-09T10:00:00Z',
        }),
      }),
      { params: Promise.resolve({ id: 'call_alpha_03' }) },
    );
    expect(otherRepCallRes.status).toBe(403);

    // Cross-business ownerId -> 422
    const crossBizOwnerRes = await createCallTaskRoute(
      authedRequest(`${ORIGIN}/api/calls/call_alpha_01/tasks`, rep1, {
        method: 'POST',
        body: JSON.stringify({
          ownerId: 'usr_beta_owner_01',
          title: 'Cross team owner task',
          dueAt: '2026-12-09T10:00:00Z',
        }),
      }),
      { params: Promise.resolve({ id: 'call_alpha_01' }) },
    );
    expect(crossBizOwnerRes.status).toBe(422);

    // Deactivated ownerId -> 422
    await deactivateUser(db, 'biz_alpha', 'usr_alpha_owner_02');
    const inactiveOwnerRes = await createCallTaskRoute(
      authedRequest(`${ORIGIN}/api/calls/call_alpha_01/tasks`, rep1, {
        method: 'POST',
        body: JSON.stringify({
          ownerId: 'usr_alpha_owner_02',
          title: 'Inactive owner task',
          dueAt: '2026-12-09T10:00:00Z',
        }),
      }),
      { params: Promise.resolve({ id: 'call_alpha_01' }) },
    );
    expect(inactiveOwnerRes.status).toBe(422);

    // Task owner cannot create tasks -> 403
    const ownerCreateRes = await createCallTaskRoute(
      authedRequest(`${ORIGIN}/api/calls/call_alpha_01/tasks`, owner, {
        method: 'POST',
        body: JSON.stringify({
          ownerId: 'usr_alpha_owner_01',
          title: 'Self-created task',
          dueAt: '2026-12-09T10:00:00Z',
        }),
      }),
      { params: Promise.resolve({ id: 'call_alpha_01' }) },
    );
    expect(ownerCreateRes.status).toBe(403);
  });
});
