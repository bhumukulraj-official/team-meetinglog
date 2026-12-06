import { requireAuthenticatedActor } from '@/domain/access/guard';
import { buildExpiredSessionCookie, revokeSessionByRequest } from '@/domain/access/session';
import { getDb } from '@/lib/db';
import { handleRouteError, jsonResponse } from '@/lib/http';

export async function POST(request: Request): Promise<Response> {
  try {
    const db = await getDb();
    await requireAuthenticatedActor(db, request, {
      requireCsrf: true,
      actionForAudit: 'auth.logout',
      resourceForAudit: 'session',
    });
    await revokeSessionByRequest(db, request);
    return jsonResponse({ ok: true }, 200, request, {
      'Set-Cookie': buildExpiredSessionCookie(request),
    });
  } catch (err) {
    return handleRouteError(err, request);
  }
}
