import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as loginPost } from '@/app/api/auth/login/route';
import { POST as logoutPost } from '@/app/api/auth/logout/route';
import { GET as sessionGet } from '@/app/api/auth/session/route';
import { GET as membersGet } from '@/app/api/team/members/route';
import { setDbForTests, type Database } from '@/lib/db';
import { resetEnvCacheForTests } from '@/lib/env';
import { resetRateLimitsForTests } from '@/lib/rate-limit';
import { provisionTeamAndUser, deactivateUser } from '../../scripts/provision';
import { SYNTHETIC_SEED_PASSWORD } from '../../scripts/seed';
import { createTestDatabase, resetTestDatabase } from '../helpers/test-db';

function extractCookiePair(setCookieHeader: string | null): string {
  expect(setCookieHeader).toBeTruthy();
  return (setCookieHeader ?? '').split(';')[0] ?? '';
}

describe('ML-X-02 and ML-X-05 authentication, sessions, CSRF, rate limit, and provisioning', () => {
  let db: Database;

  beforeAll(async () => {
    process.env.APP_ORIGIN = 'https://meetinglog.example.test';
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

  it('ML-X-05 returns 401 on protected routes for anonymous requests', async () => {
    const req = new Request('https://meetinglog.example.test/api/team/members');
    const res = await membersGet(req);
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('UNAUTHENTICATED');
  });

  it('issues secure HttpOnly session cookie, rotates session on re-login, enforces CSRF on logout, and invalidates on logout', async () => {
    const loginReq1 = new Request('https://meetinglog.example.test/api/auth/login', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://meetinglog.example.test',
      },
      body: JSON.stringify({
        email: 'rep1.alpha@example.test',
        password: SYNTHETIC_SEED_PASSWORD,
      }),
    });
    const loginRes1 = await loginPost(loginReq1);
    expect(loginRes1.status).toBe(200);
    const setCookie1 = loginRes1.headers.get('set-cookie');
    expect(setCookie1).toContain('HttpOnly');
    expect(setCookie1).toContain('SameSite=Lax');
    expect(setCookie1).toContain('Secure');
    const cookie1 = extractCookiePair(setCookie1);
    const data1 = (await loginRes1.json()) as { csrfToken: string; user: { id: string } };
    expect(data1.user.id).toBe('usr_alpha_rep_01');

    // Re-login with existing cookie rotates session and revokes old session
    const loginReq2 = new Request('https://meetinglog.example.test/api/auth/login', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://meetinglog.example.test',
        cookie: cookie1,
      },
      body: JSON.stringify({
        email: 'rep1.alpha@example.test',
        password: SYNTHETIC_SEED_PASSWORD,
      }),
    });
    const loginRes2 = await loginPost(loginReq2);
    expect(loginRes2.status).toBe(200);
    const cookie2 = extractCookiePair(loginRes2.headers.get('set-cookie'));
    expect(cookie2).not.toBe(cookie1);
    const data2 = (await loginRes2.json()) as { csrfToken: string };

    // Old session cookie is now rejected
    const staleSessionRes = await membersGet(
      new Request('https://meetinglog.example.test/api/team/members', {
        headers: { cookie: cookie1 },
      }),
    );
    expect(staleSessionRes.status).toBe(401);

    // Mutation without CSRF token fails with 403
    const missingCsrfLogout = await logoutPost(
      new Request('https://meetinglog.example.test/api/auth/logout', {
        method: 'POST',
        headers: {
          cookie: cookie2,
          origin: 'https://meetinglog.example.test',
        },
      }),
    );
    expect(missingCsrfLogout.status).toBe(403);

    // Logout with valid CSRF token revokes session
    const validLogout = await logoutPost(
      new Request('https://meetinglog.example.test/api/auth/logout', {
        method: 'POST',
        headers: {
          cookie: cookie2,
          origin: 'https://meetinglog.example.test',
          'x-csrf-token': data2.csrfToken,
        },
      }),
    );
    expect(validLogout.status).toBe(200);

    const afterLogout = await sessionGet(
      new Request('https://meetinglog.example.test/api/auth/session', {
        headers: { cookie: cookie2 },
      }),
    );
    expect(afterLogout.status).toBe(401);
  });

  it('rate limits repeated failed login attempts with 429', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const res = await loginPost(
        new Request('https://meetinglog.example.test/api/auth/login', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin: 'https://meetinglog.example.test',
            'x-forwarded-for': '203.0.113.10',
          },
          body: JSON.stringify({
            email: 'rep1.alpha@example.test',
            password: 'wrong-password-attempt',
          }),
        }),
      );
      expect(res.status).toBe(401);
    }

    const blocked = await loginPost(
      new Request('https://meetinglog.example.test/api/auth/login', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'https://meetinglog.example.test',
          'x-forwarded-for': '203.0.113.10',
        },
        body: JSON.stringify({
          email: 'rep1.alpha@example.test',
          password: 'wrong-password-attempt',
        }),
      }),
    );
    expect(blocked.status).toBe(429);
  });

  it('provisions a synthetic user and invalidates active sessions upon user deactivation', async () => {
    await provisionTeamAndUser(db, {
      businessId: 'biz_alpha',
      businessSlug: 'alpha-sales-synthetic',
      businessName: 'Northstar Synthetic B2B Team',
      userId: 'usr_alpha_temp_01',
      email: 'temp.rep@example.test',
      displayName: 'Temp Rep (Synthetic)',
      password: SYNTHETIC_SEED_PASSWORD,
      role: 'rep',
    });

    const loginRes = await loginPost(
      new Request('https://meetinglog.example.test/api/auth/login', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'https://meetinglog.example.test',
        },
        body: JSON.stringify({
          email: 'temp.rep@example.test',
          password: SYNTHETIC_SEED_PASSWORD,
        }),
      }),
    );
    expect(loginRes.status).toBe(200);
    const cookie = extractCookiePair(loginRes.headers.get('set-cookie'));

    await deactivateUser(db, 'biz_alpha', 'usr_alpha_temp_01');

    const checkRes = await membersGet(
      new Request('https://meetinglog.example.test/api/team/members', {
        headers: { cookie },
      }),
    );
    expect(checkRes.status).toBe(401);
  });
});
