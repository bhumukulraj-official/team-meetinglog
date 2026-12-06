import { getClock } from '@/lib/clock';
import type { Database } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { forbiddenError, notFoundError, unauthenticatedError } from '@/lib/errors';
import { newId } from '@/lib/id';
import { logEvent } from '@/lib/logger';
import { can } from './policy';
import { resolveSessionFromRequest, verifyCsrfToken } from './session';
import type { Action, AuthenticatedActor, ResourceContext } from './types';

export type DenialAuditHook = (
  db: Database,
  params: {
    businessId: string | null;
    actor: string;
    action: string;
    resource: string;
  },
) => Promise<void>;

const defaultDenialAuditHook: DenialAuditHook = async (db, params) => {
  logEvent('warn', 'access.denied', {
    businessId: params.businessId,
    actor: params.actor,
    action: params.action,
    resource: params.resource,
  });
  await db.query(
    `INSERT INTO audit_entries (id, business_id, actor, action, resource, outcome, timestamp)
     VALUES ($1, $2, $3, $4, $5, 'denied', $6)`,
    [
      newId('aud'),
      params.businessId,
      params.actor,
      params.action,
      params.resource,
      getClock().now().toISOString(),
    ],
  );
};

let denialAuditHook: DenialAuditHook | null = defaultDenialAuditHook;

export function registerDenialAuditHook(hook: DenialAuditHook | null): void {
  denialAuditHook = hook ?? defaultDenialAuditHook;
}

export function verifyMutationOrigin(request: Request): void {
  const origin = request.headers.get('origin');
  if (!origin) {
    return;
  }
  const env = getEnv();
  const allowedOrigin = new URL(env.APP_ORIGIN).origin;
  if (origin === allowedOrigin) {
    return;
  }
  if (env.ALLOW_PREVIEW_ORIGIN) {
    try {
      const parsed = new URL(origin);
      if (
        parsed.hostname.endsWith('.e2b.app') ||
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1'
      ) {
        return;
      }
    } catch {
      // fall through to forbidden
    }
  }
  throw forbiddenError('Cross-origin mutation rejected', 'CSRF_INVALID');
}

export async function requireAuthenticatedActor(
  db: Database,
  request: Request,
  options?: { requireCsrf?: boolean; actionForAudit?: string; resourceForAudit?: string },
): Promise<AuthenticatedActor> {
  const actor = await resolveSessionFromRequest(db, request);
  if (!actor) {
    if (denialAuditHook && options?.actionForAudit) {
      await denialAuditHook(db, {
        businessId: null,
        actor: 'anonymous',
        action: options.actionForAudit,
        resource: options.resourceForAudit ?? 'route',
      });
    }
    throw unauthenticatedError();
  }

  const isMutation =
    request.method === 'POST' ||
    request.method === 'PUT' ||
    request.method === 'PATCH' ||
    request.method === 'DELETE';

  if (options?.requireCsrf ?? isMutation) {
    verifyMutationOrigin(request);
    const csrfHeader = request.headers.get('x-csrf-token');
    if (!actor.csrfToken || !verifyCsrfToken(actor.csrfToken, csrfHeader)) {
      if (denialAuditHook) {
        await denialAuditHook(db, {
          businessId: actor.businessId,
          actor: actor.userId,
          action: options?.actionForAudit ?? 'csrf.verify',
          resource: options?.resourceForAudit ?? 'session',
        });
      }
      throw forbiddenError('Invalid or missing CSRF token', 'CSRF_INVALID');
    }
  }

  return actor;
}

export async function authorizeActor(
  db: Database,
  actor: AuthenticatedActor,
  action: Action,
  resource: ResourceContext,
  resourceLabel: string,
): Promise<void> {
  if (actor.businessId !== resource.businessId) {
    if (denialAuditHook) {
      await denialAuditHook(db, {
        businessId: actor.businessId,
        actor: actor.userId,
        action,
        resource: resourceLabel,
      });
    }
    throw notFoundError();
  }

  if (!can(actor, action, resource)) {
    if (denialAuditHook) {
      await denialAuditHook(db, {
        businessId: actor.businessId,
        actor: actor.userId,
        action,
        resource: resourceLabel,
      });
    }
    throw forbiddenError();
  }
}
