import { requireAuthenticatedActor } from '@/domain/access/guard';
import { getDb } from '@/lib/db';
import { handleRouteError, jsonResponse } from '@/lib/http';

export async function GET(request: Request): Promise<Response> {
  try {
    const db = await getDb();
    const actor = await requireAuthenticatedActor(db, request, {
      requireCsrf: false,
      actionForAudit: 'auth.session',
      resourceForAudit: 'session',
    });
    return jsonResponse(
      {
        user: {
          id: actor.userId,
          businessId: actor.businessId,
          email: actor.email,
          displayName: actor.displayName,
          role: actor.role,
        },
        csrfToken: actor.csrfToken,
      },
      200,
      request,
    );
  } catch (err) {
    return handleRouteError(err, request);
  }
}
