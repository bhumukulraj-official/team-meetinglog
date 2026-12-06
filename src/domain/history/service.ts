import { authorizeActor } from '@/domain/access/guard';
import type { AuthenticatedActor } from '@/domain/access/types';
import { recordAudit } from '@/domain/audit/record-audit';
import type { TaskEventAction, TaskEventRecord } from '@/domain/board/types';
import type { CallRecord } from '@/domain/calls/types';
import { mapTaskRow, SELECT_TASK_SQL, type TaskRow } from '@/domain/tasks/service';
import type { TaskAssignmentRecord, TaskRecord, TaskStatus } from '@/domain/tasks/types';
import { getClock } from '@/lib/clock';
import type { Database } from '@/lib/db';
import { conflictError, notFoundError } from '@/lib/errors';
import { newId } from '@/lib/id';
import { assertVersion } from '@/lib/version';
import {
  assertCanRestoreCallState,
  assertCanRestoreTaskState,
  assertCanSoftDeleteCallState,
  assertCanSoftDeleteTaskState,
  isAuditResourceVisibleToRole,
} from './rules';
import type { AuditEntryView, HistorySummaryResponse } from './types';
import { validateHistoryQuery, validateLifecycleMutationInput } from './validators';

interface CallRowWithAuthor {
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

function mapCallRow(row: CallRowWithAuthor): CallRecord {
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

export async function softDeleteCall(
  db: Database,
  actor: AuthenticatedActor,
  callId: string,
  rawInput: unknown,
): Promise<CallRecord> {
  const existingRes = await db.query<CallRowWithAuthor>(
    `SELECT c.*, u.display_name AS author_name
     FROM call_records c
     INNER JOIN users u ON u.business_id = c.business_id AND u.id = c.author_id
     WHERE c.id = $1 LIMIT 1`,
    [callId],
  );
  const existing = existingRes.rows[0];
  if (!existing) {
    throw notFoundError('Call record not found');
  }

  await authorizeActor(
    db,
    actor,
    'call:delete',
    { businessId: existing.business_id, authorId: existing.author_id },
    `call:${callId}`,
  );

  const input = validateLifecycleMutationInput(rawInput);

  const activeTasksRes = await db.query<{ cnt: string | number }>(
    `SELECT COUNT(*)::int AS cnt
     FROM tasks
     WHERE business_id = $1 AND call_id = $2 AND deleted_at IS NULL`,
    [actor.businessId, callId],
  );
  const activeCount = Number(activeTasksRes.rows[0]?.cnt ?? 0);

  assertCanSoftDeleteCallState(Boolean(existing.deleted_at), activeCount);
  assertVersion(existing.version, input.version);

  const nowIso = getClock().now().toISOString();

  return db.withTransaction(async (tx) => {
    const upd = await tx.query<{ id: string }>(
      `UPDATE call_records
       SET deleted_at = $1,
           version = version + 1,
           updated_at = $1
       WHERE business_id = $2
         AND id = $3
         AND version = $4
         AND deleted_at IS NULL
       RETURNING id`,
      [nowIso, actor.businessId, callId, input.version],
    );
    if (upd.rows.length === 0) {
      throw conflictError('STALE_VERSION', 'Call record was modified concurrently; refresh first');
    }

    await recordAudit(tx, {
      businessId: actor.businessId,
      actor: actor.userId,
      action: 'call.delete',
      resource: `call:${callId}`,
      outcome: 'succeeded',
    });

    const refreshed = await tx.query<CallRowWithAuthor>(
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

export async function restoreCall(
  db: Database,
  actor: AuthenticatedActor,
  callId: string,
  rawInput: unknown,
): Promise<CallRecord> {
  const existingRes = await db.query<CallRowWithAuthor>(
    `SELECT c.*, u.display_name AS author_name
     FROM call_records c
     INNER JOIN users u ON u.business_id = c.business_id AND u.id = c.author_id
     WHERE c.id = $1 LIMIT 1`,
    [callId],
  );
  const existing = existingRes.rows[0];
  if (!existing) {
    throw notFoundError('Call record not found');
  }

  await authorizeActor(
    db,
    actor,
    'call:restore',
    { businessId: existing.business_id, authorId: existing.author_id },
    `call:${callId}`,
  );

  const input = validateLifecycleMutationInput(rawInput);
  assertCanRestoreCallState(Boolean(existing.deleted_at));
  assertVersion(existing.version, input.version);

  const nowIso = getClock().now().toISOString();

  return db.withTransaction(async (tx) => {
    const upd = await tx.query<{ id: string }>(
      `UPDATE call_records
       SET deleted_at = NULL,
           version = version + 1,
           updated_at = $1
       WHERE business_id = $2
         AND id = $3
         AND version = $4
         AND deleted_at IS NOT NULL
       RETURNING id`,
      [nowIso, actor.businessId, callId, input.version],
    );
    if (upd.rows.length === 0) {
      throw conflictError('STALE_VERSION', 'Call record was modified concurrently; refresh first');
    }

    await recordAudit(tx, {
      businessId: actor.businessId,
      actor: actor.userId,
      action: 'call.restore',
      resource: `call:${callId}`,
      outcome: 'succeeded',
    });

    const refreshed = await tx.query<CallRowWithAuthor>(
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

export async function softDeleteTask(
  db: Database,
  actor: AuthenticatedActor,
  taskId: string,
  rawInput: unknown,
): Promise<TaskRecord> {
  const existingRes = await db.query<TaskRow>(`${SELECT_TASK_SQL} WHERE t.id = $1 LIMIT 1`, [
    taskId,
  ]);
  const existing = existingRes.rows[0];
  if (!existing) {
    throw notFoundError('Task not found');
  }

  await authorizeActor(
    db,
    actor,
    'task:delete',
    {
      businessId: existing.business_id,
      ownerId: existing.owner_id,
      createdById: existing.created_by_id,
      callAuthorId: existing.call_author_id,
    },
    `task:${taskId}`,
  );

  const input = validateLifecycleMutationInput(rawInput);
  assertCanSoftDeleteTaskState(Boolean(existing.deleted_at));
  assertVersion(existing.version, input.version);

  const now = getClock().now();
  const nowIso = now.toISOString();

  return db.withTransaction(async (tx) => {
    const upd = await tx.query<{ id: string }>(
      `UPDATE tasks
       SET deleted_at = $1,
           version = version + 1,
           updated_at = $1
       WHERE business_id = $2
         AND id = $3
         AND version = $4
         AND deleted_at IS NULL
       RETURNING id`,
      [nowIso, actor.businessId, taskId, input.version],
    );
    if (upd.rows.length === 0) {
      throw conflictError('STALE_VERSION', 'Task was modified concurrently; refresh first');
    }

    await tx.query(
      `INSERT INTO task_events (
        id, business_id, task_id, actor_id, action, from_state, to_state, reason, created_at
      ) VALUES ($1, $2, $3, $4, 'deleted', $5, $5, $6, $7)`,
      [newId('evt'), actor.businessId, taskId, actor.userId, existing.status, input.reason, nowIso],
    );

    await recordAudit(tx, {
      businessId: actor.businessId,
      actor: actor.userId,
      action: 'task.delete',
      resource: `task:${taskId}`,
      outcome: 'succeeded',
    });

    const refreshed = await tx.query<TaskRow>(
      `${SELECT_TASK_SQL} WHERE t.business_id = $1 AND t.id = $2`,
      [actor.businessId, taskId],
    );
    const row = refreshed.rows[0];
    if (!row) {
      throw notFoundError('Task not found');
    }
    return mapTaskRow(row, now);
  });
}

export async function restoreTask(
  db: Database,
  actor: AuthenticatedActor,
  taskId: string,
  rawInput: unknown,
): Promise<TaskRecord> {
  const existingRes = await db.query<TaskRow & { call_deleted_at: Date | string | null }>(
    `SELECT t.*,
            c.contact_label,
            c.author_id AS call_author_id,
            c.deleted_at AS call_deleted_at,
            creator.display_name AS created_by_name,
            owner_u.display_name AS owner_name
     FROM tasks t
     INNER JOIN call_records c ON c.business_id = t.business_id AND c.id = t.call_id
     INNER JOIN users creator ON creator.business_id = t.business_id AND creator.id = t.created_by_id
     INNER JOIN users owner_u ON owner_u.business_id = t.business_id AND owner_u.id = t.owner_id
     WHERE t.id = $1 LIMIT 1`,
    [taskId],
  );
  const existing = existingRes.rows[0];
  if (!existing) {
    throw notFoundError('Task not found');
  }

  await authorizeActor(
    db,
    actor,
    'task:restore',
    {
      businessId: existing.business_id,
      ownerId: existing.owner_id,
      createdById: existing.created_by_id,
      callAuthorId: existing.call_author_id,
    },
    `task:${taskId}`,
  );

  const input = validateLifecycleMutationInput(rawInput);
  assertCanRestoreTaskState(Boolean(existing.deleted_at), Boolean(existing.call_deleted_at));
  assertVersion(existing.version, input.version);

  const now = getClock().now();
  const nowIso = now.toISOString();

  return db.withTransaction(async (tx) => {
    const upd = await tx.query<{ id: string }>(
      `UPDATE tasks
       SET deleted_at = NULL,
           version = version + 1,
           updated_at = $1
       WHERE business_id = $2
         AND id = $3
         AND version = $4
         AND deleted_at IS NOT NULL
       RETURNING id`,
      [nowIso, actor.businessId, taskId, input.version],
    );
    if (upd.rows.length === 0) {
      throw conflictError('STALE_VERSION', 'Task was modified concurrently; refresh first');
    }

    await tx.query(
      `INSERT INTO task_events (
        id, business_id, task_id, actor_id, action, from_state, to_state, reason, created_at
      ) VALUES ($1, $2, $3, $4, 'restored', $5, $5, $6, $7)`,
      [newId('evt'), actor.businessId, taskId, actor.userId, existing.status, input.reason, nowIso],
    );

    await recordAudit(tx, {
      businessId: actor.businessId,
      actor: actor.userId,
      action: 'task.restore',
      resource: `task:${taskId}`,
      outcome: 'succeeded',
    });

    const refreshed = await tx.query<TaskRow>(
      `${SELECT_TASK_SQL} WHERE t.business_id = $1 AND t.id = $2`,
      [actor.businessId, taskId],
    );
    const row = refreshed.rows[0];
    if (!row) {
      throw notFoundError('Task not found');
    }
    return mapTaskRow(row, now);
  });
}

export async function getScopedHistorySummary(
  db: Database,
  actor: AuthenticatedActor,
  searchParams: URLSearchParams,
): Promise<HistorySummaryResponse> {
  const query = validateHistoryQuery(searchParams);
  const now = getClock().now();

  // Compute permitted callIds, taskIds, and exportIds for non-lead roles within their business.
  // team_lead has business-wide visibility (isAuditResourceVisibleToRole returns true for team_lead),
  // so team_lead queries task_events and task_assignments directly by business_id without materializing all IDs.
  const permittedCallIds = new Set<string>();
  const permittedTaskIds = new Set<string>();
  const permittedExportIds = new Set<string>();

  if (actor.role === 'rep') {
    const cRes = await db.query<{ id: string }>(
      `SELECT id FROM call_records WHERE business_id = $1 AND author_id = $2`,
      [actor.businessId, actor.userId],
    );
    cRes.rows.forEach((r) => permittedCallIds.add(r.id));

    const tRes = await db.query<{ id: string; call_id: string }>(
      `SELECT t.id, t.call_id
       FROM tasks t
       INNER JOIN call_records c ON c.business_id = t.business_id AND c.id = t.call_id
       WHERE t.business_id = $1
         AND (t.created_by_id = $2 OR t.owner_id = $2 OR c.author_id = $2)`,
      [actor.businessId, actor.userId],
    );
    tRes.rows.forEach((r) => {
      permittedTaskIds.add(r.id);
      permittedCallIds.add(r.call_id);
    });

    const eRes = await db.query<{ id: string }>(
      `SELECT id FROM export_batches WHERE business_id = $1 AND created_by = $2`,
      [actor.businessId, actor.userId],
    );
    eRes.rows.forEach((r) => permittedExportIds.add(r.id));
  } else if (actor.role === 'task_owner') {
    const tRes = await db.query<{ id: string }>(
      `SELECT id FROM tasks WHERE business_id = $1 AND owner_id = $2`,
      [actor.businessId, actor.userId],
    );
    tRes.rows.forEach((r) => permittedTaskIds.add(r.id));
  }

  // Deleted calls (only for roles that can delete/restore calls: team_lead & rep own calls)
  let deletedCalls: CallRecord[] = [];
  if (actor.role === 'team_lead') {
    const dcRes = await db.query<CallRowWithAuthor>(
      `SELECT c.*, u.display_name AS author_name
       FROM call_records c
       INNER JOIN users u ON u.business_id = c.business_id AND u.id = c.author_id
       WHERE c.business_id = $1 AND c.deleted_at IS NOT NULL
       ORDER BY c.deleted_at DESC, c.id ASC
       LIMIT 50`,
      [actor.businessId],
    );
    deletedCalls = dcRes.rows.map(mapCallRow);
  } else if (actor.role === 'rep') {
    const dcRes = await db.query<CallRowWithAuthor>(
      `SELECT c.*, u.display_name AS author_name
       FROM call_records c
       INNER JOIN users u ON u.business_id = c.business_id AND u.id = c.author_id
       WHERE c.business_id = $1 AND c.author_id = $2 AND c.deleted_at IS NOT NULL
       ORDER BY c.deleted_at DESC, c.id ASC
       LIMIT 50`,
      [actor.businessId, actor.userId],
    );
    deletedCalls = dcRes.rows.map(mapCallRow);
  }

  // Deleted tasks (team_lead: all team; rep: own/call-author)
  let deletedTasks: TaskRecord[] = [];
  if (actor.role === 'team_lead') {
    const dtRes = await db.query<TaskRow>(
      `${SELECT_TASK_SQL}
       WHERE t.business_id = $1 AND t.deleted_at IS NOT NULL
       ORDER BY t.deleted_at DESC, t.id ASC
       LIMIT 50`,
      [actor.businessId],
    );
    deletedTasks = dtRes.rows.map((r) => mapTaskRow(r, now));
  } else if (actor.role === 'rep') {
    const dtRes = await db.query<TaskRow>(
      `${SELECT_TASK_SQL}
       WHERE t.business_id = $1
         AND (t.created_by_id = $2 OR c.author_id = $2)
         AND t.deleted_at IS NOT NULL
       ORDER BY t.deleted_at DESC, t.id ASC
       LIMIT 50`,
      [actor.businessId, actor.userId],
    );
    deletedTasks = dtRes.rows.map((r) => mapTaskRow(r, now));
  }

  let taskEvents: TaskEventRecord[] = [];
  let taskAssignments: TaskAssignmentRecord[] = [];

  if (actor.role === 'team_lead') {
    const evParams: unknown[] = [actor.businessId];
    const evTaskClause = query.taskId ? `AND e.task_id = $2` : '';
    if (query.taskId) {
      evParams.push(query.taskId);
    }
    const evRes = await db.query<{
      id: string;
      business_id: string;
      task_id: string;
      actor_id: string;
      actor_name: string;
      action: TaskEventAction;
      from_state: TaskStatus | null;
      to_state: TaskStatus;
      reason: string | null;
      created_at: Date | string;
    }>(
      `SELECT e.*, u.display_name AS actor_name
       FROM task_events e
       INNER JOIN users u ON u.business_id = e.business_id AND u.id = e.actor_id
       WHERE e.business_id = $1 ${evTaskClause}
       ORDER BY e.created_at DESC, e.id DESC
       LIMIT 100`,
      evParams,
    );
    taskEvents = evRes.rows.map((r) => ({
      id: r.id,
      businessId: r.business_id,
      taskId: r.task_id,
      actorId: r.actor_id,
      actorName: r.actor_name,
      action: r.action,
      fromState: r.from_state,
      toState: r.to_state,
      reason: r.reason,
      createdAt: toIso(r.created_at),
    }));

    const asgTaskClause = query.taskId ? `AND a.task_id = $2` : '';
    const asgRes = await db.query<{
      id: string;
      business_id: string;
      task_id: string;
      from_owner_id: string | null;
      from_owner_name: string | null;
      to_owner_id: string;
      to_owner_name: string;
      actor_id: string;
      actor_name: string;
      reason: string | null;
      created_at: Date | string;
    }>(
      `SELECT a.*,
              from_u.display_name AS from_owner_name,
              to_u.display_name AS to_owner_name,
              by_u.display_name AS actor_name
       FROM task_assignments a
       LEFT JOIN users from_u ON from_u.business_id = a.business_id AND from_u.id = a.from_owner_id
       INNER JOIN users to_u ON to_u.business_id = a.business_id AND to_u.id = a.to_owner_id
       INNER JOIN users by_u ON by_u.business_id = a.business_id AND by_u.id = a.actor_id
       WHERE a.business_id = $1 ${asgTaskClause}
       ORDER BY a.created_at DESC, a.id DESC
       LIMIT 100`,
      evParams,
    );
    taskAssignments = asgRes.rows.map((r) => ({
      id: r.id,
      businessId: r.business_id,
      taskId: r.task_id,
      fromOwnerId: r.from_owner_id,
      fromOwnerName: r.from_owner_name,
      toOwnerId: r.to_owner_id,
      toOwnerName: r.to_owner_name,
      actorId: r.actor_id,
      actorName: r.actor_name,
      reason: r.reason,
      createdAt: toIso(r.created_at),
    }));
  } else {
    const permittedTaskList = [...permittedTaskIds].filter(
      (id) => !query.taskId || id === query.taskId,
    );

    if (permittedTaskList.length > 0) {
      const evRes = await db.query<{
        id: string;
        business_id: string;
        task_id: string;
        actor_id: string;
        actor_name: string;
        action: TaskEventAction;
        from_state: TaskStatus | null;
        to_state: TaskStatus;
        reason: string | null;
        created_at: Date | string;
      }>(
        `SELECT e.*, u.display_name AS actor_name
         FROM task_events e
         INNER JOIN users u ON u.business_id = e.business_id AND u.id = e.actor_id
         WHERE e.business_id = $1 AND e.task_id = ANY($2::text[])
         ORDER BY e.created_at DESC, e.id DESC
         LIMIT 100`,
        [actor.businessId, permittedTaskList],
      );
      taskEvents = evRes.rows.map((r) => ({
        id: r.id,
        businessId: r.business_id,
        taskId: r.task_id,
        actorId: r.actor_id,
        actorName: r.actor_name,
        action: r.action,
        fromState: r.from_state,
        toState: r.to_state,
        reason: r.reason,
        createdAt: toIso(r.created_at),
      }));

      const asgRes = await db.query<{
        id: string;
        business_id: string;
        task_id: string;
        from_owner_id: string | null;
        from_owner_name: string | null;
        to_owner_id: string;
        to_owner_name: string;
        actor_id: string;
        actor_name: string;
        reason: string | null;
        created_at: Date | string;
      }>(
        `SELECT a.*,
                from_u.display_name AS from_owner_name,
                to_u.display_name AS to_owner_name,
                by_u.display_name AS actor_name
         FROM task_assignments a
         LEFT JOIN users from_u ON from_u.business_id = a.business_id AND from_u.id = a.from_owner_id
         INNER JOIN users to_u ON to_u.business_id = a.business_id AND to_u.id = a.to_owner_id
         INNER JOIN users by_u ON by_u.business_id = a.business_id AND by_u.id = a.actor_id
         WHERE a.business_id = $1 AND a.task_id = ANY($2::text[])
         ORDER BY a.created_at DESC, a.id DESC
         LIMIT 100`,
        [actor.businessId, permittedTaskList],
      );
      taskAssignments = asgRes.rows.map((r) => ({
        id: r.id,
        businessId: r.business_id,
        taskId: r.task_id,
        fromOwnerId: r.from_owner_id,
        fromOwnerName: r.from_owner_name,
        toOwnerId: r.to_owner_id,
        toOwnerName: r.to_owner_name,
        actorId: r.actor_id,
        actorName: r.actor_name,
        reason: r.reason,
        createdAt: toIso(r.created_at),
      }));
    }
  }

  const audRes = await db.query<{
    id: string;
    actor: string;
    action: string;
    resource: string;
    outcome: 'succeeded' | 'denied' | 'failed';
    timestamp: Date | string;
  }>(
    `SELECT id, actor, action, resource, outcome, timestamp
     FROM audit_entries
     WHERE business_id = $1
     ORDER BY timestamp DESC, id DESC
     LIMIT 200`,
    [actor.businessId],
  );

  const permittedSets = {
    callIds: permittedCallIds,
    taskIds: permittedTaskIds,
    exportIds: permittedExportIds,
  };

  const auditEntries: AuditEntryView[] = audRes.rows
    .filter((row) => {
      if (query.callId && row.resource !== `call:${query.callId}`) {
        return false;
      }
      if (query.taskId && row.resource !== `task:${query.taskId}`) {
        return false;
      }
      return isAuditResourceVisibleToRole(actor.role, row.resource, permittedSets);
    })
    .slice(0, 100)
    .map((row) => ({
      id: row.id,
      actor: row.actor,
      action: row.action,
      resource: row.resource,
      outcome: row.outcome,
      timestamp: toIso(row.timestamp),
    }));

  return {
    deletedCalls,
    deletedTasks,
    taskEvents,
    taskAssignments,
    auditEntries,
  };
}
