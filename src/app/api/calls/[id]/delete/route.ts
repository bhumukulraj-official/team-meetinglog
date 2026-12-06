import { requireAuthenticatedActor } from '@/domain/access/guard';
import { softDeleteCall } from '@/domain/history/service';
import { getDb } from '@/lib/db';
import { validationError } from '@/lib/errors';
import { handleRouteError, jsonResponse } from '@/lib/http';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  try {
    const { id: callId } = await context.params;
    const db = await getDb();
    const actor = await requireAuthenticatedActor(db, request, {
      requireCsrf: true,
      actionForAudit: 'call.delete',
      resourceForAudit: `call:${callId}`,
    });

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw validationError('Request body must be valid JSON');
    }

    const call = await softDeleteCall(db, actor, callId, rawBody);
    return jsonResponse({ call }, 200, request);
  } catch (err) {
    return handleRouteError(err, request);
  }
}
