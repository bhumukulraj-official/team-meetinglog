import { requireAuthenticatedActor } from '@/domain/access/guard';
import { createTaskForCall, listTasksForCall } from '@/domain/tasks/service';
import { getDb } from '@/lib/db';
import { validationError } from '@/lib/errors';
import { handleRouteError, jsonResponse } from '@/lib/http';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  try {
    const { id: callId } = await context.params;
    const db = await getDb();
    const actor = await requireAuthenticatedActor(db, request, {
      requireCsrf: false,
      actionForAudit: 'call.tasks.list',
      resourceForAudit: `call:${callId}`,
    });
    const tasks = await listTasksForCall(db, actor, callId);
    return jsonResponse({ tasks }, 200, request);
  } catch (err) {
    return handleRouteError(err, request);
  }
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  try {
    const { id: callId } = await context.params;
    const db = await getDb();
    const actor = await requireAuthenticatedActor(db, request, {
      requireCsrf: true,
      actionForAudit: 'task.create',
      resourceForAudit: `call:${callId}`,
    });

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw validationError('Request body must be valid JSON');
    }

    const result = await createTaskForCall(db, actor, callId, rawBody);
    return jsonResponse(result, 201, request);
  } catch (err) {
    return handleRouteError(err, request);
  }
}
