import crypto from 'node:crypto';
import { getEnv } from './env';
import { AppError } from './errors';
import { logEvent } from './logger';

export function resolveRequestId(request?: Request): string {
  const incoming = request?.headers.get('x-request-id');
  if (incoming && /^[A-Za-z0-9_-]{4,64}$/.test(incoming)) {
    return incoming;
  }
  return `req_${crypto.randomBytes(8).toString('hex')}`;
}

export function buildSecurityHeaders(requestId: string): Record<string, string> {
  const env = getEnv();
  const frameAncestors = env.CSP_FRAME_ANCESTORS;
  const csp = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${frameAncestors}`,
  ].join('; ');

  const headers: Record<string, string> = {
    'x-request-id': requestId,
    'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
    'Content-Security-Policy': csp,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cache-Control': 'no-store',
  };

  if (frameAncestors === "'none'") {
    headers['X-Frame-Options'] = 'DENY';
  }

  return headers;
}

export function jsonResponse(
  body: unknown,
  status = 200,
  request?: Request,
  extraHeaders?: Record<string, string>,
): Response {
  const requestId = resolveRequestId(request);
  const headers = {
    'content-type': 'application/json; charset=utf-8',
    ...buildSecurityHeaders(requestId),
    ...extraHeaders,
  };
  return new Response(JSON.stringify(body), { status, headers });
}

export function handleRouteError(
  err: unknown,
  request?: Request,
  onUnexpectedError?: (err: unknown, requestId: string) => void,
): Response {
  const requestId = resolveRequestId(request);
  if (err instanceof AppError) {
    if (err.status === 409 || err.status === 422 || err.status === 429) {
      logEvent('warn', 'request.rejected', {
        requestId,
        status: err.status,
        code: err.code,
      });
    }
    return jsonResponse(
      {
        error: {
          code: err.code,
          message: err.message,
          requestId,
          ...(err.details ? { details: err.details } : {}),
        },
      },
      err.status,
      request,
      { 'x-request-id': requestId },
    );
  }

  logEvent('error', 'request.unhandled_error', { requestId });
  onUnexpectedError?.(err, requestId);
  return jsonResponse(
    {
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected server error occurred',
        requestId,
      },
    },
    500,
    request,
    { 'x-request-id': requestId },
  );
}
