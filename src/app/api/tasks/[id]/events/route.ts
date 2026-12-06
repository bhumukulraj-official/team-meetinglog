import { requireAuthenticatedActor } from '@/domain/access/guard';
import { listTaskEvents } from '@/domain/board/service';
import { getDb } from '@/lib/db';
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
      actionForAudit: 'history.read',
      resourceForAudit: `task:${taskId}`,
    });
    const events = await listTaskEvents(db, actor, taskId);
    return jsonResponse({ events }, 200, request);
  } catch (err) {
    return handleRouteError(err, request);
  }
}
