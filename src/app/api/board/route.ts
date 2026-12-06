import { requireAuthenticatedActor } from '@/domain/access/guard';
import { getBoardReadModel } from '@/domain/board/service';
import { getDb } from '@/lib/db';
import { handleRouteError, jsonResponse } from '@/lib/http';

export async function GET(request: Request): Promise<Response> {
  try {
    const db = await getDb();
    const actor = await requireAuthenticatedActor(db, request, {
      requireCsrf: false,
      actionForAudit: 'board.read',
      resourceForAudit: 'board:view',
    });
    const url = new URL(request.url);
    const result = await getBoardReadModel(db, actor, url.searchParams);
    return jsonResponse(result, 200, request);
  } catch (err) {
    return handleRouteError(err, request);
  }
}
