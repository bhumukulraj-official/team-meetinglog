import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as loginPost } from '@/app/api/auth/login/route';
import { POST as logoutPost } from '@/app/api/auth/logout/route';
import { GET as sessionGet } from '@/app/api/auth/session/route';
import { GET as boardGet } from '@/app/api/board/route';
import { POST as deleteCallPost } from '@/app/api/calls/[id]/delete/route';
import { POST as restoreCallPost } from '@/app/api/calls/[id]/restore/route';
import { GET as callGet, PATCH as callPatch } from '@/app/api/calls/[id]/route';
import { GET as callTasksGet, POST as callTasksPost } from '@/app/api/calls/[id]/tasks/route';
import { GET as callsGet, POST as callsPost } from '@/app/api/calls/route';
import { GET as exportDownloadGet } from '@/app/api/exports/[id]/download/route';
import { GET as exportsGet, POST as exportsPost } from '@/app/api/exports/route';
import { GET as historyGet } from '@/app/api/history/route';
import { POST as taskApprovePost } from '@/app/api/tasks/[id]/approve/route';
import { POST as taskDeletePost } from '@/app/api/tasks/[id]/delete/route';
import { GET as taskEventsGet } from '@/app/api/tasks/[id]/events/route';
import { POST as taskMovePost } from '@/app/api/tasks/[id]/move/route';
import { POST as taskReopenPost } from '@/app/api/tasks/[id]/reopen/route';
import { POST as taskRestorePost } from '@/app/api/tasks/[id]/restore/route';
import { GET as taskGet, PATCH as taskPatch } from '@/app/api/tasks/[id]/route';
import { GET as tasksGet } from '@/app/api/tasks/route';
import { GET as teamMembersGet } from '@/app/api/team/members/route';
import { can } from '@/domain/access/policy';
import { createServiceActor } from '@/domain/access/service-actor';
import { wireDenialAudit } from '@/domain/audit/record-audit';
import { PrivateFilesystemExportStorage } from '@/domain/exports/private-fs-storage';
import { setExportStorageForTests } from '@/domain/exports/storage-interface';
import { setClockForTests } from '@/lib/clock';
import { setDbForTests, type Database } from '@/lib/db';
import { resetEnvCacheForTests } from '@/lib/env';
import { setLogSinkForTests } from '@/lib/logger';
import { resetRateLimitsForTests } from '@/lib/rate-limit';
import { SYNTHETIC_SEED_PASSWORD } from '../../scripts/seed';
import { authedRequest, loginAs, type TestSession } from '../helpers/auth-client';
import { createInProcessAppBridge } from '../helpers/in-process-http-bridge';
import { createTestDatabase, resetTestDatabase } from '../helpers/test-db';

const APP_ORIGIN = 'https://meetinglog.example.test';

function jsonAuthed(
  url: string,
  session: TestSession,
  method: 'POST' | 'PATCH',
  payload: unknown,
): Request {
  return authedRequest(url, session, { method, body: JSON.stringify(payload) }, APP_ORIGIN);
}

describe('Stage 53: Specification-Derived Negative, Security & Privacy Suite', () => {
  let db: Database;
  let tmpStorageDir: string;
  let storage: PrivateFilesystemExportStorage;
  const capturedLogs: string[] = [];

  beforeAll(async () => {
    tmpStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ml-sec-53-'));
    storage = new PrivateFilesystemExportStorage(tmpStorageDir);
    process.env.DATABASE_URL = 'pglite://memory';
    process.env.SESSION_SECRET = 'synthetic-test-session-secret-minimum-32-chars';
    process.env.APP_ORIGIN = APP_ORIGIN;
    process.env.EXPORT_STORAGE_DIR = tmpStorageDir;
    resetEnvCacheForTests();

    db = await createTestDatabase();
    setDbForTests(db);
    setExportStorageForTests(storage);
    wireDenialAudit();
  });

  beforeEach(async () => {
    capturedLogs.length = 0;
    setLogSinkForTests((line) => {
      capturedLogs.push(line);
    });
    resetRateLimitsForTests();
    setClockForTests({ now: () => new Date('2026-12-06T12:00:00.000Z') });
    await resetTestDatabase(db);
  });

  afterAll(async () => {
    setLogSinkForTests(null);
    setClockForTests(null);
    setExportStorageForTests(null);
    setDbForTests(null);
    await db.close();
    await fs.rm(tmpStorageDir, { recursive: true, force: true });
  });

  // Doc sources: PILOT_SPEC.md §2 (Roles and permissions — Anonymous/public: no access), ADR-003, 02-STANDARDS.md §S1 V8
  it('ML-X-05: anonymous requests are denied (401) across every protected endpoint', async () => {
    const anonymousProbes: Array<[string, () => Promise<Response>]> = [
      ['GET /api/auth/session', () => sessionGet(new Request(`${APP_ORIGIN}/api/auth/session`))],
      [
        'GET /api/team/members',
        () => teamMembersGet(new Request(`${APP_ORIGIN}/api/team/members`)),
      ],
      ['GET /api/calls', () => callsGet(new Request(`${APP_ORIGIN}/api/calls`))],
      [
        'POST /api/calls',
        () =>
          callsPost(
            new Request(`${APP_ORIGIN}/api/calls`, {
              method: 'POST',
              headers: { origin: APP_ORIGIN, 'content-type': 'application/json' },
              body: JSON.stringify({}),
            }),
          ),
      ],
      [
        'GET /api/calls/:id',
        () =>
          callGet(new Request(`${APP_ORIGIN}/api/calls/call_alpha_01`), {
            params: Promise.resolve({ id: 'call_alpha_01' }),
          }),
      ],
      [
        'PATCH /api/calls/:id',
        () =>
          callPatch(
            new Request(`${APP_ORIGIN}/api/calls/call_alpha_01`, {
              method: 'PATCH',
              headers: { origin: APP_ORIGIN, 'content-type': 'application/json' },
              body: JSON.stringify({ version: 1 }),
            }),
            { params: Promise.resolve({ id: 'call_alpha_01' }) },
          ),
      ],
      [
        'GET /api/calls/:id/tasks',
        () =>
          callTasksGet(new Request(`${APP_ORIGIN}/api/calls/call_alpha_01/tasks`), {
            params: Promise.resolve({ id: 'call_alpha_01' }),
          }),
      ],
      [
        'POST /api/calls/:id/tasks',
        () =>
          callTasksPost(
            new Request(`${APP_ORIGIN}/api/calls/call_alpha_01/tasks`, {
              method: 'POST',
              headers: { origin: APP_ORIGIN, 'content-type': 'application/json' },
              body: JSON.stringify({}),
            }),
            { params: Promise.resolve({ id: 'call_alpha_01' }) },
          ),
      ],
      [
        'POST /api/calls/:id/delete',
        () =>
          deleteCallPost(
            new Request(`${APP_ORIGIN}/api/calls/call_alpha_01/delete`, {
              method: 'POST',
              headers: { origin: APP_ORIGIN, 'content-type': 'application/json' },
              body: JSON.stringify({ version: 1 }),
            }),
            { params: Promise.resolve({ id: 'call_alpha_01' }) },
          ),
      ],
      [
        'POST /api/calls/:id/restore',
        () =>
          restoreCallPost(
            new Request(`${APP_ORIGIN}/api/calls/call_alpha_01/restore`, {
              method: 'POST',
              headers: { origin: APP_ORIGIN, 'content-type': 'application/json' },
              body: JSON.stringify({ version: 1 }),
            }),
            { params: Promise.resolve({ id: 'call_alpha_01' }) },
          ),
      ],
      ['GET /api/tasks', () => tasksGet(new Request(`${APP_ORIGIN}/api/tasks`))],
      [
        'GET /api/tasks/:id',
        () =>
          taskGet(new Request(`${APP_ORIGIN}/api/tasks/tsk_alpha_01`), {
            params: Promise.resolve({ id: 'tsk_alpha_01' }),
          }),
      ],
      [
        'PATCH /api/tasks/:id',
        () =>
          taskPatch(
            new Request(`${APP_ORIGIN}/api/tasks/tsk_alpha_01`, {
              method: 'PATCH',
              headers: { origin: APP_ORIGIN, 'content-type': 'application/json' },
              body: JSON.stringify({ version: 1 }),
            }),
            { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
          ),
      ],
      [
        'POST /api/tasks/:id/move',
        () =>
          taskMovePost(
            new Request(`${APP_ORIGIN}/api/tasks/tsk_alpha_01/move`, {
              method: 'POST',
              headers: { origin: APP_ORIGIN, 'content-type': 'application/json' },
              body: JSON.stringify({ toStatus: 'in_progress', version: 1 }),
            }),
            { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
          ),
      ],
      [
        'POST /api/tasks/:id/approve',
        () =>
          taskApprovePost(
            new Request(`${APP_ORIGIN}/api/tasks/tsk_alpha_02/approve`, {
              method: 'POST',
              headers: { origin: APP_ORIGIN, 'content-type': 'application/json' },
              body: JSON.stringify({ version: 2 }),
            }),
            { params: Promise.resolve({ id: 'tsk_alpha_02' }) },
          ),
      ],
      [
        'POST /api/tasks/:id/reopen',
        () =>
          taskReopenPost(
            new Request(`${APP_ORIGIN}/api/tasks/tsk_alpha_03/reopen`, {
              method: 'POST',
              headers: { origin: APP_ORIGIN, 'content-type': 'application/json' },
              body: JSON.stringify({ reason: 'Check', version: 3 }),
            }),
            { params: Promise.resolve({ id: 'tsk_alpha_03' }) },
          ),
      ],
      [
        'POST /api/tasks/:id/delete',
        () =>
          taskDeletePost(
            new Request(`${APP_ORIGIN}/api/tasks/tsk_alpha_01/delete`, {
              method: 'POST',
              headers: { origin: APP_ORIGIN, 'content-type': 'application/json' },
              body: JSON.stringify({ version: 1 }),
            }),
            { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
          ),
      ],
      [
        'POST /api/tasks/:id/restore',
        () =>
          taskRestorePost(
            new Request(`${APP_ORIGIN}/api/tasks/tsk_alpha_01/restore`, {
              method: 'POST',
              headers: { origin: APP_ORIGIN, 'content-type': 'application/json' },
              body: JSON.stringify({ version: 1 }),
            }),
            { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
          ),
      ],
      [
        'GET /api/tasks/:id/events',
        () =>
          taskEventsGet(new Request(`${APP_ORIGIN}/api/tasks/tsk_alpha_01/events`), {
            params: Promise.resolve({ id: 'tsk_alpha_01' }),
          }),
      ],
      ['GET /api/board', () => boardGet(new Request(`${APP_ORIGIN}/api/board`))],
      ['GET /api/exports', () => exportsGet(new Request(`${APP_ORIGIN}/api/exports`))],
      [
        'POST /api/exports',
        () =>
          exportsPost(
            new Request(`${APP_ORIGIN}/api/exports`, {
              method: 'POST',
              headers: { origin: APP_ORIGIN, 'content-type': 'application/json' },
              body: JSON.stringify({ idempotencyKey: 'anon_exp_01' }),
            }),
          ),
      ],
      [
        'GET /api/exports/:id/download',
        () =>
          exportDownloadGet(new Request(`${APP_ORIGIN}/api/exports/exp_alpha_01/download`), {
            params: Promise.resolve({ id: 'exp_alpha_01' }),
          }),
      ],
      ['GET /api/history', () => historyGet(new Request(`${APP_ORIGIN}/api/history`))],
    ];

    for (const [label, run] of anonymousProbes) {
      const res = await run();
      expect(res.status, `${label} must deny anonymous with 401`).toBe(401);
    }
  });

  // Doc sources: PILOT_SPEC.md §2 (Roles & F1–F4 Permission failure lines), ADR-003, SPEC-LOCK.md ML-03
  it('ML-X-02 & ML-X-05: task_owner, rep, and worker are denied every forbidden action by direct ID', async () => {
    const owner1 = await loginAs('owner1.alpha@example.test', APP_ORIGIN);
    const rep1 = await loginAs('rep1.alpha@example.test', APP_ORIGIN);
    const leadAlpha = await loginAs('lead.alpha@example.test', APP_ORIGIN);

    // Seed one valid alpha export so download permission can be tested by direct ID
    const createExpRes = await exportsPost(
      jsonAuthed(`${APP_ORIGIN}/api/exports`, leadAlpha, 'POST', {
        idempotencyKey: 'sec53_seed_export_01',
      }),
    );
    expect(createExpRes.status).toBe(201);
    const alphaExportId = ((await createExpRes.json()) as { batch: { id: string } }).batch.id;

    const validCallUpdate = {
      contactLabel: 'Acme Logistics Synthetic',
      participants: null,
      calledAt: '2026-12-01T05:30:00.000Z',
      timeZone: 'Asia/Kolkata',
      notes: 'Tamper attempt',
      outcome: null,
      version: 1,
    };

    const validTaskUpdateOwn = {
      ownerId: 'usr_alpha_owner_01',
      title: 'Send synthetic pilot scope summary',
      notes: 'Tamper attempt',
      dueAt: '2026-12-10T12:00:00.000Z',
      timeZone: 'Asia/Kolkata',
      reason: 'Check',
      version: 1,
    };

    const validTaskReassign = {
      ...validTaskUpdateOwn,
      ownerId: 'usr_alpha_owner_02',
    };

    const forbiddenForTaskOwner: Array<[string, () => Promise<Response>]> = [
      ['owner list calls', () => callsGet(authedRequest(`${APP_ORIGIN}/api/calls`, owner1))],
      [
        'owner create call',
        () =>
          callsPost(
            jsonAuthed(`${APP_ORIGIN}/api/calls`, owner1, 'POST', {
              contactLabel: 'Blocked Call',
              participants: null,
              calledAt: '2026-12-06T10:00:00.000Z',
              timeZone: 'Asia/Kolkata',
              notes: 'Blocked',
              outcome: null,
            }),
          ),
      ],
      [
        'owner read unrelated call_alpha_03',
        () =>
          callGet(authedRequest(`${APP_ORIGIN}/api/calls/call_alpha_03`, owner1), {
            params: Promise.resolve({ id: 'call_alpha_03' }),
          }),
      ],
      [
        'owner edit linked call_alpha_01',
        () =>
          callPatch(
            jsonAuthed(`${APP_ORIGIN}/api/calls/call_alpha_01`, owner1, 'PATCH', validCallUpdate),
            { params: Promise.resolve({ id: 'call_alpha_01' }) },
          ),
      ],
      [
        'owner create task on call_alpha_01',
        () =>
          callTasksPost(
            jsonAuthed(`${APP_ORIGIN}/api/calls/call_alpha_01/tasks`, owner1, 'POST', {
              title: 'Blocked task',
              notes: '',
              ownerId: 'usr_alpha_owner_01',
              dueAt: '2026-12-12T10:00:00.000Z',
              timeZone: 'Asia/Kolkata',
            }),
            { params: Promise.resolve({ id: 'call_alpha_01' }) },
          ),
      ],
      [
        'owner delete call_alpha_01',
        () =>
          deleteCallPost(
            jsonAuthed(`${APP_ORIGIN}/api/calls/call_alpha_01/delete`, owner1, 'POST', {
              version: 1,
            }),
            { params: Promise.resolve({ id: 'call_alpha_01' }) },
          ),
      ],
      [
        'owner read unassigned task tsk_alpha_04',
        () =>
          taskGet(authedRequest(`${APP_ORIGIN}/api/tasks/tsk_alpha_04`, owner1), {
            params: Promise.resolve({ id: 'tsk_alpha_04' }),
          }),
      ],
      [
        'owner edit unassigned task tsk_alpha_04',
        () =>
          taskPatch(
            jsonAuthed(`${APP_ORIGIN}/api/tasks/tsk_alpha_04`, owner1, 'PATCH', {
              ...validTaskUpdateOwn,
              ownerId: 'usr_alpha_owner_02',
            }),
            { params: Promise.resolve({ id: 'tsk_alpha_04' }) },
          ),
      ],
      [
        'owner reassign own task tsk_alpha_01',
        () =>
          taskPatch(
            jsonAuthed(`${APP_ORIGIN}/api/tasks/tsk_alpha_01`, owner1, 'PATCH', validTaskReassign),
            { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
          ),
      ],
      [
        'owner move unassigned task tsk_alpha_04',
        () =>
          taskMovePost(
            jsonAuthed(`${APP_ORIGIN}/api/tasks/tsk_alpha_04/move`, owner1, 'POST', {
              toStatus: 'in_progress',
              version: 1,
            }),
            { params: Promise.resolve({ id: 'tsk_alpha_04' }) },
          ),
      ],
      [
        'owner approve assigned task tsk_alpha_02',
        () =>
          taskApprovePost(
            jsonAuthed(`${APP_ORIGIN}/api/tasks/tsk_alpha_02/approve`, owner1, 'POST', {
              version: 2,
            }),
            { params: Promise.resolve({ id: 'tsk_alpha_02' }) },
          ),
      ],
      [
        'owner reopen approved task tsk_alpha_03',
        () =>
          taskReopenPost(
            jsonAuthed(`${APP_ORIGIN}/api/tasks/tsk_alpha_03/reopen`, owner1, 'POST', {
              reason: 'Attempt reopen',
              version: 3,
            }),
            { params: Promise.resolve({ id: 'tsk_alpha_03' }) },
          ),
      ],
      [
        'owner delete assigned task tsk_alpha_01',
        () =>
          taskDeletePost(
            jsonAuthed(`${APP_ORIGIN}/api/tasks/tsk_alpha_01/delete`, owner1, 'POST', {
              version: 1,
            }),
            { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
          ),
      ],
      [
        'owner read unassigned task events tsk_alpha_04',
        () =>
          taskEventsGet(authedRequest(`${APP_ORIGIN}/api/tasks/tsk_alpha_04/events`, owner1), {
            params: Promise.resolve({ id: 'tsk_alpha_04' }),
          }),
      ],
      ['owner list exports', () => exportsGet(authedRequest(`${APP_ORIGIN}/api/exports`, owner1))],
      [
        'owner create export',
        () =>
          exportsPost(
            jsonAuthed(`${APP_ORIGIN}/api/exports`, owner1, 'POST', {
              idempotencyKey: 'sec53_owner_exp',
            }),
          ),
      ],
      [
        'owner download export by direct ID',
        () =>
          exportDownloadGet(
            authedRequest(`${APP_ORIGIN}/api/exports/${alphaExportId}/download`, owner1),
            { params: Promise.resolve({ id: alphaExportId }) },
          ),
      ],
    ];

    for (const [label, run] of forbiddenForTaskOwner) {
      const res = await run();
      expect(res.status, `${label} must return 403`).toBe(403);
    }

    // Rep forbidden actions (PILOT_SPEC.md §2, SPEC-LOCK.md ML-03)
    const forbiddenForRep: Array<[string, () => Promise<Response>]> = [
      [
        'rep1 read rep2 call_alpha_03',
        () =>
          callGet(authedRequest(`${APP_ORIGIN}/api/calls/call_alpha_03`, rep1), {
            params: Promise.resolve({ id: 'call_alpha_03' }),
          }),
      ],
      [
        'rep1 edit rep2 call_alpha_03',
        () =>
          callPatch(
            jsonAuthed(`${APP_ORIGIN}/api/calls/call_alpha_03`, rep1, 'PATCH', validCallUpdate),
            { params: Promise.resolve({ id: 'call_alpha_03' }) },
          ),
      ],
      [
        'rep1 delete rep2 call_alpha_03',
        () =>
          deleteCallPost(
            jsonAuthed(`${APP_ORIGIN}/api/calls/call_alpha_03/delete`, rep1, 'POST', {
              version: 1,
            }),
            { params: Promise.resolve({ id: 'call_alpha_03' }) },
          ),
      ],
      [
        'rep1 create task on rep2 call_alpha_03',
        () =>
          callTasksPost(
            jsonAuthed(`${APP_ORIGIN}/api/calls/call_alpha_03/tasks`, rep1, 'POST', {
              title: 'Unauthorized',
              notes: '',
              ownerId: 'usr_alpha_owner_01',
              dueAt: '2026-12-12T10:00:00.000Z',
              timeZone: 'Asia/Kolkata',
            }),
            { params: Promise.resolve({ id: 'call_alpha_03' }) },
          ),
      ],
      [
        'rep1 reassign existing task owner on tsk_alpha_01',
        () =>
          taskPatch(
            jsonAuthed(`${APP_ORIGIN}/api/tasks/tsk_alpha_01`, rep1, 'PATCH', validTaskReassign),
            { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
          ),
      ],
    ];

    for (const [label, run] of forbiddenForRep) {
      const res = await run();
      expect(res.status, `${label} must return 403`).toBe(403);
    }

    // Worker/service actor forbidden actions (ADR-003: cannot approve, reassign, or delete)
    const worker = createServiceActor('biz_alpha');
    const workerForbiddenActions = [
      'task:approve',
      'task:reassign',
      'task:delete',
      'task:restore',
      'call:delete',
      'call:restore',
      'call:create',
      'call:edit',
      'task:create',
      'task:edit',
      'task:move',
      'task:reopen',
      'team:manage_columns',
      'team:manage_members',
    ] as const;
    for (const action of workerForbiddenActions) {
      expect(
        can(worker, action, { businessId: 'biz_alpha', ownerId: worker.userId }),
        `worker must be denied ${action}`,
      ).toBe(false);
    }
  });

  // Doc sources: ARCHITECTURE.md §Security and privacy model, TESTING_STRATEGY.md (ML-F1-F..ML-F4-F, ML-X-05), 02-STANDARDS.md §S1, §S6
  it('ML-F1-F..ML-F4-F & ML-X-05: cross-team reads/writes and IDOR guessed/sequential IDs fail closed without leaking existence or data', async () => {
    const leadAlpha = await loginAs('lead.alpha@example.test', APP_ORIGIN);
    const leadBeta = await loginAs('lead.beta@example.test', APP_ORIGIN);

    const alphaExp = await exportsPost(
      jsonAuthed(`${APP_ORIGIN}/api/exports`, leadAlpha, 'POST', {
        idempotencyKey: 'sec53_alpha_exp_cross',
      }),
    );
    expect(alphaExp.status).toBe(201);
    const alphaExpId = ((await alphaExp.json()) as { batch: { id: string } }).batch.id;

    // Cross-team list isolation
    const betaCalls = (await (
      await callsGet(authedRequest(`${APP_ORIGIN}/api/calls`, leadBeta))
    ).json()) as { calls: Array<{ id: string }> };
    expect(betaCalls.calls.length).toBeGreaterThan(0);
    expect(betaCalls.calls.every((c) => c.id.startsWith('call_beta'))).toBe(true);

    const betaTasks = (await (
      await tasksGet(authedRequest(`${APP_ORIGIN}/api/tasks`, leadBeta))
    ).json()) as { tasks: Array<{ id: string }> };
    expect(betaTasks.tasks.length).toBeGreaterThan(0);
    expect(betaTasks.tasks.every((t) => t.id.startsWith('tsk_beta'))).toBe(true);

    const betaBoard = (await (
      await boardGet(authedRequest(`${APP_ORIGIN}/api/board`, leadBeta))
    ).json()) as { columns: Array<{ tasks: Array<{ id: string }> }> };
    expect(
      betaBoard.columns.flatMap((c) => c.tasks).every((t) => t.id.startsWith('tsk_beta')),
    ).toBe(true);

    // Cross-team direct-ID reads & writes against biz_alpha resources by biz_beta team_lead
    const crossTeamAttempts: Array<[string, () => Promise<Response>]> = [
      [
        'beta read alpha call',
        () =>
          callGet(authedRequest(`${APP_ORIGIN}/api/calls/call_alpha_01`, leadBeta), {
            params: Promise.resolve({ id: 'call_alpha_01' }),
          }),
      ],
      [
        'beta patch alpha call',
        () =>
          callPatch(
            jsonAuthed(`${APP_ORIGIN}/api/calls/call_alpha_01`, leadBeta, 'PATCH', {
              contactLabel: 'Tamper',
              participants: null,
              calledAt: '2026-12-01T05:30:00.000Z',
              timeZone: 'Asia/Kolkata',
              notes: 'Cross-team tamper',
              outcome: null,
              version: 1,
            }),
            { params: Promise.resolve({ id: 'call_alpha_01' }) },
          ),
      ],
      [
        'beta delete alpha call',
        () =>
          deleteCallPost(
            jsonAuthed(`${APP_ORIGIN}/api/calls/call_alpha_03/delete`, leadBeta, 'POST', {
              version: 1,
            }),
            { params: Promise.resolve({ id: 'call_alpha_03' }) },
          ),
      ],
      [
        'beta create task on alpha call',
        () =>
          callTasksPost(
            jsonAuthed(`${APP_ORIGIN}/api/calls/call_alpha_01/tasks`, leadBeta, 'POST', {
              title: 'Cross-team inject',
              notes: '',
              ownerId: 'usr_beta_owner_01',
              dueAt: '2026-12-12T10:00:00.000Z',
              timeZone: 'Asia/Kolkata',
            }),
            { params: Promise.resolve({ id: 'call_alpha_01' }) },
          ),
      ],
      [
        'beta assign alpha user on beta call',
        () =>
          callTasksPost(
            jsonAuthed(`${APP_ORIGIN}/api/calls/call_beta_01/tasks`, leadBeta, 'POST', {
              title: 'Cross-team owner inject',
              notes: '',
              ownerId: 'usr_alpha_owner_01',
              dueAt: '2026-12-12T10:00:00.000Z',
              timeZone: 'Asia/Kolkata',
            }),
            { params: Promise.resolve({ id: 'call_beta_01' }) },
          ),
      ],
      [
        'beta read alpha task',
        () =>
          taskGet(authedRequest(`${APP_ORIGIN}/api/tasks/tsk_alpha_01`, leadBeta), {
            params: Promise.resolve({ id: 'tsk_alpha_01' }),
          }),
      ],
      [
        'beta move alpha task',
        () =>
          taskMovePost(
            jsonAuthed(`${APP_ORIGIN}/api/tasks/tsk_alpha_01/move`, leadBeta, 'POST', {
              toStatus: 'in_progress',
              version: 1,
            }),
            { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
          ),
      ],
      [
        'beta approve alpha task',
        () =>
          taskApprovePost(
            jsonAuthed(`${APP_ORIGIN}/api/tasks/tsk_alpha_02/approve`, leadBeta, 'POST', {
              version: 2,
            }),
            { params: Promise.resolve({ id: 'tsk_alpha_02' }) },
          ),
      ],
      [
        'beta read alpha task events',
        () =>
          taskEventsGet(authedRequest(`${APP_ORIGIN}/api/tasks/tsk_alpha_01/events`, leadBeta), {
            params: Promise.resolve({ id: 'tsk_alpha_01' }),
          }),
      ],
      [
        'beta download alpha export',
        () =>
          exportDownloadGet(
            authedRequest(`${APP_ORIGIN}/api/exports/${alphaExpId}/download`, leadBeta),
            { params: Promise.resolve({ id: alphaExpId }) },
          ),
      ],
    ];

    for (const [label, run] of crossTeamAttempts) {
      const res = await run();
      expect([403, 404, 422], `${label} must fail closed`).toContain(res.status);
    }

    // Guessed / sequential / path-traversal IDOR probes
    for (const guessedId of ['1', '0001', 'call_000001', '../../etc/passwd']) {
      const callRes = await callGet(
        authedRequest(`${APP_ORIGIN}/api/calls/${encodeURIComponent(guessedId)}`, leadAlpha),
        { params: Promise.resolve({ id: guessedId }) },
      );
      expect([403, 404, 422]).toContain(callRes.status);

      const expRes = await exportDownloadGet(
        authedRequest(
          `${APP_ORIGIN}/api/exports/${encodeURIComponent(guessedId)}/download`,
          leadAlpha,
        ),
        { params: Promise.resolve({ id: guessedId }) },
      );
      expect([403, 404, 422]).toContain(expRes.status);
    }
  });

  // Doc sources: 02-STANDARDS.md §S1 V2/V4 (allow-list schemas, no mass assignment), §S6 (version guard -> 409)
  it('ML-F1-F..ML-F3-F: rejects mass-assignment fields and stale-version overwrites without mutating stored records', async () => {
    const rep1 = await loginAs('rep1.alpha@example.test', APP_ORIGIN);

    // Mass assignment on POST /api/calls (`businessId`, `authorId`, `version`)
    const massCallRes = await callsPost(
      jsonAuthed(`${APP_ORIGIN}/api/calls`, rep1, 'POST', {
        businessId: 'biz_beta',
        authorId: 'usr_alpha_lead_01',
        version: 99,
        contactLabel: 'Mass Assign Probe',
        participants: null,
        calledAt: '2026-12-06T10:00:00.000Z',
        timeZone: 'Asia/Kolkata',
        notes: 'Should be rejected by strict schema',
        outcome: null,
      }),
    );
    expect(massCallRes.status).toBe(422);

    // Mass assignment on POST /api/calls/:id/tasks (`businessId`, `approvedAt`, `createdById`)
    const massTaskRes = await callTasksPost(
      jsonAuthed(`${APP_ORIGIN}/api/calls/call_alpha_01/tasks`, rep1, 'POST', {
        businessId: 'biz_beta',
        createdById: 'usr_alpha_lead_01',
        approvedAt: '2026-12-06T10:00:00.000Z',
        title: 'Mass Assign Task Probe',
        notes: '',
        ownerId: 'usr_alpha_owner_01',
        dueAt: '2026-12-12T10:00:00.000Z',
        timeZone: 'Asia/Kolkata',
      }),
      { params: Promise.resolve({ id: 'call_alpha_01' }) },
    );
    expect(massTaskRes.status).toBe(422);

    // Mass assignment on PATCH /api/tasks/:id (`status: 'approved_or_done'` bypassing board transition)
    const massTaskPatchRes = await taskPatch(
      jsonAuthed(`${APP_ORIGIN}/api/tasks/tsk_alpha_01`, rep1, 'PATCH', {
        ownerId: 'usr_alpha_owner_01',
        title: 'Send synthetic pilot scope summary',
        notes: 'Include bounded CSV column list.',
        dueAt: '2026-12-10T12:00:00.000Z',
        timeZone: 'Asia/Kolkata',
        reason: null,
        status: 'approved_or_done',
        version: 1,
      }),
      { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
    );
    expect(massTaskPatchRes.status).toBe(422);

    // Stale version overwrite attempts across calls, tasks, board moves, and approvals
    const staleCallPatch = await callPatch(
      jsonAuthed(`${APP_ORIGIN}/api/calls/call_alpha_01`, rep1, 'PATCH', {
        contactLabel: 'Acme Logistics Synthetic',
        participants: null,
        calledAt: '2026-12-01T05:30:00.000Z',
        timeZone: 'Asia/Kolkata',
        notes: 'Stale write',
        outcome: null,
        version: 999,
      }),
      { params: Promise.resolve({ id: 'call_alpha_01' }) },
    );
    expect(staleCallPatch.status).toBe(409);

    const staleTaskMove = await taskMovePost(
      jsonAuthed(`${APP_ORIGIN}/api/tasks/tsk_alpha_01/move`, rep1, 'POST', {
        toStatus: 'in_progress',
        version: 999,
      }),
      { params: Promise.resolve({ id: 'tsk_alpha_01' }) },
    );
    expect(staleTaskMove.status).toBe(409);

    const staleApprove = await taskApprovePost(
      jsonAuthed(`${APP_ORIGIN}/api/tasks/tsk_alpha_02/approve`, rep1, 'POST', {
        version: 1, // actual seeded version is 2
      }),
      { params: Promise.resolve({ id: 'tsk_alpha_02' }) },
    );
    expect(staleApprove.status).toBe(409);

    // Verify tsk_alpha_01 and tsk_alpha_02 remain unchanged
    const checkTasks = await db.query<{ id: string; status: string; version: number }>(
      `SELECT id, status, version FROM tasks WHERE id IN ('tsk_alpha_01', 'tsk_alpha_02') ORDER BY id`,
    );
    expect(checkTasks.rows).toEqual([
      { id: 'tsk_alpha_01', status: 'task_open', version: 1 },
      { id: 'tsk_alpha_02', status: 'in_progress', version: 2 },
    ]);
  });

  // Doc sources: PILOT_SPEC.md §F1, §F2, §F4; 02-STANDARDS.md §S1 (Input & injection, CSV injection), §S6
  it('ML-F1-F, ML-F4-F & ML-X-04: rejects malformed inputs/extra CSV columns, neutralizes CSV formulas, stores SQL metacharacters literally, and rejects changed-filter idempotency replay', async () => {
    const rep1 = await loginAs('rep1.alpha@example.test', APP_ORIGIN);

    // Malformed call inputs: huge notes (>10,000), invalid timeZone, null byte
    for (const badBody of [
      {
        contactLabel: 'Valid',
        participants: null,
        calledAt: '2026-12-06T10:00:00.000Z',
        timeZone: 'Asia/Kolkata',
        notes: 'x'.repeat(10_001),
        outcome: null,
      },
      {
        contactLabel: 'Valid',
        participants: null,
        calledAt: '2026-12-06T10:00:00.000Z',
        timeZone: 'Mars/Olympus_Mons',
        notes: 'Valid note',
        outcome: null,
      },
      {
        contactLabel: 'Null\u0000Byte',
        participants: null,
        calledAt: '2026-12-06T10:00:00.000Z',
        timeZone: 'Asia/Kolkata',
        notes: 'Valid note',
        outcome: null,
      },
    ]) {
      const res = await callsPost(jsonAuthed(`${APP_ORIGIN}/api/calls`, rep1, 'POST', badBody));
      expect(res.status).toBe(422);
    }

    // SQL metacharacters + HTML/script tags + CSV formula prefixes (`=`, `+`, `-`, `@`)
    const sqlAndScriptCall = await callsPost(
      jsonAuthed(`${APP_ORIGIN}/api/calls`, rep1, 'POST', {
        contactLabel: "+CMD|' /C calc'!A0 '; DROP TABLE call_records; --",
        participants: '<script>alert(1)</script>',
        calledAt: '2026-12-06T10:00:00.000Z',
        timeZone: 'Asia/Kolkata',
        notes: "Literal SQL test '; SELECT pg_sleep(5); -- <img src=x onerror=alert(1)>",
        outcome: null,
      }),
    );
    expect(sqlAndScriptCall.status).toBe(201);
    const createdCall = ((await sqlAndScriptCall.json()) as { call: { id: string; notes: string } })
      .call;
    expect(createdCall.notes).toContain("'; SELECT pg_sleep(5); --");
    // Verify React server/client text rendering HTML-escapes stored script/onerror payloads (02-STANDARDS.md §S1 V1)
    const renderedNotesHtml = renderToStaticMarkup(
      React.createElement('p', null, createdCall.notes),
    );
    expect(renderedNotesHtml).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(renderedNotesHtml).not.toContain('<img');

    // Create tasks with `-` and `@` formula prefixes, move & approve them, then export
    const formulaPayloads = ['-2+3+cmd|calc', '@SUM(1,1)*cmd'] as const;
    for (const [idx, titlePayload] of formulaPayloads.entries()) {
      const createRes = await callTasksPost(
        jsonAuthed(`${APP_ORIGIN}/api/calls/${createdCall.id}/tasks`, rep1, 'POST', {
          title: titlePayload,
          notes: `=10+${idx}`,
          ownerId: 'usr_alpha_owner_01',
          dueAt: '2026-12-09T10:00:00.000Z',
          timeZone: 'Asia/Kolkata',
        }),
        { params: Promise.resolve({ id: createdCall.id }) },
      );
      expect(createRes.status).toBe(201);
      const taskId = ((await createRes.json()) as { task: { id: string } }).task.id;
      await taskMovePost(
        jsonAuthed(`${APP_ORIGIN}/api/tasks/${taskId}/move`, rep1, 'POST', {
          toStatus: 'in_progress',
          version: 1,
        }),
        { params: Promise.resolve({ id: taskId }) },
      );
      await taskApprovePost(
        jsonAuthed(`${APP_ORIGIN}/api/tasks/${taskId}/approve`, rep1, 'POST', {
          version: 2,
        }),
        { params: Promise.resolve({ id: taskId }) },
      );
    }

    // Extra / unknown export columns rejected (ADR-004, SPEC-LOCK.md ML-04)
    const badColsRes = await exportsPost(
      jsonAuthed(`${APP_ORIGIN}/api/exports`, rep1, 'POST', {
        idempotencyKey: 'sec53_bad_cols',
        selectedColumns: ['taskId', 'passwordHash', 'notes'],
      }),
    );
    expect(badColsRes.status).toBe(422);

    // Valid export + replay same idempotencyKey with altered filter -> 409 IDEMPOTENCY_CONFLICT
    const exp1 = await exportsPost(
      jsonAuthed(`${APP_ORIGIN}/api/exports`, rep1, 'POST', {
        idempotencyKey: 'sec53_idem_key_01',
        selectedColumns: ['taskId', 'contactLabel', 'taskTitle', 'taskNotes'],
      }),
    );
    expect(exp1.status).toBe(201);
    const expBatchId = ((await exp1.json()) as { batch: { id: string } }).batch.id;

    const expChangedFilter = await exportsPost(
      jsonAuthed(`${APP_ORIGIN}/api/exports`, rep1, 'POST', {
        idempotencyKey: 'sec53_idem_key_01',
        selectedColumns: ['taskId'],
      }),
    );
    expect(expChangedFilter.status).toBe(409);

    const dlRes = await exportDownloadGet(
      authedRequest(`${APP_ORIGIN}/api/exports/${expBatchId}/download`, rep1),
      { params: Promise.resolve({ id: expBatchId }) },
    );
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get('content-disposition')).toContain('attachment');
    expect(dlRes.headers.get('cache-control')).toContain('no-store');
    const csvBody = await dlRes.text();
    // Every dangerous cell starts with neutralize quote `'`
    expect(csvBody).toContain("'+CMD|");
    expect(csvBody).toContain("'-2+3+cmd|calc");
    expect(csvBody).toContain("'@SUM(1,1)*cmd");
    expect(csvBody).toContain("'=10+0");
  });

  // Doc sources: 02-STANDARDS.md §S1 V5/V6/V7/V12/V16, §S3; TESTING_STRATEGY.md (ML-X-06)
  it('ML-X-05 & ML-X-06: enforces session rotation, logout invalidation, CSRF, login rate limit, security headers, no upload/fetch routes, and zero PII/note leakage in logs/URLs/errors', async () => {
    // 1. Session fixation defense: pre-existing session cookie rotates on re-login and prior token is invalidated
    const initialSession = await loginAs('rep1.alpha@example.test', APP_ORIGIN);
    const reLoginRes = await loginPost(
      new Request(`${APP_ORIGIN}/api/auth/login`, {
        method: 'POST',
        headers: {
          origin: APP_ORIGIN,
          cookie: initialSession.cookie,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          email: 'rep1.alpha@example.test',
          password: SYNTHETIC_SEED_PASSWORD,
        }),
      }),
    );
    expect(reLoginRes.status).toBe(200);
    const rotatedSetCookie = reLoginRes.headers.get('set-cookie') ?? '';
    const rotatedCookie = rotatedSetCookie.split(';')[0]!;
    expect(rotatedCookie).not.toBe(initialSession.cookie);
    expect(rotatedSetCookie).toContain('HttpOnly');
    expect(rotatedSetCookie).toContain('SameSite=Lax');

    // Old session token must now return 401
    const oldSessionProbe = await sessionGet(
      new Request(`${APP_ORIGIN}/api/auth/session`, {
        headers: { cookie: initialSession.cookie },
      }),
    );
    expect(oldSessionProbe.status).toBe(401);

    // 2. CSRF protection: missing CSRF token or cross-origin Origin header rejected with 403
    const rotatedCsrf = ((await reLoginRes.json()) as { csrfToken: string }).csrfToken;
    const missingCsrfRes = await callsPost(
      new Request(`${APP_ORIGIN}/api/calls`, {
        method: 'POST',
        headers: {
          origin: APP_ORIGIN,
          cookie: rotatedCookie,
          'content-type': 'application/json',
        },
        body: JSON.stringify({}),
      }),
    );
    expect(missingCsrfRes.status).toBe(403);

    const wrongOriginRes = await callsPost(
      new Request(`${APP_ORIGIN}/api/calls`, {
        method: 'POST',
        headers: {
          origin: 'https://attacker.example.test',
          cookie: rotatedCookie,
          'x-csrf-token': rotatedCsrf,
          'content-type': 'application/json',
        },
        body: JSON.stringify({}),
      }),
    );
    expect(wrongOriginRes.status).toBe(403);

    // 3. Logout invalidation
    const logoutRes = await logoutPost(
      new Request(`${APP_ORIGIN}/api/auth/logout`, {
        method: 'POST',
        headers: {
          origin: APP_ORIGIN,
          cookie: rotatedCookie,
          'x-csrf-token': rotatedCsrf,
        },
      }),
    );
    expect(logoutRes.status).toBe(200);

    const postLogoutProbe = await sessionGet(
      new Request(`${APP_ORIGIN}/api/auth/session`, {
        headers: { cookie: rotatedCookie },
      }),
    );
    expect(postLogoutProbe.status).toBe(401);

    // 4. Login rate limit (5 attempts / 60s -> 6th returns 429)
    for (let i = 0; i < 5; i += 1) {
      const badLogin = await loginPost(
        new Request(`${APP_ORIGIN}/api/auth/login`, {
          method: 'POST',
          headers: {
            origin: APP_ORIGIN,
            'x-forwarded-for': '203.0.113.77',
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            email: 'rep1.alpha@example.test',
            password: 'WrongPassword!123',
          }),
        }),
      );
      expect(badLogin.status).toBe(401);
    }
    const sixthLogin = await loginPost(
      new Request(`${APP_ORIGIN}/api/auth/login`, {
        method: 'POST',
        headers: {
          origin: APP_ORIGIN,
          'x-forwarded-for': '203.0.113.77',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          email: 'rep1.alpha@example.test',
          password: 'WrongPassword!123',
        }),
      }),
    );
    expect(sixthLogin.status).toBe(429);

    // 5. Security headers on JSON responses + no upload/webhook/SSRF routes exist
    expect(sixthLogin.headers.get('strict-transport-security')).toContain('max-age=');
    expect(sixthLogin.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(sixthLogin.headers.get('x-content-type-options')).toBe('nosniff');
    expect(sixthLogin.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(sixthLogin.headers.get('cache-control')).toContain('no-store');

    const bridge = createInProcessAppBridge(APP_ORIGIN);
    for (const forbiddenRoute of [
      '/api/upload',
      '/api/calls/upload',
      '/api/recordings',
      '/api/webhooks',
      '/api/proxy',
    ]) {
      const res = await bridge.dispatch(`${APP_ORIGIN}${forbiddenRoute}`, { method: 'POST' });
      expect(res.status, `${forbiddenRoute} must not exist`).toBe(404);
    }

    // 6. Privacy & error hygiene: create call + task + errors with unique canaries; verify zero leakage
    const freshLead = await loginAs('lead.alpha@example.test', APP_ORIGIN);
    const canaries = [
      'CANARY_SEC53_CONTACT_991',
      'CANARY_SEC53_PARTICIPANT_992',
      'CANARY_SEC53_CALLNOTE_993',
      'CANARY_SEC53_TASKTITLE_994',
      'CANARY_SEC53_TASKNOTE_995',
      SYNTHETIC_SEED_PASSWORD,
    ];

    const cRes = await callsPost(
      jsonAuthed(`${APP_ORIGIN}/api/calls`, freshLead, 'POST', {
        contactLabel: canaries[0],
        participants: canaries[1],
        calledAt: '2026-12-06T11:00:00.000Z',
        timeZone: 'Asia/Kolkata',
        notes: canaries[2],
        outcome: null,
      }),
    );
    expect(cRes.status).toBe(201);
    const cId = ((await cRes.json()) as { call: { id: string } }).call.id;

    const tRes = await callTasksPost(
      jsonAuthed(`${APP_ORIGIN}/api/calls/${cId}/tasks`, freshLead, 'POST', {
        title: canaries[3],
        notes: canaries[4],
        ownerId: 'usr_alpha_owner_01',
        dueAt: '2026-12-09T11:00:00.000Z',
        timeZone: 'Asia/Kolkata',
      }),
      { params: Promise.resolve({ id: cId }) },
    );
    expect(tRes.status).toBe(201);
    const tId = ((await tRes.json()) as { task: { id: string } }).task.id;

    // Trigger stale-version error carrying canary strings
    const errRes = await callPatch(
      jsonAuthed(`${APP_ORIGIN}/api/calls/${cId}`, freshLead, 'PATCH', {
        contactLabel: canaries[0],
        participants: canaries[1],
        calledAt: '2026-12-06T11:00:00.000Z',
        timeZone: 'Asia/Kolkata',
        notes: canaries[2],
        outcome: null,
        version: 99,
      }),
      { params: Promise.resolve({ id: cId }) },
    );
    expect(errRes.status).toBe(409);
    const errText = await errRes.text();
    expect(errText).not.toMatch(/at\s+\w+\s+\(/);

    const allLogsJoined = capturedLogs.join('\n');
    const auditRows = await db.query<{ actor: string; action: string; resource: string }>(
      `SELECT actor, action, resource FROM audit_entries`,
    );
    const allAuditJoined = JSON.stringify(auditRows.rows);

    for (const canary of canaries) {
      expect(allLogsJoined).not.toContain(canary);
      expect(errText).not.toContain(canary);
      expect(allAuditJoined).not.toContain(canary);
      expect(cId).not.toContain(canary);
      expect(tId).not.toContain(canary);
    }
  });
});
