import { requireAuthenticatedActor } from '@/domain/access/guard';
import { getScopedHistorySummary } from '@/domain/history/service';
import { getDb } from '@/lib/db';
import { handleRouteError, jsonResponse } from '@/lib/http';

export async function GET(request: Request): Promise<Response> {
  try {
    const db = await getDb();
    const actor = await requireAuthenticatedActor(db, request, {
      requireCsrf: false,
      actionForAudit: 'history.read',
      resourceForAudit: 'history:summary',
    });
    const url = new URL(request.url);
    const summary = await getScopedHistorySummary(db, actor, url.searchParams);
    return jsonResponse(summary, 200, request);
  } catch (err) {
    return handleRouteError(err, request);
  }
}
