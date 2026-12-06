import { createServiceActor } from '@/domain/access/service-actor';
import { recordAudit } from '@/domain/audit/record-audit';
import type { ExportStorageAdapter } from '@/domain/exports/storage-interface';
import { getClock } from '@/lib/clock';
import type { Database } from '@/lib/db';

const MS_PER_DAY = 86_400_000;

export interface RetentionPurgeOptions {
  businessId: string;
  callRetentionDays: number;
  exportRetentionDays: number;
  apply?: boolean;
  ownerApproved?: boolean;
}

export interface RetentionPurgeReport {
  businessId: string;
  dryRun: boolean;
  evaluatedAt: string;
  callCutoff: string;
  exportCutoff: string;
  expiredCallCount: number;
  expiredTaskCount: number;
  expiredExportCount: number;
}

export function computeRetentionCutoff(now: Date, retentionDays: number): Date {
  if (!Number.isInteger(retentionDays) || retentionDays < 1) {
    throw new Error('Retention days must be a positive integer');
  }
  return new Date(now.getTime() - retentionDays * MS_PER_DAY);
}

// 35-background-work: dry-run by default; requires explicit owner approval flag to apply.
// Backups (BACKUP_RETENTION_DAYS) are managed by the client's PostgreSQL host and never touched here.
export async function runRetentionPurge(
  db: Database,
  storage: ExportStorageAdapter,
  options: RetentionPurgeOptions,
): Promise<RetentionPurgeReport> {
  const apply = Boolean(options.apply);
  if (apply && !options.ownerApproved) {
    throw new Error(
      'Refusing apply mode without explicit owner approval confirmation (ownerApproved=true)',
    );
  }

  const now = getClock().now();
  const nowIso = now.toISOString();
  // ML-01: cutoff for calls is calledAt, not createdAt.
  const callCutoff = computeRetentionCutoff(now, options.callRetentionDays);
  const exportCutoff = computeRetentionCutoff(now, options.exportRetentionDays);
  const serviceActor = createServiceActor(options.businessId);

  const expiredExportsRes = await db.query<{ id: string; file_key: string }>(
    `SELECT id, file_key
     FROM export_batches
     WHERE business_id = $1
       AND created_at < $2
       AND file_key IS NOT NULL
     ORDER BY created_at ASC, id ASC`,
    [options.businessId, exportCutoff.toISOString()],
  );

  const expiredCallsRes = await db.query<{ id: string }>(
    `SELECT id
     FROM call_records
     WHERE business_id = $1
       AND called_at < $2
       AND purged_at IS NULL
     ORDER BY called_at ASC, id ASC`,
    [options.businessId, callCutoff.toISOString()],
  );

  const expiredCallIds = expiredCallsRes.rows.map((r) => r.id);
  let expiredTaskCount = 0;

  if (expiredCallIds.length > 0) {
    const expiredTasksRes = await db.query<{ cnt: string | number }>(
      `SELECT COUNT(*)::int AS cnt
       FROM tasks
       WHERE business_id = $1
         AND call_id = ANY($2::text[])
         AND purged_at IS NULL`,
      [options.businessId, expiredCallIds],
    );
    expiredTaskCount = Number(expiredTasksRes.rows[0]?.cnt ?? 0);
  }

  if (!apply) {
    return {
      businessId: options.businessId,
      dryRun: true,
      evaluatedAt: nowIso,
      callCutoff: callCutoff.toISOString(),
      exportCutoff: exportCutoff.toISOString(),
      expiredCallCount: expiredCallIds.length,
      expiredTaskCount,
      expiredExportCount: expiredExportsRes.rows.length,
    };
  }

  // Apply export artifact cleanup first (idempotent delete-by-key)
  for (const exp of expiredExportsRes.rows) {
    await storage.delete(exp.file_key);
  }

  await db.withTransaction(async (tx) => {
    if (expiredExportsRes.rows.length > 0) {
      const expIds = expiredExportsRes.rows.map((r) => r.id);
      await tx.query(
        `UPDATE export_batches
         SET file_key = NULL,
             updated_at = $1
         WHERE business_id = $2
           AND id = ANY($3::text[])`,
        [nowIso, options.businessId, expIds],
      );
    }

    await recordAudit(tx, {
      businessId: options.businessId,
      actor: serviceActor.userId,
      action: 'retention.purge.exports',
      resource: `retention:exports:${expiredExportsRes.rows.length}`,
      outcome: 'succeeded',
    });

    if (expiredCallIds.length > 0) {
      await tx.query(
        `UPDATE tasks
         SET title = '[REDACTED-RETENTION]',
             notes = '',
             deleted_at = COALESCE(deleted_at, $1),
             purged_at = $1,
             version = version + 1,
             updated_at = $1
         WHERE business_id = $2
           AND call_id = ANY($3::text[])
           AND purged_at IS NULL`,
        [nowIso, options.businessId, expiredCallIds],
      );

      await tx.query(
        `UPDATE call_records
         SET contact_label = '[REDACTED-RETENTION]',
             participants = NULL,
             notes = '[REDACTED-RETENTION]',
             outcome = NULL,
             deleted_at = COALESCE(deleted_at, $1),
             purged_at = $1,
             version = version + 1,
             updated_at = $1
         WHERE business_id = $2
           AND id = ANY($3::text[])
           AND purged_at IS NULL`,
        [nowIso, options.businessId, expiredCallIds],
      );
    }

    await recordAudit(tx, {
      businessId: options.businessId,
      actor: serviceActor.userId,
      action: 'retention.purge.calls',
      resource: `retention:calls:${expiredCallIds.length}`,
      outcome: 'succeeded',
    });
  });

  return {
    businessId: options.businessId,
    dryRun: false,
    evaluatedAt: nowIso,
    callCutoff: callCutoff.toISOString(),
    exportCutoff: exportCutoff.toISOString(),
    expiredCallCount: expiredCallIds.length,
    expiredTaskCount,
    expiredExportCount: expiredExportsRes.rows.length,
  };
}
