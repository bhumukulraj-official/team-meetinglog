import { requireAuthenticatedActor } from '@/domain/access/guard';
import { approveTaskOnBoard } from '@/domain/board/service';
import { getDb } from '@/lib/db';
import { validationError } from '@/lib/errors';
import { handleRouteError, jsonResponse } from '@/lib/http';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  try {
    const { id: taskId } = await context.params;
    const db = await getDb();
    const actor = await requireAuthenticatedActor(db, request, {
      requireCsrf: true,
      actionForAudit: 'task.approve',
      resourceForAudit: `task:${taskId}`,
    });

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw validationError('Request body must be valid JSON');
    }

    const result = await approveTaskOnBoard(db, actor, taskId, rawBody);
    return jsonResponse(result, 200, request);
  } catch (err) {
    return handleRouteError(err, request);
  }
}
