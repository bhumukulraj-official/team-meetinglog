import { authorizeActor } from '@/domain/access/guard';
import type { AuthenticatedActor } from '@/domain/access/types';
import { recordAudit } from '@/domain/audit/record-audit';
import { getClock } from '@/lib/clock';
import type { Database, DbQueryable } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { conflictError, notFoundError } from '@/lib/errors';
import { newId } from '@/lib/id';
import { assertVersion } from '@/lib/version';
import type { CallRecord, PaginatedCallList } from './types';
import {
  validateCreateCallInput,
  validateListCallsQuery,
  validateUpdateCallInput,
} from './validators';

interface CallRow {
  id: string;
  business_id: string;
  author_id: string;
  author_name: string;
  contact_label: string;
  participants: string | null;
  called_at: Date | string;
  time_zone: string;
  notes: string;
  outcome: string | null;
  state: 'call_recorded';
  version: number;
  deleted_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapCallRow(row: CallRow): CallRecord {
  return {
    id: row.id,
    businessId: row.business_id,
    authorId: row.author_id,
    authorName: row.author_name,
    contactLabel: row.contact_label,
    participants: row.participants,
    calledAt: toIso(row.called_at),
    timeZone: row.time_zone,
    notes: row.notes,
    outcome: row.outcome,
    state: row.state,
    version: row.version,
    deletedAt: row.deleted_at ? toIso(row.deleted_at) : null,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

async function hasAssignedActiveTaskOnCall(
  tx: DbQueryable,
  businessId: string,
  callId: string,
  ownerId: string,
): Promise<boolean> {
  const res = await tx.query<{ ok: number }>(
    `SELECT 1 AS ok
     FROM tasks
     WHERE business_id = $1 AND call_id = $2 AND owner_id = $3 AND deleted_at IS NULL
     LIMIT 1`,
    [businessId, callId, ownerId],
  );
  return res.rows.length > 0;
}

export async function createCallRecord(
  db: Database,
  actor: AuthenticatedActor,
  rawInput: unknown,
): Promise<CallRecord> {
  await authorizeActor(db, actor, 'call:create', { businessId: actor.businessId }, 'call:new');

  const input = validateCreateCallInput(rawInput, getEnv().CALL_TIME_ZONE);
  const id = newId('call');
  const nowIso = getClock().now().toISOString();

  return db.withTransaction(async (tx) => {
    await tx.query(
      `INSERT INTO call_records (
        id, business_id, author_id, contact_label, participants, called_at,
        time_zone, notes, outcome, state, version, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'call_recorded', 1, $10, $10)`,
      [
        id,
        actor.businessId,
        actor.userId,
        input.contactLabel,
        input.participants,
        input.calledAt.toISOString(),
        input.timeZone,
        input.notes,
        input.outcome,
        nowIso,
      ],
    );

    await recordAudit(tx, {
      businessId: actor.businessId,
      actor: actor.userId,
      action: 'call.create',
      resource: `call:${id}`,
      outcome: 'succeeded',
    });

    const rowRes = await tx.query<CallRow>(
      `SELECT c.*, u.display_name AS author_name
       FROM call_records c
       INNER JOIN users u ON u.business_id = c.business_id AND u.id = c.author_id
       WHERE c.business_id = $1 AND c.id = $2`,
      [actor.businessId, id],
    );

    const row = rowRes.rows[0];
    if (!row) {
      throw notFoundError('Created call record not found');
    }
    return mapCallRow(row);
  });
}

export async function listCallRecords(
  db: Database,
  actor: AuthenticatedActor,
  searchParams: URLSearchParams,
): Promise<PaginatedCallList> {
  const { limit, offset } = validateListCallsQuery(searchParams);

  // ML-03: task_owner cannot browse unrelated call lists.
  if (actor.role === 'task_owner') {
    await authorizeActor(
      db,
      actor,
      'call:read',
      { businessId: actor.businessId, linkedToOwnerTask: false },
      'call:list',
    );
  }

  if (actor.role === 'team_lead' || actor.role === 'worker') {
    const res = await db.query<CallRow>(
      `SELECT c.*, u.display_name AS author_name
       FROM call_records c
       INNER JOIN users u ON u.business_id = c.business_id AND u.id = c.author_id
       WHERE c.business_id = $1 AND c.deleted_at IS NULL
       ORDER BY c.called_at DESC, c.id ASC
       LIMIT $2 OFFSET $3`,
      [actor.businessId, limit, offset],
    );
    return { calls: res.rows.map(mapCallRow), limit, offset };
  }

  // Rep reads own active call records (ordered deterministically by calledAt DESC, id ASC).
  const res = await db.query<CallRow>(
    `SELECT c.*, u.display_name AS author_name
     FROM call_records c
     INNER JOIN users u ON u.business_id = c.business_id AND u.id = c.author_id
     WHERE c.business_id = $1 AND c.author_id = $2 AND c.deleted_at IS NULL
     ORDER BY c.called_at DESC, c.id ASC
     LIMIT $3 OFFSET $4`,
    [actor.businessId, actor.userId, limit, offset],
  );
  return { calls: res.rows.map(mapCallRow), limit, offset };
}

export async function getCallRecordById(
  db: Database,
  actor: AuthenticatedActor,
  callId: string,
): Promise<CallRecord> {
  const res = await db.query<CallRow>(
    `SELECT c.*, u.display_name AS author_name
     FROM call_records c
     INNER JOIN users u ON u.business_id = c.business_id AND u.id = c.author_id
     WHERE c.id = $1
     LIMIT 1`,
    [callId],
  );

  const row = res.rows[0];
  if (!row) {
    throw notFoundError('Call record not found');
  }

  const linked =
    actor.businessId === row.business_id &&
    (actor.role === 'task_owner' || (actor.role === 'rep' && row.author_id !== actor.userId))
      ? await hasAssignedActiveTaskOnCall(db, row.business_id, row.id, actor.userId)
      : false;

  await authorizeActor(
    db,
    actor,
    'call:read',
    {
      businessId: row.business_id,
      authorId: row.author_id,
      linkedToOwnerTask: linked,
    },
    `call:${callId}`,
  );

  if (row.deleted_at) {
    throw notFoundError('Call record not found');
  }

  return mapCallRow(row);
}

export async function updateCallRecord(
  db: Database,
  actor: AuthenticatedActor,
  callId: string,
  rawInput: unknown,
): Promise<CallRecord> {
  const existingRes = await db.query<CallRow>(
    `SELECT c.*, u.display_name AS author_name
     FROM call_records c
     INNER JOIN users u ON u.business_id = c.business_id AND u.id = c.author_id
     WHERE c.id = $1
     LIMIT 1`,
    [callId],
  );

  const existing = existingRes.rows[0];
  if (!existing) {
    throw notFoundError('Call record not found');
  }

  await authorizeActor(
    db,
    actor,
    'call:edit',
    {
      businessId: existing.business_id,
      authorId: existing.author_id,
    },
    `call:${callId}`,
  );

  if (existing.deleted_at) {
    throw conflictError('CALL_DELETED', 'Cannot edit a deleted call record');
  }

  const input = validateUpdateCallInput(rawInput, getEnv().CALL_TIME_ZONE);
  assertVersion(existing.version, input.version);

  const nowIso = getClock().now().toISOString();

  return db.withTransaction(async (tx) => {
    const updateRes = await tx.query<{ id: string }>(
      `UPDATE call_records
       SET contact_label = $1,
           participants = $2,
           called_at = $3,
           time_zone = $4,
           notes = $5,
           outcome = $6,
           version = version + 1,
           updated_at = $7
       WHERE business_id = $8
         AND id = $9
         AND version = $10
         AND deleted_at IS NULL
       RETURNING id`,
      [
        input.contactLabel,
        input.participants,
        input.calledAt.toISOString(),
        input.timeZone,
        input.notes,
        input.outcome,
        nowIso,
        actor.businessId,
        callId,
        input.version,
      ],
    );

    if (updateRes.rows.length === 0) {
      throw conflictError(
        'STALE_VERSION',
        'Call record was modified by another request; refresh and try again',
      );
    }

    await recordAudit(tx, {
      businessId: actor.businessId,
      actor: actor.userId,
      action: 'call.edit',
      resource: `call:${callId}`,
      outcome: 'succeeded',
    });

    const refreshed = await tx.query<CallRow>(
      `SELECT c.*, u.display_name AS author_name
       FROM call_records c
       INNER JOIN users u ON u.business_id = c.business_id AND u.id = c.author_id
       WHERE c.business_id = $1 AND c.id = $2`,
      [actor.businessId, callId],
    );
    const row = refreshed.rows[0];
    if (!row) {
      throw notFoundError('Call record not found');
    }
    return mapCallRow(row);
  });
}
