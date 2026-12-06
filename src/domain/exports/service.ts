import { createHash } from 'node:crypto';
import { authorizeActor } from '@/domain/access/guard';
import type { AuthenticatedActor } from '@/domain/access/types';
import { recordAudit } from '@/domain/audit/record-audit';
import { getClock } from '@/lib/clock';
import type { Database } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { AppError, conflictError, notFoundError } from '@/lib/errors';
import { newId } from '@/lib/id';
import { buildApprovedTasksCsv } from './csv';
import { buildExportFileKey } from './private-fs-storage';
import { getExportStorage } from './storage-interface';
import type {
  ApprovedExportRow,
  ExportBatchRecord,
  ExportBatchStatus,
  ExportColumn,
} from './types';
import { validateCreateExportInput } from './validators';

const FILTER_VERSION = 'v1-approved-only';

interface ExportBatchRow {
  id: string;
  business_id: string;
  idempotency_key: string;
  request_fingerprint: string;
  filter_version: string;
  selected_columns: ExportColumn[];
  due_from: Date | string | null;
  due_to: Date | string | null;
  export_number: number;
  status: ExportBatchStatus;
  row_count: number;
  file_key: string | null;
  error_code: string | null;
  created_by: string;
  created_at: Date | string;
  updated_at: Date | string;
}

interface ApprovedTaskQueryRow {
  task_id: string;
  call_id: string;
  contact_label: string;
  task_title: string;
  task_notes: string;
  owner_name: string;
  owner_email: string;
  due_at: Date | string;
  time_zone: string;
  status: 'approved_or_done';
  approved_at: Date | string | null;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapBatchRow(row: ExportBatchRow): ExportBatchRecord {
  return {
    id: row.id,
    businessId: row.business_id,
    idempotencyKey: row.idempotency_key,
    filterVersion: row.filter_version,
    selectedColumns: row.selected_columns,
    dueFrom: row.due_from ? toIso(row.due_from) : null,
    dueTo: row.due_to ? toIso(row.due_to) : null,
    exportNumber: row.export_number,
    status: row.status,
    rowCount: row.row_count,
    errorCode: row.error_code,
    createdBy: row.created_by,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    downloadUrl:
      row.status === 'completed' && row.file_key
        ? `/api/exports/${encodeURIComponent(row.id)}/download`
        : null,
  };
}

function computeRequestFingerprint(
  columns: readonly ExportColumn[],
  dueFrom: Date | null,
  dueTo: Date | null,
): string {
  const canonical = JSON.stringify({
    filterVersion: FILTER_VERSION,
    columns,
    dueFrom: dueFrom ? dueFrom.toISOString() : null,
    dueTo: dueTo ? dueTo.toISOString() : null,
  });
  return createHash('sha256').update(canonical).digest('hex');
}

export async function createApprovedCsvExport(
  db: Database,
  actor: AuthenticatedActor,
  rawInput: unknown,
): Promise<{ batch: ExportBatchRecord; replayed: boolean }> {
  await authorizeActor(
    db,
    actor,
    'export:create',
    { businessId: actor.businessId },
    'export:batch',
  );

  const input = validateCreateExportInput(rawInput);
  const fingerprint = computeRequestFingerprint(input.selectedColumns, input.dueFrom, input.dueTo);

  // Check existing batch by (business_id, idempotency_key)
  const existingRes = await db.query<ExportBatchRow>(
    `SELECT * FROM export_batches WHERE business_id = $1 AND idempotency_key = $2 LIMIT 1`,
    [actor.businessId, input.idempotencyKey],
  );
  const existing = existingRes.rows[0];
  if (existing) {
    if (existing.request_fingerprint !== fingerprint) {
      throw conflictError(
        'IDEMPOTENCY_CONFLICT',
        'Export ID was already used with different filter parameters or columns',
      );
    }
    if (existing.status === 'completed' || existing.status === 'empty') {
      return { batch: mapBatchRow(existing), replayed: true };
    }
  }

  // Query approved non-deleted tasks for this business only, ordered deterministically (ADR-004)
  const conditions: string[] = [
    't.business_id = $1',
    `t.status = 'approved_or_done'`,
    't.deleted_at IS NULL',
    'c.deleted_at IS NULL',
  ];
  const params: unknown[] = [actor.businessId];

  if (input.dueFrom) {
    params.push(input.dueFrom.toISOString());
    conditions.push(`t.due_at >= $${params.length}`);
  }
  if (input.dueTo) {
    params.push(input.dueTo.toISOString());
    conditions.push(`t.due_at <= $${params.length}`);
  }

  const tasksRes = await db.query<ApprovedTaskQueryRow>(
    `SELECT t.id AS task_id,
            t.call_id,
            c.contact_label,
            t.title AS task_title,
            t.notes AS task_notes,
            u.display_name AS owner_name,
            u.email AS owner_email,
            t.due_at,
            t.time_zone,
            t.status,
            t.approved_at
     FROM tasks t
     INNER JOIN call_records c ON c.business_id = t.business_id AND c.id = t.call_id
     INNER JOIN users u ON u.business_id = t.business_id AND u.id = t.owner_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY t.due_at ASC, t.created_at ASC, t.id ASC`,
    params,
  );

  const exportRows: ApprovedExportRow[] = tasksRes.rows.map((r) => ({
    taskId: r.task_id,
    callId: r.call_id,
    contactLabel: r.contact_label,
    taskTitle: r.task_title,
    taskNotes: r.task_notes,
    ownerName: r.owner_name,
    ownerEmail: r.owner_email,
    dueAt: toIso(r.due_at),
    timeZone: r.time_zone,
    status: r.status,
    approvedAt: r.approved_at ? toIso(r.approved_at) : '',
  }));

  const nowIso = getClock().now().toISOString();
  const batchId = existing ? existing.id : newId('exp');

  // Empty approved set -> true empty export state, no storage artifact written
  if (exportRows.length === 0) {
    const emptyRow = await db.withTransaction(async (tx) => {
      let row: ExportBatchRow | undefined;
      if (existing) {
        const upd = await tx.query<ExportBatchRow>(
          `UPDATE export_batches
           SET status = 'empty', row_count = 0, file_key = NULL, error_code = NULL, updated_at = $1
           WHERE business_id = $2 AND id = $3
           RETURNING *`,
          [nowIso, actor.businessId, batchId],
        );
        row = upd.rows[0];
      } else {
        const nextNumRes = await tx.query<{ next_num: number }>(
          `SELECT COALESCE(MAX(export_number), 0) + 1 AS next_num
           FROM export_batches WHERE business_id = $1`,
          [actor.businessId],
        );
        const exportNumber = Number(nextNumRes.rows[0]?.next_num ?? 1);
        const ins = await tx.query<ExportBatchRow>(
          `INSERT INTO export_batches (
            id, business_id, idempotency_key, request_fingerprint, filter_version,
            selected_columns, due_from, due_to, export_number, status, row_count,
            file_key, error_code, created_by, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'empty', 0, NULL, NULL, $10, $11, $11)
          RETURNING *`,
          [
            batchId,
            actor.businessId,
            input.idempotencyKey,
            fingerprint,
            FILTER_VERSION,
            input.selectedColumns,
            input.dueFrom ? input.dueFrom.toISOString() : null,
            input.dueTo ? input.dueTo.toISOString() : null,
            exportNumber,
            actor.userId,
            nowIso,
          ],
        );
        row = ins.rows[0];
      }

      await recordAudit(tx, {
        businessId: actor.businessId,
        actor: actor.userId,
        action: 'export.create',
        resource: `export:${batchId}`,
        outcome: 'succeeded',
      });
      return row;
    });

    if (!emptyRow) {
      throw notFoundError('Export batch not found');
    }
    return { batch: mapBatchRow(emptyRow), replayed: false };
  }

  const csvUtf8 = buildApprovedTasksCsv(
    exportRows,
    input.selectedColumns,
    getEnv().CSV_FORMULA_ESCAPE,
  );
  const fileKey = buildExportFileKey(actor.businessId, batchId);
  const storage = getExportStorage();

  try {
    await storage.put(fileKey, csvUtf8);
  } catch {
    await db.withTransaction(async (tx) => {
      if (existing) {
        await tx.query(
          `UPDATE export_batches
           SET status = 'failed', row_count = 0, file_key = NULL, error_code = 'STORAGE_FAILED', updated_at = $1
           WHERE business_id = $2 AND id = $3`,
          [nowIso, actor.businessId, batchId],
        );
      } else {
        const nextNumRes = await tx.query<{ next_num: number }>(
          `SELECT COALESCE(MAX(export_number), 0) + 1 AS next_num
           FROM export_batches WHERE business_id = $1`,
          [actor.businessId],
        );
        const exportNumber = Number(nextNumRes.rows[0]?.next_num ?? 1);
        await tx.query(
          `INSERT INTO export_batches (
            id, business_id, idempotency_key, request_fingerprint, filter_version,
            selected_columns, due_from, due_to, export_number, status, row_count,
            file_key, error_code, created_by, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'failed', 0, NULL, 'STORAGE_FAILED', $10, $11, $11)`,
          [
            batchId,
            actor.businessId,
            input.idempotencyKey,
            fingerprint,
            FILTER_VERSION,
            input.selectedColumns,
            input.dueFrom ? input.dueFrom.toISOString() : null,
            input.dueTo ? input.dueTo.toISOString() : null,
            exportNumber,
            actor.userId,
            nowIso,
          ],
        );
      }

      await recordAudit(tx, {
        businessId: actor.businessId,
        actor: actor.userId,
        action: 'export.create',
        resource: `export:${batchId}`,
        outcome: 'failed',
      });
    });

    throw new AppError(
      500,
      'STORAGE_FAILED',
      'Export file could not be written; no tasks were modified. Please retry.',
    );
  }

  const completedRow = await db.withTransaction(async (tx) => {
    let row: ExportBatchRow | undefined;
    if (existing) {
      const upd = await tx.query<ExportBatchRow>(
        `UPDATE export_batches
         SET status = 'completed',
             row_count = $1,
             file_key = $2,
             error_code = NULL,
             updated_at = $3
         WHERE business_id = $4 AND id = $5
         RETURNING *`,
        [exportRows.length, fileKey, nowIso, actor.businessId, batchId],
      );
      row = upd.rows[0];
    } else {
      const nextNumRes = await tx.query<{ next_num: number }>(
        `SELECT COALESCE(MAX(export_number), 0) + 1 AS next_num
         FROM export_batches WHERE business_id = $1`,
        [actor.businessId],
      );
      const exportNumber = Number(nextNumRes.rows[0]?.next_num ?? 1);
      const ins = await tx.query<ExportBatchRow>(
        `INSERT INTO export_batches (
          id, business_id, idempotency_key, request_fingerprint, filter_version,
          selected_columns, due_from, due_to, export_number, status, row_count,
          file_key, error_code, created_by, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'completed', $10, $11, NULL, $12, $13, $13)
        RETURNING *`,
        [
          batchId,
          actor.businessId,
          input.idempotencyKey,
          fingerprint,
          FILTER_VERSION,
          input.selectedColumns,
          input.dueFrom ? input.dueFrom.toISOString() : null,
          input.dueTo ? input.dueTo.toISOString() : null,
          exportNumber,
          exportRows.length,
          fileKey,
          actor.userId,
          nowIso,
        ],
      );
      row = ins.rows[0];
    }

    await recordAudit(tx, {
      businessId: actor.businessId,
      actor: actor.userId,
      action: 'export.create',
      resource: `export:${batchId}`,
      outcome: 'succeeded',
    });

    return row;
  });

  if (!completedRow) {
    throw notFoundError('Export batch not found');
  }

  return { batch: mapBatchRow(completedRow), replayed: false };
}

export async function listExportBatches(
  db: Database,
  actor: AuthenticatedActor,
): Promise<ExportBatchRecord[]> {
  await authorizeActor(db, actor, 'export:read', { businessId: actor.businessId }, 'export:list');
  const res = await db.query<ExportBatchRow>(
    `SELECT * FROM export_batches
     WHERE business_id = $1
     ORDER BY export_number DESC, id DESC
     LIMIT 100`,
    [actor.businessId],
  );
  return res.rows.map(mapBatchRow);
}

export async function downloadExportCsv(
  db: Database,
  actor: AuthenticatedActor,
  batchId: string,
): Promise<{ filename: string; content: string }> {
  const res = await db.query<ExportBatchRow>(`SELECT * FROM export_batches WHERE id = $1 LIMIT 1`, [
    batchId,
  ]);
  const batch = res.rows[0];
  if (!batch) {
    throw notFoundError('Export batch not found');
  }

  await authorizeActor(
    db,
    actor,
    'export:read',
    { businessId: batch.business_id },
    `export:${batchId}`,
  );

  if (batch.status !== 'completed' || !batch.file_key) {
    throw conflictError(
      'STORAGE_FAILED',
      `Export batch is ${batch.status} and has no downloadable CSV file`,
    );
  }

  const content = await getExportStorage().get(batch.file_key);
  if (content === null) {
    throw notFoundError('Export CSV artifact is no longer available in storage');
  }

  await recordAudit(db, {
    businessId: actor.businessId,
    actor: actor.userId,
    action: 'export.download',
    resource: `export:${batchId}`,
    outcome: 'succeeded',
  });

  return {
    filename: `meetinglog-approved-export-${batch.export_number}.csv`,
    content,
  };
}
