import { requireAuthenticatedActor } from '@/domain/access/guard';
import { listTasksForActor } from '@/domain/tasks/service';
import { getDb } from '@/lib/db';
import { handleRouteError, jsonResponse } from '@/lib/http';

export async function GET(request: Request): Promise<Response> {
  try {
    const db = await getDb();
    const actor = await requireAuthenticatedActor(db, request, {
      requireCsrf: false,
      actionForAudit: 'task.list',
      resourceForAudit: 'task:list',
    });
    const url = new URL(request.url);
    const result = await listTasksForActor(db, actor, url.searchParams);
    return jsonResponse(result, 200, request);
  } catch (err) {
    return handleRouteError(err, request);
  }
}
