import { POST as loginPost } from '@/app/api/auth/login/route';
import { SYNTHETIC_SEED_PASSWORD } from '../../scripts/seed';

export interface TestSession {
  cookie: string;
  csrfToken: string;
  userId: string;
  businessId: string;
  role: string;
}

export async function loginAs(
  email: string,
  origin = 'https://meetinglog.example.test',
): Promise<TestSession> {
  const res = await loginPost(
    new Request(`${origin}/api/auth/login`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin,
      },
      body: JSON.stringify({
        email,
        password: SYNTHETIC_SEED_PASSWORD,
      }),
    }),
  );
  if (res.status !== 200) {
    throw new Error(`Test login failed for ${email}: status ${res.status}`);
  }
  const cookie = (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  const body = (await res.json()) as {
    csrfToken: string;
    user: { id: string; businessId: string; role: string };
  };
  return {
    cookie,
    csrfToken: body.csrfToken,
    userId: body.user.id,
    businessId: body.user.businessId,
    role: body.user.role,
  };
}

export function authedRequest(
  url: string,
  session: TestSession,
  init: RequestInit = {},
  origin = 'https://meetinglog.example.test',
): Request {
  const method = (init.method ?? 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  headers.set('cookie', session.cookie);
  if (method !== 'GET' && method !== 'HEAD') {
    headers.set('origin', origin);
    headers.set('x-csrf-token', session.csrfToken);
    if (init.body && !headers.has('content-type')) {
      headers.set('content-type', 'application/json');
    }
  }
  return new Request(url, { ...init, method, headers });
}
