import { jsonResponse } from '@/lib/http';

export async function GET(request: Request): Promise<Response> {
  return jsonResponse({ status: 'ok' }, 200, request);
}
