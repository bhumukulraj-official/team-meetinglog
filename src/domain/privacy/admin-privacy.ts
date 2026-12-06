import { authorizeActor } from '@/domain/access/guard';
import type { AuthenticatedActor } from '@/domain/access/types';
import { recordAudit } from '@/domain/audit/record-audit';
import type { ExportStorageAdapter } from '@/domain/exports/storage-interface';
import { getClock } from '@/lib/clock';
import type { Database } from '@/lib/db';
import { forbiddenError, validationError } from '@/lib/errors';

export interface ContactCorrectionOptions {
  businessId: string;
  fromContactLabel: string;
  toContactLabel: string;
  apply?: boolean;
  ownerApproved?: boolean;
}

export interface ContactCorrectionReport {
  businessId: string;
  dryRun: boolean;
  matchedCallCount: number;
  evaluatedAt: string;
}

export interface HardEraseOptions {
  businessId: string;
  contactLabel?: string;
  callId?: string;
  apply?: boolean;
  ownerApproved?: boolean;
}

export interface HardEraseReport {
  businessId: string;
  dryRun: boolean;
  matchedCallCount: number;
  matchedTaskCount: number;
  invalidatedExportCount: number;
  evaluatedAt: string;
}

async function assertPrivacyAdminActor(
  db: Database,
  actor: AuthenticatedActor,
  businessId: string,
  action: string,
): Promise<void> {
  if (actor.role === 'worker' || actor.role !== 'team_lead' || actor.businessId !== businessId) {
    await authorizeActor(db, actor, 'call:delete', { businessId }, `privacy:${action}`);
    throw forbiddenError('Only an active team_lead of the target business may run privacy hooks');
  }
}

export async function correctContactLabel(
  db: Database,
  actor: AuthenticatedActor,
  options: ContactCorrectionOptions,
): Promise<ContactCorrectionReport> {
  await assertPrivacyAdminActor(db, actor, options.businessId, 'contact.correct');

  const fromLabel = options.fromContactLabel.trim();
  const toLabel = options.toContactLabel.trim();
  if (!fromLabel || !toLabel || toLabel.length > 200) {
    throw validationError('Both source and replacement contact labels must be 1..200 chars');
  }

  const apply = Boolean(options.apply);
  if (apply && !options.ownerApproved) {
    throw new Error(
      'Refusing apply mode without explicit owner approval confirmation (ownerApproved=true)',
    );
  }

  const nowIso = getClock().now().toISOString();
  const matchRes = await db.query<{ id: string }>(
    `SELECT id
     FROM call_records
     WHERE business_id = $1
       AND contact_label = $2
       AND purged_at IS NULL
     ORDER BY id ASC`,
    [options.businessId, fromLabel],
  );
  const callIds = matchRes.rows.map((r) => r.id);

  if (!apply) {
    return {
      businessId: options.businessId,
      dryRun: true,
      matchedCallCount: callIds.length,
      evaluatedAt: nowIso,
    };
  }

  await db.withTransaction(async (tx) => {
    if (callIds.length > 0) {
      await tx.query(
        `UPDATE call_records
         SET contact_label = $1,
             version = version + 1,
             updated_at = $2
         WHERE business_id = $3
           AND id = ANY($4::text[])
           AND purged_at IS NULL`,
        [toLabel, nowIso, options.businessId, callIds],
      );
    }

    await recordAudit(tx, {
      businessId: options.businessId,
      actor: actor.userId,
      action: 'privacy.contact.correct',
      resource: `privacy:calls:${callIds.length}`,
      outcome: 'succeeded',
    });
  });

  return {
    businessId: options.businessId,
    dryRun: false,
    matchedCallCount: callIds.length,
    evaluatedAt: nowIso,
  };
}

export async function hardEraseCustomerContent(
  db: Database,
  storage: ExportStorageAdapter,
  actor: AuthenticatedActor,
  options: HardEraseOptions,
): Promise<HardEraseReport> {
  await assertPrivacyAdminActor(db, actor, options.businessId, 'content.hard_erase');

  const hasContact = Boolean(options.contactLabel && options.contactLabel.trim());
  const hasCallId = Boolean(options.callId && options.callId.trim());
  if (!hasContact && !hasCallId) {
    throw validationError('Either contactLabel or callId is required for hard erase');
  }

  const apply = Boolean(options.apply);
  if (apply && !options.ownerApproved) {
    throw new Error(
      'Refusing apply mode without explicit owner approval confirmation (ownerApproved=true)',
    );
  }

  const nowIso = getClock().now().toISOString();
  const callsRes = hasCallId
    ? await db.query<{ id: string }>(
        `SELECT id
         FROM call_records
         WHERE business_id = $1
           AND id = $2
           AND purged_at IS NULL`,
        [options.businessId, options.callId!.trim()],
      )
    : await db.query<{ id: string }>(
        `SELECT id
         FROM call_records
         WHERE business_id = $1
           AND contact_label = $2
           AND purged_at IS NULL
         ORDER BY id ASC`,
        [options.businessId, options.contactLabel!.trim()],
      );

  const callIds = callsRes.rows.map((r) => r.id);
  let matchedTaskCount = 0;

  if (callIds.length > 0) {
    const tasksRes = await db.query<{ cnt: string | number }>(
      `SELECT COUNT(*)::int AS cnt
       FROM tasks
       WHERE business_id = $1
         AND call_id = ANY($2::text[])
         AND purged_at IS NULL`,
      [options.businessId, callIds],
    );
    matchedTaskCount = Number(tasksRes.rows[0]?.cnt ?? 0);
  }

  const exportsRes = await db.query<{ id: string; file_key: string }>(
    `SELECT id, file_key
     FROM export_batches
     WHERE business_id = $1
       AND file_key IS NOT NULL
     ORDER BY id ASC`,
    [options.businessId],
  );

  if (!apply) {
    return {
      businessId: options.businessId,
      dryRun: true,
      matchedCallCount: callIds.length,
      matchedTaskCount,
      invalidatedExportCount: callIds.length > 0 ? exportsRes.rows.length : 0,
      evaluatedAt: nowIso,
    };
  }

  let invalidatedExportCount = 0;
  if (callIds.length > 0 && exportsRes.rows.length > 0) {
    for (const exp of exportsRes.rows) {
      await storage.delete(exp.file_key);
    }
    invalidatedExportCount = exportsRes.rows.length;
  }

  await db.withTransaction(async (tx) => {
    if (callIds.length > 0) {
      if (exportsRes.rows.length > 0) {
        await tx.query(
          `UPDATE export_batches
           SET file_key = NULL,
               updated_at = $1
           WHERE business_id = $2
             AND id = ANY($3::text[])`,
          [nowIso, options.businessId, exportsRes.rows.map((r) => r.id)],
        );
      }

      await tx.query(
        `UPDATE tasks
         SET title = '[ERASED]',
             notes = '',
             deleted_at = COALESCE(deleted_at, $1),
             purged_at = $1,
             version = version + 1,
             updated_at = $1
         WHERE business_id = $2
           AND call_id = ANY($3::text[])
           AND purged_at IS NULL`,
        [nowIso, options.businessId, callIds],
      );

      await tx.query(
        `UPDATE call_records
         SET contact_label = '[ERASED]',
             participants = NULL,
             notes = '[ERASED]',
             outcome = NULL,
             deleted_at = COALESCE(deleted_at, $1),
             purged_at = $1,
             version = version + 1,
             updated_at = $1
         WHERE business_id = $2
           AND id = ANY($3::text[])
           AND purged_at IS NULL`,
        [nowIso, options.businessId, callIds],
      );
    }

    await recordAudit(tx, {
      businessId: options.businessId,
      actor: actor.userId,
      action: 'privacy.content.hard_erase',
      resource: `privacy:erase:calls:${callIds.length}`,
      outcome: 'succeeded',
    });
  });

  return {
    businessId: options.businessId,
    dryRun: false,
    matchedCallCount: callIds.length,
    matchedTaskCount,
    invalidatedExportCount,
    evaluatedAt: nowIso,
  };
}
