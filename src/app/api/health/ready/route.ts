import { getDb } from '@/lib/db';
import { jsonResponse, resolveRequestId } from '@/lib/http';
import { logEvent } from '@/lib/logger';

export async function GET(request: Request): Promise<Response> {
  const requestId = resolveRequestId(request);
  try {
    const db = await getDb();
    await db.query('SELECT 1 AS ok');
    return jsonResponse({ status: 'ready' }, 200, request, { 'x-request-id': requestId });
  } catch {
    logEvent('error', 'health.readiness.failed', { requestId });
    return jsonResponse(
      {
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Database readiness check failed',
          requestId,
        },
      },
      503,
      request,
      { 'x-request-id': requestId },
    );
  }
}
