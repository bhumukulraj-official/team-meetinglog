import { requireAuthenticatedActor } from '@/domain/access/guard';
import { createCallRecord, listCallRecords } from '@/domain/calls/service';
import { getDb } from '@/lib/db';
import { validationError } from '@/lib/errors';
import { handleRouteError, jsonResponse } from '@/lib/http';

export async function GET(request: Request): Promise<Response> {
  try {
    const db = await getDb();
    const actor = await requireAuthenticatedActor(db, request, {
      requireCsrf: false,
      actionForAudit: 'call.list',
      resourceForAudit: 'call:list',
    });
    const url = new URL(request.url);
    const result = await listCallRecords(db, actor, url.searchParams);
    return jsonResponse(result, 200, request);
  } catch (err) {
    return handleRouteError(err, request);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const db = await getDb();
    const actor = await requireAuthenticatedActor(db, request, {
      requireCsrf: true,
      actionForAudit: 'call.create',
      resourceForAudit: 'call:new',
    });

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw validationError('Request body must be valid JSON');
    }

    const call = await createCallRecord(db, actor, rawBody);
    return jsonResponse({ call }, 201, request);
  } catch (err) {
    return handleRouteError(err, request);
  }
}
