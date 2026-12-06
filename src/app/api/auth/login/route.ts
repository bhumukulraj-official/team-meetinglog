import { z } from 'zod';
import { verifyMutationOrigin } from '@/domain/access/guard';
import {
  SESSION_COOKIE_NAME,
  authenticateWithPassword,
  buildSessionSetCookie,
  parseCookies,
} from '@/domain/access/session';
import { getDb } from '@/lib/db';
import { validationError } from '@/lib/errors';
import { handleRouteError, jsonResponse } from '@/lib/http';
import { enforceRateLimit } from '@/lib/rate-limit';

const loginSchema = z
  .object({
    email: z.string().email('Valid email is required').max(320),
    password: z.string().min(1, 'Password is required').max(256),
  })
  .strict();

export async function POST(request: Request): Promise<Response> {
  try {
    verifyMutationOrigin(request);
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw validationError('Request body must be valid JSON');
    }

    const parsed = loginSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw validationError('Invalid login credentials format');
    }

    const forwardedFor = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
    const rateKey = `login:${forwardedFor}:${parsed.data.email.trim().toLowerCase()}`;
    enforceRateLimit(rateKey, 5, 60_000);

    const db = await getDb();
    const cookies = parseCookies(request.headers.get('cookie'));
    const priorToken = cookies[SESSION_COOKIE_NAME];

    const { actor, rawToken, csrfToken } = await authenticateWithPassword(
      db,
      parsed.data.email,
      parsed.data.password,
      priorToken,
    );

    return jsonResponse(
      {
        user: {
          id: actor.userId,
          businessId: actor.businessId,
          email: actor.email,
          displayName: actor.displayName,
          role: actor.role,
        },
        csrfToken,
      },
      200,
      request,
      {
        'Set-Cookie': buildSessionSetCookie(rawToken, request),
      },
    );
  } catch (err) {
    return handleRouteError(err, request);
  }
}
