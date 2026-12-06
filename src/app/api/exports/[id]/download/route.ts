import { requireAuthenticatedActor } from '@/domain/access/guard';
import { downloadExportCsv } from '@/domain/exports/service';
import { getDb } from '@/lib/db';
import { buildSecurityHeaders, handleRouteError, resolveRequestId } from '@/lib/http';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  try {
    const { id: batchId } = await context.params;
    const db = await getDb();
    const actor = await requireAuthenticatedActor(db, request, {
      requireCsrf: false,
      actionForAudit: 'export.download',
      resourceForAudit: `export:${batchId}`,
    });

    const { filename, content } = await downloadExportCsv(db, actor, batchId);
    const requestId = resolveRequestId(request);
    const headers = {
      ...buildSecurityHeaders(requestId),
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'private, no-store',
    };

    return new Response(content, { status: 200, headers });
  } catch (err) {
    return handleRouteError(err, request);
  }
}
