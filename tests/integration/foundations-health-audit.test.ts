import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GET as liveGet } from '@/app/api/health/live/route';
import { GET as readyGet } from '@/app/api/health/ready/route';
import { GET as membersGet } from '@/app/api/team/members/route';
import { authorizeActor } from '@/domain/access/guard';
import { wireDenialAudit } from '@/domain/audit/record-audit';
import { setDbForTests, type Database } from '@/lib/db';
import { resetEnvCacheForTests } from '@/lib/env';
import { createTestDatabase, resetTestDatabase } from '../helpers/test-db';

describe('ML-X-06 health probes, security headers, and content-free denial auditing', () => {
  let db: Database;

  beforeAll(async () => {
    process.env.APP_ORIGIN = 'https://meetinglog.example.test';
    process.env.DATABASE_URL = 'pglite://memory';
    process.env.SESSION_SECRET = 'synthetic-test-session-secret-minimum-32-chars';
    resetEnvCacheForTests();
    db = await createTestDatabase();
    setDbForTests(db);
    wireDenialAudit();
  });

  beforeEach(async () => {
    setDbForTests(db);
    await resetTestDatabase(db);
  });

  afterAll(async () => {
    setDbForTests(null);
    await db.close();
  });

  it('serves liveness 200 and readiness 200 when database is healthy, and 503 when database fails', async () => {
    const liveRes = await liveGet(
      new Request('https://meetinglog.example.test/api/health/live', {
        headers: { 'x-request-id': 'req_health_live' },
      }),
    );
    expect(liveRes.status).toBe(200);
    expect(liveRes.headers.get('x-request-id')).toBe('req_health_live');
    expect(liveRes.headers.get('Strict-Transport-Security')).toContain('max-age=');

    const readyRes = await readyGet(
      new Request('https://meetinglog.example.test/api/health/ready'),
    );
    expect(readyRes.status).toBe(200);

    const brokenDb: Database = {
      query: async () => {
        throw new Error('database unreachable');
      },
      execMulti: async () => undefined,
      withTransaction: async () => {
        throw new Error('database unreachable');
      },
      setQueryObserver: () => undefined,
      close: async () => undefined,
    };
    setDbForTests(brokenDb);

    const brokenReadyRes = await readyGet(
      new Request('https://meetinglog.example.test/api/health/ready'),
    );
    expect(brokenReadyRes.status).toBe(503);
  });

  it('ML-X-06 writes content-free AuditEntry rows for anonymous and forbidden/cross-team denials', async () => {
    const anonRes = await membersGet(
      new Request('https://meetinglog.example.test/api/team/members'),
    );
    expect(anonRes.status).toBe(401);

    await expect(
      authorizeActor(
        db,
        {
          userId: 'usr_alpha_owner_01',
          businessId: 'biz_alpha',
          role: 'task_owner',
          active: true,
        },
        'export:create',
        { businessId: 'biz_alpha' },
        'export:batch',
      ),
    ).rejects.toMatchObject({ status: 403 });

    await expect(
      authorizeActor(
        db,
        {
          userId: 'usr_alpha_rep_01',
          businessId: 'biz_alpha',
          role: 'rep',
          active: true,
        },
        'call:read',
        { businessId: 'biz_beta', authorId: 'usr_beta_rep_01' },
        'call:call_beta_01',
      ),
    ).rejects.toMatchObject({ status: 404 });

    const audits = await db.query<{
      actor: string;
      action: string;
      resource: string;
      outcome: string;
    }>(
      `SELECT actor, action, resource, outcome
       FROM audit_entries
       WHERE outcome = 'denied'
       ORDER BY timestamp ASC, id ASC`,
    );

    expect(audits.rows.length).toBe(3);
    expect(audits.rows.map((r) => r.actor)).toEqual([
      'anonymous',
      'usr_alpha_owner_01',
      'usr_alpha_rep_01',
    ]);
  });
});
