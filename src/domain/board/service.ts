import { authorizeActor } from '@/domain/access/guard';
import type { AuthenticatedActor } from '@/domain/access/types';
import { recordAudit } from '@/domain/audit/record-audit';
import { mapTaskRow, SELECT_TASK_SQL, type TaskRow } from '@/domain/tasks/service';
import type { TaskRecord, TaskStatus } from '@/domain/tasks/types';
import { getClock } from '@/lib/clock';
import type { Database } from '@/lib/db';
import { conflictError, notFoundError } from '@/lib/errors';
import { newId } from '@/lib/id';
import { assertVersion } from '@/lib/version';
import { resolveBoardTransition, sortBoardTasks } from './transitions';
import type { BoardColumnRecord, TaskEventAction, TaskEventRecord } from './types';
import {
  validateApproveTaskInput,
  validateBoardQuery,
  validateMoveTaskInput,
  validateReopenTaskInput,
} from './validators';

interface BoardColumnRow {
  id: string;
  business_id: string;
  name: string;
  position: number;
  status: TaskStatus;
  allowed_transitions: TaskStatus[];
}

interface TaskEventRow {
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
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export async function getBoardReadModel(
  db: Database,
  actor: AuthenticatedActor,
  searchParams: URLSearchParams,
): Promise<{ columns: BoardColumnRecord[] }> {
  await authorizeActor(db, actor, 'board:read', { businessId: actor.businessId }, 'board:view');
  const query = validateBoardQuery(searchParams);
  const now = getClock().now();
  const nowIso = now.toISOString();

  const colRes = await db.query<BoardColumnRow>(
    `SELECT id, business_id, name, position, status, allowed_transitions
     FROM board_columns
     WHERE business_id = $1
     ORDER BY position ASC, id ASC`,
    [actor.businessId],
  );

  const conditions: string[] = [
    't.business_id = $1',
    't.deleted_at IS NULL',
    'c.deleted_at IS NULL',
  ];
  const params: unknown[] = [actor.businessId];

  if (actor.role === 'task_owner') {
    params.push(actor.userId);
    conditions.push(`t.owner_id = $${params.length}`);
  }

  if (query.ownerId) {
    params.push(query.ownerId);
    conditions.push(`t.owner_id = $${params.length}`);
  }

  if (query.overdue === true) {
    params.push(nowIso);
    conditions.push(`t.status <> 'approved_or_done' AND t.due_at < $${params.length}`);
  }

  const tasksRes = await db.query<TaskRow>(
    `${SELECT_TASK_SQL}
     WHERE ${conditions.join(' AND ')}
     ORDER BY t.due_at ASC, t.created_at ASC, t.id ASC
     LIMIT 500`,
    params,
  );

  const mappedTasks = tasksRes.rows.map((r) => mapTaskRow(r, now));
  const grouped = new Map<TaskStatus, TaskRecord[]>();
  for (const col of colRes.rows) {
    grouped.set(col.status, []);
  }
  for (const task of mappedTasks) {
    const bucket = grouped.get(task.status);
    if (bucket) {
      bucket.push(task);
    }
  }

  const columns: BoardColumnRecord[] = colRes.rows.map((col) => ({
    id: col.id,
    businessId: col.business_id,
    name: col.name,
    position: col.position,
    status: col.status,
    allowedTransitions: col.allowed_transitions,
    tasks: sortBoardTasks(grouped.get(col.status) ?? []),
  }));

  return { columns };
}

async function executeTransition(
  db: Database,
  actor: AuthenticatedActor,
  taskId: string,
  toStatus: TaskStatus,
  rawReason: string | null,
  expectedVersion: number,
): Promise<{ task: TaskRecord; event: TaskEventRecord }> {
  const existingRes = await db.query<TaskRow>(`${SELECT_TASK_SQL} WHERE t.id = $1 LIMIT 1`, [
    taskId,
  ]);
  const existing = existingRes.rows[0];
  if (!existing) {
    throw notFoundError('Task not found');
  }

  // Cross-team protection first via task:read check so cross-business IDs return 404 before leaking status
  if (actor.businessId !== existing.business_id) {
    await authorizeActor(
      db,
      actor,
      'task:move',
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
    throw conflictError('TASK_DELETED', 'Cannot move a deleted task');
  }

  const colRes = await db.query<{ allowed_transitions: string[] }>(
    `SELECT allowed_transitions
     FROM board_columns
     WHERE business_id = $1 AND status = $2
     LIMIT 1`,
    [existing.business_id, existing.status],
  );
  const configuredTargets = colRes.rows[0]?.allowed_transitions;

  // Determine exact required action (task:move, task:approve, or task:reopen) and validate transition
  const resolution = resolveBoardTransition(
    existing.status,
    toStatus,
    rawReason,
    configuredTargets,
  );

  await authorizeActor(
    db,
    actor,
    resolution.requiredPermission,
    {
      businessId: existing.business_id,
      ownerId: existing.owner_id,
      createdById: existing.created_by_id,
      callAuthorId: existing.call_author_id,
    },
    `task:${taskId}`,
  );

  assertVersion(existing.version, expectedVersion);

  const now = getClock().now();
  const nowIso = now.toISOString();
  const eventId = newId('evt');

  const approvedAt = resolution.eventAction === 'approved' ? nowIso : null;
  const approvedById = resolution.eventAction === 'approved' ? actor.userId : null;

  return db.withTransaction(async (tx) => {
    const updateRes = await tx.query<{ id: string }>(
      `UPDATE tasks
       SET status = $1,
           approved_at = $2,
           approved_by_id = $3,
           version = version + 1,
           updated_at = $4
       WHERE business_id = $5
         AND id = $6
         AND version = $7
         AND deleted_at IS NULL
       RETURNING id`,
      [
        resolution.toStatus,
        approvedAt,
        approvedById,
        nowIso,
        actor.businessId,
        taskId,
        expectedVersion,
      ],
    );

    if (updateRes.rows.length === 0) {
      throw conflictError(
        'STALE_VERSION',
        'Task was modified by another request; refresh the board and try again',
      );
    }

    await tx.query(
      `INSERT INTO task_events (
        id, business_id, task_id, actor_id, action, from_state, to_state, reason, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        eventId,
        actor.businessId,
        taskId,
        actor.userId,
        resolution.eventAction,
        resolution.fromStatus,
        resolution.toStatus,
        resolution.reason,
        nowIso,
      ],
    );

    await recordAudit(tx, {
      businessId: actor.businessId,
      actor: actor.userId,
      action: resolution.auditAction,
      resource: `task:${taskId}`,
      outcome: 'succeeded',
    });

    const refreshedRes = await tx.query<TaskRow>(
      `${SELECT_TASK_SQL} WHERE t.business_id = $1 AND t.id = $2`,
      [actor.businessId, taskId],
    );
    const refreshed = refreshedRes.rows[0];
    if (!refreshed) {
      throw notFoundError('Task not found');
    }

    return {
      task: mapTaskRow(refreshed, now),
      event: {
        id: eventId,
        businessId: actor.businessId,
        taskId,
        actorId: actor.userId,
        actorName: actor.displayName ?? actor.userId,
        action: resolution.eventAction,
        fromState: resolution.fromStatus,
        toState: resolution.toStatus,
        reason: resolution.reason,
        createdAt: nowIso,
      },
    };
  });
}

export async function moveTaskOnBoard(
  db: Database,
  actor: AuthenticatedActor,
  taskId: string,
  rawInput: unknown,
): Promise<{ task: TaskRecord; event: TaskEventRecord }> {
  const input = validateMoveTaskInput(rawInput);
  return executeTransition(db, actor, taskId, input.toStatus, input.reason, input.version);
}

export async function approveTaskOnBoard(
  db: Database,
  actor: AuthenticatedActor,
  taskId: string,
  rawInput: unknown,
): Promise<{ task: TaskRecord; event: TaskEventRecord }> {
  const input = validateApproveTaskInput(rawInput);
  return executeTransition(db, actor, taskId, 'approved_or_done', input.reason, input.version);
}

export async function reopenTaskOnBoard(
  db: Database,
  actor: AuthenticatedActor,
  taskId: string,
  rawInput: unknown,
): Promise<{ task: TaskRecord; event: TaskEventRecord }> {
  const input = validateReopenTaskInput(rawInput);
  return executeTransition(db, actor, taskId, 'in_progress', input.reason, input.version);
}

export async function listTaskEvents(
  db: Database,
  actor: AuthenticatedActor,
  taskId: string,
): Promise<TaskEventRecord[]> {
  const taskRes = await db.query<TaskRow>(`${SELECT_TASK_SQL} WHERE t.id = $1 LIMIT 1`, [taskId]);
  const task = taskRes.rows[0];
  if (!task) {
    throw notFoundError('Task not found');
  }

  await authorizeActor(
    db,
    actor,
    'history:read',
    {
      businessId: task.business_id,
      ownerId: task.owner_id,
      createdById: task.created_by_id,
      callAuthorId: task.call_author_id,
    },
    `task:${taskId}`,
  );

  const eventsRes = await db.query<TaskEventRow>(
    `SELECT e.*, u.display_name AS actor_name
     FROM task_events e
     INNER JOIN users u ON u.business_id = e.business_id AND u.id = e.actor_id
     WHERE e.business_id = $1 AND e.task_id = $2
     ORDER BY e.created_at ASC, e.id ASC`,
    [task.business_id, taskId],
  );

  return eventsRes.rows.map((row) => ({
    id: row.id,
    businessId: row.business_id,
    taskId: row.task_id,
    actorId: row.actor_id,
    actorName: row.actor_name,
    action: row.action,
    fromState: row.from_state,
    toState: row.to_state,
    reason: row.reason,
    createdAt: toIso(row.created_at),
  }));
}
