import { requireAuthenticatedActor } from '@/domain/access/guard';
import { getCallRecordById, updateCallRecord } from '@/domain/calls/service';
import { getDb } from '@/lib/db';
import { validationError } from '@/lib/errors';
import { handleRouteError, jsonResponse } from '@/lib/http';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  try {
    const { id } = await context.params;
    const db = await getDb();
    const actor = await requireAuthenticatedActor(db, request, {
      requireCsrf: false,
      actionForAudit: 'call.read',
      resourceForAudit: `call:${id}`,
    });
    const call = await getCallRecordById(db, actor, id);
    return jsonResponse({ call }, 200, request);
  } catch (err) {
    return handleRouteError(err, request);
  }
}

export async function PATCH(request: Request, context: RouteContext): Promise<Response> {
  try {
    const { id } = await context.params;
    const db = await getDb();
    const actor = await requireAuthenticatedActor(db, request, {
      requireCsrf: true,
      actionForAudit: 'call.edit',
      resourceForAudit: `call:${id}`,
    });

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw validationError('Request body must be valid JSON');
    }

    const call = await updateCallRecord(db, actor, id, rawBody);
    return jsonResponse({ call }, 200, request);
  } catch (err) {
    return handleRouteError(err, request);
  }
}
