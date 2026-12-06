import { requireAuthenticatedActor } from '@/domain/access/guard';
import { createApprovedCsvExport, listExportBatches } from '@/domain/exports/service';
import { getDb } from '@/lib/db';
import { validationError } from '@/lib/errors';
import { handleRouteError, jsonResponse } from '@/lib/http';

export async function GET(request: Request): Promise<Response> {
  try {
    const db = await getDb();
    const actor = await requireAuthenticatedActor(db, request, {
      requireCsrf: false,
      actionForAudit: 'export.list',
      resourceForAudit: 'export:list',
    });
    const batches = await listExportBatches(db, actor);
    return jsonResponse({ batches }, 200, request);
  } catch (err) {
    return handleRouteError(err, request);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const db = await getDb();
    const actor = await requireAuthenticatedActor(db, request, {
      requireCsrf: true,
      actionForAudit: 'export.create',
      resourceForAudit: 'export:batch',
    });

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw validationError('Request body must be valid JSON');
    }

    const result = await createApprovedCsvExport(db, actor, rawBody);
    return jsonResponse(result, result.replayed ? 200 : 201, request);
  } catch (err) {
    return handleRouteError(err, request);
  }
}
