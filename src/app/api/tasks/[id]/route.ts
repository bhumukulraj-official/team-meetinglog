import { requireAuthenticatedActor } from '@/domain/access/guard';
import { getTaskById, updateTaskRecord } from '@/domain/tasks/service';
import { getDb } from '@/lib/db';
import { validationError } from '@/lib/errors';
import { handleRouteError, jsonResponse } from '@/lib/http';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  try {
    const { id: taskId } = await context.params;
    const db = await getDb();
    const actor = await requireAuthenticatedActor(db, request, {
      requireCsrf: false,
      actionForAudit: 'task.read',
      resourceForAudit: `task:${taskId}`,
    });
    const result = await getTaskById(db, actor, taskId);
    return jsonResponse(result, 200, request);
  } catch (err) {
    return handleRouteError(err, request);
  }
}

export async function PATCH(request: Request, context: RouteContext): Promise<Response> {
  try {
    const { id: taskId } = await context.params;
    const db = await getDb();
    const actor = await requireAuthenticatedActor(db, request, {
      requireCsrf: true,
      actionForAudit: 'task.edit',
      resourceForAudit: `task:${taskId}`,
    });

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw validationError('Request body must be valid JSON');
    }

    const result = await updateTaskRecord(db, actor, taskId, rawBody);
    return jsonResponse(result, 200, request);
  } catch (err) {
    return handleRouteError(err, request);
  }
}
