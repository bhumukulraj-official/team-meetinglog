import { authorizeActor } from '@/domain/access/guard';
import type { AuthenticatedActor } from '@/domain/access/types';
import { recordAudit } from '@/domain/audit/record-audit';
import { getClock } from '@/lib/clock';
import type { Database, DbQueryable } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { conflictError, notFoundError, validationError } from '@/lib/errors';
import { newId } from '@/lib/id';
import { assertVersion } from '@/lib/version';
import type { TaskAssignmentRecord, TaskRecord, TaskStatus } from './types';
import {
  computeTaskOverdue,
  validateCreateTaskInput,
  validateListTasksQuery,
  validateUpdateTaskInput,
} from './validators';

export interface TaskRow {
  id: string;
  business_id: string;
  call_id: string;
  contact_label: string;
  call_author_id: string;
  created_by_id: string;
  created_by_name: string;
  owner_id: string;
  owner_name: string;
  title: string;
  notes: string;
  due_at: Date | string;
  time_zone: string;
  status: TaskStatus;
  approved_by_id: string | null;
  approved_at: Date | string | null;
  version: number;
  deleted_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface AssignmentRow {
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
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function mapTaskRow(row: TaskRow, now: Date): TaskRecord {
  return {
    id: row.id,
    businessId: row.business_id,
    callId: row.call_id,
    contactLabel: row.contact_label,
    createdById: row.created_by_id,
    createdByName: row.created_by_name,
    ownerId: row.owner_id,
    ownerName: row.owner_name,
    title: row.title,
    notes: row.notes,
    dueAt: toIso(row.due_at),
    timeZone: row.time_zone,
    status: row.status,
    approvedById: row.approved_by_id,
    approvedAt: row.approved_at ? toIso(row.approved_at) : null,
    version: row.version,
    isOverdue: computeTaskOverdue(row.status, row.due_at, now),
    deletedAt: row.deleted_at ? toIso(row.deleted_at) : null,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function mapAssignmentRow(row: AssignmentRow): TaskAssignmentRecord {
  return {
    id: row.id,
    businessId: row.business_id,
    taskId: row.task_id,
    fromOwnerId: row.from_owner_id,
    fromOwnerName: row.from_owner_name,
    toOwnerId: row.to_owner_id,
    toOwnerName: row.to_owner_name,
    actorId: row.actor_id,
    actorName: row.actor_name,
    reason: row.reason,
    createdAt: toIso(row.created_at),
  };
}

export const SELECT_TASK_SQL = `
  SELECT t.*,
         c.contact_label,
         c.author_id AS call_author_id,
         creator.display_name AS created_by_name,
         owner_u.display_name AS owner_name
  FROM tasks t
  INNER JOIN call_records c ON c.business_id = t.business_id AND c.id = t.call_id
  INNER JOIN users creator ON creator.business_id = t.business_id AND creator.id = t.created_by_id
  INNER JOIN users owner_u ON owner_u.business_id = t.business_id AND owner_u.id = t.owner_id
`;

async function assertActiveTeamOwner(
  tx: DbQueryable,
  businessId: string,
  ownerId: string,
): Promise<void> {
  const res = await tx.query<{ active: boolean }>(
    `SELECT active FROM users WHERE business_id = $1 AND id = $2 LIMIT 1`,
    [businessId, ownerId],
  );
  const owner = res.rows[0];
  if (!owner || !owner.active) {
    throw validationError('Assigned task owner must be an active member of your team', {
      ownerId: ['Select an active team member as task owner'],
    });
  }
}

export async function listTaskAssignments(
  tx: DbQueryable,
  businessId: string,
  taskId: string,
): Promise<TaskAssignmentRecord[]> {
  const res = await tx.query<AssignmentRow>(
    `SELECT a.*,
            from_u.display_name AS from_owner_name,
            to_u.display_name AS to_owner_name,
            by_u.display_name AS actor_name
     FROM task_assignments a
     LEFT JOIN users from_u ON from_u.business_id = a.business_id AND from_u.id = a.from_owner_id
     INNER JOIN users to_u ON to_u.business_id = a.business_id AND to_u.id = a.to_owner_id
     INNER JOIN users by_u ON by_u.business_id = a.business_id AND by_u.id = a.actor_id
     WHERE a.business_id = $1 AND a.task_id = $2
     ORDER BY a.created_at ASC, a.id ASC`,
    [businessId, taskId],
  );
  return res.rows.map(mapAssignmentRow);
}

export async function createTaskForCall(
  db: Database,
  actor: AuthenticatedActor,
  callId: string,
  rawInput: unknown,
): Promise<{ task: TaskRecord; assignments: TaskAssignmentRecord[] }> {
  const callRes = await db.query<{
    id: string;
    business_id: string;
    author_id: string;
    deleted_at: Date | string | null;
  }>(
    `SELECT id, business_id, author_id, deleted_at
     FROM call_records
     WHERE id = $1
     LIMIT 1`,
    [callId],
  );
  const call = callRes.rows[0];
  if (!call) {
    throw notFoundError('Call record not found');
  }

  await authorizeActor(
    db,
    actor,
    'task:create',
    {
      businessId: call.business_id,
      callAuthorId: call.author_id,
    },
    `call:${callId}`,
  );

  if (call.deleted_at) {
    throw notFoundError('Call record not found');
  }

  const input = validateCreateTaskInput(rawInput, getEnv().CALL_TIME_ZONE);
  await assertActiveTeamOwner(db, actor.businessId, input.ownerId);

  const taskId = newId('tsk');
  const assignmentId = newId('asg');
  const eventId = newId('evt');
  const now = getClock().now();
  const nowIso = now.toISOString();

  return db.withTransaction(async (tx) => {
    await tx.query(
      `INSERT INTO tasks (
        id, business_id, call_id, created_by_id, owner_id, title, notes,
        due_at, time_zone, status, version, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'task_open', 1, $10, $10)`,
      [
        taskId,
        actor.businessId,
        callId,
        actor.userId,
        input.ownerId,
        input.title,
        input.notes,
        input.dueAt.toISOString(),
        input.timeZone,
        nowIso,
      ],
    );

    await tx.query(
      `INSERT INTO task_assignments (
        id, business_id, task_id, from_owner_id, to_owner_id, actor_id, reason, created_at
      ) VALUES ($1, $2, $3, NULL, $4, $5, 'Initial owner assignment', $6)`,
      [assignmentId, actor.businessId, taskId, input.ownerId, actor.userId, nowIso],
    );

    await tx.query(
      `INSERT INTO task_events (
        id, business_id, task_id, actor_id, action, from_state, to_state, reason, created_at
      ) VALUES ($1, $2, $3, $4, 'created', NULL, 'task_open', NULL, $5)`,
      [eventId, actor.businessId, taskId, actor.userId, nowIso],
    );

    await recordAudit(tx, {
      businessId: actor.businessId,
      actor: actor.userId,
      action: 'task.create',
      resource: `task:${taskId}`,
      outcome: 'succeeded',
    });

    const rowRes = await tx.query<TaskRow>(
      `${SELECT_TASK_SQL} WHERE t.business_id = $1 AND t.id = $2`,
      [actor.businessId, taskId],
    );
    const row = rowRes.rows[0];
    if (!row) {
      throw notFoundError('Created task not found');
    }
    const assignments = await listTaskAssignments(tx, actor.businessId, taskId);
    return {
      task: mapTaskRow(row, now),
      assignments,
    };
  });
}

export async function listTasksForCall(
  db: Database,
  actor: AuthenticatedActor,
  callId: string,
): Promise<TaskRecord[]> {
  const callRes = await db.query<{
    id: string;
    business_id: string;
    author_id: string;
    deleted_at: Date | string | null;
  }>(
    `SELECT id, business_id, author_id, deleted_at
     FROM call_records
     WHERE id = $1
     LIMIT 1`,
    [callId],
  );
  const call = callRes.rows[0];
  if (!call) {
    throw notFoundError('Call record not found');
  }

  let linkedToOwnerTask = false;
  if (actor.businessId === call.business_id) {
    const ownRes = await db.query<{ ok: number }>(
      `SELECT 1 AS ok
       FROM tasks
       WHERE business_id = $1 AND call_id = $2 AND owner_id = $3 AND deleted_at IS NULL
       LIMIT 1`,
      [call.business_id, callId, actor.userId],
    );
    linkedToOwnerTask = ownRes.rows.length > 0;
  }

  await authorizeActor(
    db,
    actor,
    'call:read',
    {
      businessId: call.business_id,
      authorId: call.author_id,
      linkedToOwnerTask,
    },
    `call:${callId}`,
  );

  if (call.deleted_at) {
    throw notFoundError('Call record not found');
  }

  const now = getClock().now();

  if (actor.role === 'task_owner') {
    const res = await db.query<TaskRow>(
      `${SELECT_TASK_SQL}
       WHERE t.business_id = $1
         AND t.call_id = $2
         AND t.owner_id = $3
         AND t.deleted_at IS NULL
       ORDER BY t.due_at ASC, t.id ASC`,
      [actor.businessId, callId, actor.userId],
    );
    return res.rows.map((r) => mapTaskRow(r, now));
  }

  const res = await db.query<TaskRow>(
    `${SELECT_TASK_SQL}
     WHERE t.business_id = $1
       AND t.call_id = $2
       AND t.deleted_at IS NULL
     ORDER BY t.due_at ASC, t.id ASC`,
    [actor.businessId, callId],
  );
  return res.rows.map((r) => mapTaskRow(r, now));
}

export async function listTasksForActor(
  db: Database,
  actor: AuthenticatedActor,
  searchParams: URLSearchParams,
): Promise<{ tasks: TaskRecord[]; limit: number; offset: number }> {
  const query = validateListTasksQuery(searchParams);
  const now = getClock().now();
  const nowIso = now.toISOString();

  const conditions: string[] = [
    't.business_id = $1',
    't.deleted_at IS NULL',
    'c.deleted_at IS NULL',
  ];
  const params: unknown[] = [actor.businessId];

  if (actor.role === 'task_owner') {
    params.push(actor.userId);
    conditions.push(`t.owner_id = $${params.length}`);
  } else if (actor.role === 'rep') {
    params.push(actor.userId);
    conditions.push(
      `(t.owner_id = $${params.length} OR t.created_by_id = $${params.length} OR c.author_id = $${params.length})`,
    );
  }

  if (query.ownerId) {
    params.push(query.ownerId);
    conditions.push(`t.owner_id = $${params.length}`);
  }

  if (query.status) {
    params.push(query.status);
    conditions.push(`t.status = $${params.length}`);
  }

  if (query.overdue === true) {
    params.push(nowIso);
    conditions.push(`t.status <> 'approved_or_done' AND t.due_at < $${params.length}`);
  } else if (query.overdue === false) {
    params.push(nowIso);
    conditions.push(`(t.status = 'approved_or_done' OR t.due_at >= $${params.length})`);
  }

  params.push(query.limit, query.offset);
  const limitIdx = params.length - 1;
  const offsetIdx = params.length;

  const res = await db.query<TaskRow>(
    `${SELECT_TASK_SQL}
     WHERE ${conditions.join(' AND ')}
     ORDER BY t.due_at ASC, t.id ASC
     LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    params,
  );

  return {
    tasks: res.rows.map((r) => mapTaskRow(r, now)),
    limit: query.limit,
    offset: query.offset,
  };
}

export async function getTaskById(
  db: Database,
  actor: AuthenticatedActor,
  taskId: string,
): Promise<{ task: TaskRecord; assignments: TaskAssignmentRecord[] }> {
  const res = await db.query<TaskRow>(`${SELECT_TASK_SQL} WHERE t.id = $1 LIMIT 1`, [taskId]);
  const row = res.rows[0];
  if (!row) {
    throw notFoundError('Task not found');
  }

  await authorizeActor(
    db,
    actor,
    'task:read',
    {
      businessId: row.business_id,
      ownerId: row.owner_id,
      createdById: row.created_by_id,
      callAuthorId: row.call_author_id,
    },
    `task:${taskId}`,
  );

  if (row.deleted_at) {
    throw notFoundError('Task not found');
  }

  const now = getClock().now();
  const assignments = await listTaskAssignments(db, row.business_id, taskId);
  return {
    task: mapTaskRow(row, now),
    assignments,
  };
}

export async function updateTaskRecord(
  db: Database,
  actor: AuthenticatedActor,
  taskId: string,
  rawInput: unknown,
): Promise<{ task: TaskRecord; assignments: TaskAssignmentRecord[] }> {
  const res = await db.query<TaskRow>(`${SELECT_TASK_SQL} WHERE t.id = $1 LIMIT 1`, [taskId]);
  const existing = res.rows[0];
  if (!existing) {
    throw notFoundError('Task not found');
  }

  // First ensure actor is within the business (or gets 404 cross-team) and can at least edit
  await authorizeActor(
    db,
    actor,
    'task:edit',
    {
      businessId: existing.business_id,
      ownerId: existing.owner_id,
      createdById: existing.created_by_id,
      callAuthorId: existing.call_author_id,
    },
    `task:${taskId}`,
  );

  const input = validateUpdateTaskInput(rawInput, getEnv().CALL_TIME_ZONE);
  const isReassigning = input.ownerId !== existing.owner_id;

  if (isReassigning) {
    await authorizeActor(
      db,
      actor,
      'task:reassign',
      {
        businessId: existing.business_id,
        ownerId: existing.owner_id,
        createdById: existing.created_by_id,
        callAuthorId: existing.call_author_id,
      },
      `task:${taskId}`,
    );
  }

  if (existing.deleted_at) {
    throw conflictError('TASK_DELETED', 'Cannot update a deleted task');
  }

  if (existing.status === 'approved_or_done') {
    throw conflictError(
      'TASK_APPROVED_LOCKED',
      'Approved tasks cannot be edited or reassigned unless reopened by a team lead',
    );
  }

  assertVersion(existing.version, input.version);
  await assertActiveTeamOwner(db, actor.businessId, input.ownerId);

  const now = getClock().now();
  const nowIso = now.toISOString();

  return db.withTransaction(async (tx) => {
    const updateRes = await tx.query<{ id: string }>(
      `UPDATE tasks
       SET owner_id = $1,
           title = $2,
           notes = $3,
           due_at = $4,
           time_zone = $5,
           version = version + 1,
           updated_at = $6
       WHERE business_id = $7
         AND id = $8
         AND version = $9
         AND deleted_at IS NULL
       RETURNING id`,
      [
        input.ownerId,
        input.title,
        input.notes,
        input.dueAt.toISOString(),
        input.timeZone,
        nowIso,
        actor.businessId,
        taskId,
        input.version,
      ],
    );

    if (updateRes.rows.length === 0) {
      throw conflictError(
        'STALE_VERSION',
        'Task was modified by another request; refresh and try again',
      );
    }

    if (isReassigning) {
      await tx.query(
        `INSERT INTO task_assignments (
          id, business_id, task_id, from_owner_id, to_owner_id, actor_id, reason, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          newId('asg'),
          actor.businessId,
          taskId,
          existing.owner_id,
          input.ownerId,
          actor.userId,
          input.reason ?? 'Reassigned task owner',
          nowIso,
        ],
      );
    }

    await tx.query(
      `INSERT INTO task_events (
        id, business_id, task_id, actor_id, action, from_state, to_state, reason, created_at
      ) VALUES ($1, $2, $3, $4, 'edited', $5, $5, $6, $7)`,
      [newId('evt'), actor.businessId, taskId, actor.userId, existing.status, input.reason, nowIso],
    );

    await recordAudit(tx, {
      businessId: actor.businessId,
      actor: actor.userId,
      action: isReassigning ? 'task.reassign' : 'task.edit',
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
    const assignments = await listTaskAssignments(tx, actor.businessId, taskId);
    return {
      task: mapTaskRow(row, now),
      assignments,
    };
  });
}
