import { registerDenialAuditHook } from '@/domain/access/guard';
import { getClock } from '@/lib/clock';
import type { DbQueryable } from '@/lib/db';
import { newId } from '@/lib/id';
import { logEvent } from '@/lib/logger';

export type AuditOutcome = 'succeeded' | 'denied' | 'failed';

export interface RecordAuditParams {
  businessId: string | null;
  actor: string;
  action: string;
  resource: string;
  outcome: AuditOutcome;
}

// ML-05 & S1: Audit rows hold actor, action, resource, timestamp, and outcome only (never content).
export async function recordAudit(tx: DbQueryable, params: RecordAuditParams): Promise<string> {
  const id = newId('aud');
  const timestamp = getClock().now().toISOString();
  await tx.query(
    `INSERT INTO audit_entries (id, business_id, actor, action, resource, outcome, timestamp)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      id,
      params.businessId,
      params.actor,
      params.action,
      params.resource,
      params.outcome,
      timestamp,
    ],
  );
  return id;
}

let wired = false;

export function wireDenialAudit(): void {
  if (wired) {
    return;
  }
  registerDenialAuditHook(async (db, params) => {
    logEvent('warn', 'access.denied', {
      businessId: params.businessId,
      actor: params.actor,
      action: params.action,
      resource: params.resource,
    });
    await recordAudit(db, {
      businessId: params.businessId,
      actor: params.actor,
      action: params.action,
      resource: params.resource,
      outcome: 'denied',
    });
  });
  wired = true;
}
