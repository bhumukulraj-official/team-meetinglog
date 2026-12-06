import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GET as callsGet, POST as callsPost } from '@/app/api/calls/route';
import { GET as callByIdGet, PATCH as callByIdPatch } from '@/app/api/calls/[id]/route';
import { setDbForTests, type Database } from '@/lib/db';
import { resetEnvCacheForTests } from '@/lib/env';
import { resetRateLimitsForTests } from '@/lib/rate-limit';
import { authedRequest, loginAs } from '../helpers/auth-client';
import { createTestDatabase, resetTestDatabase } from '../helpers/test-db';

const ORIGIN = 'https://meetinglog.example.test';

describe('Feature F1 typed call records (ML-F1-P, ML-F1-F)', () => {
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

  it('ML-F1-P rep creates a valid typed call record and sees it in the list with author, timeZone, and version', async () => {
    const rep = await loginAs('rep1.alpha@example.test', ORIGIN);

    const createRes = await callsPost(
      authedRequest(`${ORIGIN}/api/calls`, rep, {
        method: 'POST',
        body: JSON.stringify({
          contactLabel: 'Delta Components Synthetic',
          participants: 'Rohan, Kavita Synthetic',
          calledAt: '2026-12-05T09:00:00.000Z',
          timeZone: 'Asia/Kolkata',
          notes: 'Typed discovery notes covering pilot requirements.',
          outcome: 'Send follow-up task list',
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    const createdBody = (await createRes.json()) as {
      call: {
        id: string;
        authorId: string;
        timeZone: string;
        version: number;
        state: string;
        contactLabel: string;
      };
    };
    expect(createdBody.call.authorId).toBe(rep.userId);
    expect(createdBody.call.timeZone).toBe('Asia/Kolkata');
    expect(createdBody.call.version).toBe(1);
    expect(createdBody.call.state).toBe('call_recorded');

    const listRes = await callsGet(authedRequest(`${ORIGIN}/api/calls`, rep));
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      calls: Array<{ id: string; authorId: string; version: number; timeZone: string }>;
    };
    const found = listBody.calls.find((c) => c.id === createdBody.call.id);
    expect(found).toBeDefined();
    expect(found?.version).toBe(1);

    // Edit increments version to 2 and preserves content-free audit
    const editRes = await callByIdPatch(
      authedRequest(`${ORIGIN}/api/calls/${createdBody.call.id}`, rep, {
        method: 'PATCH',
        body: JSON.stringify({
          contactLabel: 'Delta Components Synthetic',
          participants: 'Rohan, Kavita Synthetic',
          calledAt: '2026-12-05T09:00:00.000Z',
          timeZone: 'Asia/Kolkata',
          notes: 'Updated typed summary after internal check.',
          outcome: 'Confirmed checklist',
          version: 1,
        }),
      }),
      { params: Promise.resolve({ id: createdBody.call.id }) },
    );
    expect(editRes.status).toBe(200);
    const editedBody = (await editRes.json()) as { call: { version: number; notes: string } };
    expect(editedBody.call.version).toBe(2);

    const audits = await db.query<{ action: string; resource: string }>(
      `SELECT action, resource FROM audit_entries WHERE resource = $1 ORDER BY timestamp ASC`,
      [`call:${createdBody.call.id}`],
    );
    expect(audits.rows.map((r) => r.action)).toEqual(['call.create', 'call.edit']);
  });

  it('ML-F1-F rejects invalid fields (422) and stale version (409) without mutating stored call', async () => {
    const rep = await loginAs('rep1.alpha@example.test', ORIGIN);

    const badCreate = await callsPost(
      authedRequest(`${ORIGIN}/api/calls`, rep, {
        method: 'POST',
        body: JSON.stringify({
          contactLabel: '',
          calledAt: 'not-a-date',
          timeZone: 'Asia/Kolkata',
          notes: '',
        }),
      }),
    );
    expect(badCreate.status).toBe(422);

    // First valid update moves call_alpha_01 from v1 -> v2
    const okPatch = await callByIdPatch(
      authedRequest(`${ORIGIN}/api/calls/call_alpha_01`, rep, {
        method: 'PATCH',
        body: JSON.stringify({
          contactLabel: 'Acme Logistics Synthetic',
          participants: 'Rohan, Priya Demo',
          calledAt: '2026-12-01T05:30:00Z',
          timeZone: 'Asia/Kolkata',
          notes: 'Version 2 valid update.',
          outcome: 'Updated outcome',
          version: 1,
        }),
      }),
      { params: Promise.resolve({ id: 'call_alpha_01' }) },
    );
    expect(okPatch.status).toBe(200);

    // Stale version 1 attempt must fail with 409 and leave version 2 notes intact
    const stalePatch = await callByIdPatch(
      authedRequest(`${ORIGIN}/api/calls/call_alpha_01`, rep, {
        method: 'PATCH',
        body: JSON.stringify({
          contactLabel: 'Overwritten Corp',
          participants: 'None',
          calledAt: '2026-12-01T05:30:00Z',
          timeZone: 'Asia/Kolkata',
          notes: 'Should never overwrite version 2.',
          outcome: null,
          version: 1,
        }),
      }),
      { params: Promise.resolve({ id: 'call_alpha_01' }) },
    );
    expect(stalePatch.status).toBe(409);

    const checkGet = await callByIdGet(authedRequest(`${ORIGIN}/api/calls/call_alpha_01`, rep), {
      params: Promise.resolve({ id: 'call_alpha_01' }),
    });
    const checkBody = (await checkGet.json()) as { call: { version: number; notes: string } };
    expect(checkBody.call.version).toBe(2);
    expect(checkBody.call.notes).toBe('Version 2 valid update.');
  });

  it('ML-F1-F denies task_owner on unrelated calls, anonymous users, and cross-team call IDs', async () => {
    const anonRes = await callsGet(new Request(`${ORIGIN}/api/calls`));
    expect(anonRes.status).toBe(401);

    const owner1 = await loginAs('owner1.alpha@example.test', ORIGIN);
    const ownerCreateRes = await callsPost(
      authedRequest(`${ORIGIN}/api/calls`, owner1, {
        method: 'POST',
        body: JSON.stringify({
          contactLabel: 'Owner Unauthorized Call',
          calledAt: '2026-12-05T10:00:00Z',
          timeZone: 'Asia/Kolkata',
          notes: 'Should fail.',
        }),
      }),
    );
    expect(ownerCreateRes.status).toBe(403);

    // call_alpha_03 has task owned by owner2, not owner1 -> unrelated call must return 403
    const ownerUnrelatedRes = await callByIdGet(
      authedRequest(`${ORIGIN}/api/calls/call_alpha_03`, owner1),
      { params: Promise.resolve({ id: 'call_alpha_03' }) },
    );
    expect(ownerUnrelatedRes.status).toBe(403);

    // Cross-team call_beta_01 accessed by rep1.alpha must return 404
    const rep1 = await loginAs('rep1.alpha@example.test', ORIGIN);
    const crossTeamRes = await callByIdGet(
      authedRequest(`${ORIGIN}/api/calls/call_beta_01`, rep1),
      { params: Promise.resolve({ id: 'call_beta_01' }) },
    );
    expect(crossTeamRes.status).toBe(404);
  });
});
