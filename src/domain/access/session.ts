import crypto from 'node:crypto';
import { verify } from '@node-rs/argon2';
import { getClock } from '@/lib/clock';
import type { Database } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { unauthenticatedError } from '@/lib/errors';
import { newId, randomToken, sha256Hex } from '@/lib/id';
import type { AuthenticatedActor, Role } from './types';

export const SESSION_COOKIE_NAME = 'ml_session';
const SESSION_DURATION_MS = 1000 * 60 * 60 * 12; // 12 hours

interface UserLoginRow {
  id: string;
  business_id: string;
  email: string;
  display_name: string;
  password_hash: string;
  role: Exclude<Role, 'anonymous'>;
  active: boolean;
}

interface SessionLookupRow {
  session_id: string;
  csrf_token: string;
  expires_at: Date;
  user_id: string;
  business_id: string;
  email: string;
  display_name: string;
  role: Exclude<Role, 'anonymous'>;
  active: boolean;
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  if (!cookieHeader) {
    return {};
  }
  const out: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) {
      continue;
    }
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      out[key] = decodeURIComponent(val);
    }
  }
  return out;
}

export function buildSessionSetCookie(rawToken: string, request?: Request): string {
  const env = getEnv();
  const forwardedProto = request?.headers.get('x-forwarded-proto') ?? '';
  const isHttps =
    env.NODE_ENV === 'production' ||
    env.APP_ORIGIN.startsWith('https://') ||
    forwardedProto === 'https';

  const sameSite = env.ALLOW_PREVIEW_ORIGIN && isHttps ? 'None' : 'Lax';
  const maxAge = Math.floor(SESSION_DURATION_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    `SameSite=${sameSite}`,
    `Max-Age=${maxAge}`,
  ];
  if (isHttps) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function buildExpiredSessionCookie(request?: Request): string {
  const env = getEnv();
  const forwardedProto = request?.headers.get('x-forwarded-proto') ?? '';
  const isHttps =
    env.NODE_ENV === 'production' ||
    env.APP_ORIGIN.startsWith('https://') ||
    forwardedProto === 'https';
  const sameSite = env.ALLOW_PREVIEW_ORIGIN && isHttps ? 'None' : 'Lax';
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    `SameSite=${sameSite}`,
    'Max-Age=0',
  ];
  if (isHttps) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export async function authenticateWithPassword(
  db: Database,
  email: string,
  password: string,
  priorCookieToken?: string,
): Promise<{
  actor: AuthenticatedActor;
  rawToken: string;
  csrfToken: string;
}> {
  const normalizedEmail = email.trim().toLowerCase();
  const userRes = await db.query<UserLoginRow>(
    `SELECT id, business_id, email, display_name, password_hash, role, active
     FROM users
     WHERE lower(email) = $1
     LIMIT 1`,
    [normalizedEmail],
  );

  const user = userRes.rows[0];
  if (!user || !user.active) {
    throw unauthenticatedError('Invalid email or password');
  }

  const valid = await verify(user.password_hash, password);
  if (!valid) {
    throw unauthenticatedError('Invalid email or password');
  }

  const now = getClock().now();
  const expiresAt = new Date(now.getTime() + SESSION_DURATION_MS);
  const rawToken = randomToken(32);
  const tokenHash = sha256Hex(`${rawToken}:${getEnv().SESSION_SECRET}`);
  const csrfToken = randomToken(24);
  const sessionId = newId('ses');

  await db.withTransaction(async (tx) => {
    if (priorCookieToken) {
      const oldHash = sha256Hex(`${priorCookieToken}:${getEnv().SESSION_SECRET}`);
      await tx.query(
        `UPDATE sessions SET revoked_at = $1 WHERE token_hash = $2 AND revoked_at IS NULL`,
        [now.toISOString(), oldHash],
      );
    }

    await tx.query(
      `INSERT INTO sessions (id, business_id, user_id, token_hash, csrf_token, expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        sessionId,
        user.business_id,
        user.id,
        tokenHash,
        csrfToken,
        expiresAt.toISOString(),
        now.toISOString(),
      ],
    );
  });

  return {
    actor: {
      userId: user.id,
      businessId: user.business_id,
      role: user.role,
      active: true,
      email: user.email,
      displayName: user.display_name,
      sessionId,
      csrfToken,
    },
    rawToken,
    csrfToken,
  };
}

export async function resolveSessionFromRequest(
  db: Database,
  request: Request,
): Promise<AuthenticatedActor | null> {
  const cookies = parseCookies(request.headers.get('cookie'));
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) {
    return null;
  }

  const tokenHash = sha256Hex(`${rawToken}:${getEnv().SESSION_SECRET}`);
  const now = getClock().now();
  const res = await db.query<SessionLookupRow>(
    `SELECT
       s.id AS session_id,
       s.csrf_token,
       s.expires_at,
       u.id AS user_id,
       u.business_id,
       u.email,
       u.display_name,
       u.role,
       u.active
     FROM sessions s
     INNER JOIN users u ON u.business_id = s.business_id AND u.id = s.user_id
     WHERE s.token_hash = $1
       AND s.revoked_at IS NULL
       AND s.expires_at > $2
     LIMIT 1`,
    [tokenHash, now.toISOString()],
  );

  const row = res.rows[0];
  if (!row || !row.active) {
    return null;
  }

  return {
    userId: row.user_id,
    businessId: row.business_id,
    role: row.role,
    active: true,
    email: row.email,
    displayName: row.display_name,
    sessionId: row.session_id,
    csrfToken: row.csrf_token,
  };
}

export async function revokeSessionByRequest(db: Database, request: Request): Promise<void> {
  const cookies = parseCookies(request.headers.get('cookie'));
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) {
    return;
  }
  const tokenHash = sha256Hex(`${rawToken}:${getEnv().SESSION_SECRET}`);
  await db.query(
    `UPDATE sessions SET revoked_at = $1 WHERE token_hash = $2 AND revoked_at IS NULL`,
    [getClock().now().toISOString(), tokenHash],
  );
}

export function verifyCsrfToken(expected: string, provided: string | null): boolean {
  if (!provided || provided.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(provided, 'utf8'));
}
