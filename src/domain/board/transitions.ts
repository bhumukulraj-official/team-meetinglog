import { validationError } from '@/lib/errors';
import type { TaskRecord, TaskStatus } from '@/domain/tasks/types';
import type { TransitionResolution } from './types';

// ML-02: deterministic state machine transitions:
// task_open -> in_progress (move)
// in_progress -> approved_or_done (approve)
// approved_or_done -> in_progress (reopen, reason required)
export function resolveBoardTransition(
  fromStatus: TaskStatus,
  toStatus: TaskStatus,
  rawReason: string | null | undefined,
  configuredTargets?: readonly string[],
): TransitionResolution {
  const trimmedReason = rawReason ? rawReason.trim() : null;
  const normalizedReason = trimmedReason && trimmedReason.length > 0 ? trimmedReason : null;

  if (configuredTargets && !configuredTargets.includes(toStatus)) {
    throw validationError(
      `Illegal board transition from ${fromStatus} to ${toStatus}`,
      { toStatus: [`Allowed transitions from ${fromStatus}: ${configuredTargets.join(', ')}`] },
      'INVALID_TRANSITION',
    );
  }

  if (fromStatus === 'task_open' && toStatus === 'in_progress') {
    return {
      fromStatus,
      toStatus,
      eventAction: 'moved',
      requiredPermission: 'task:move',
      auditAction: 'task.move',
      reason: normalizedReason,
    };
  }

  if (fromStatus === 'in_progress' && toStatus === 'approved_or_done') {
    return {
      fromStatus,
      toStatus,
      eventAction: 'approved',
      requiredPermission: 'task:approve',
      auditAction: 'task.approve',
      reason: normalizedReason,
    };
  }

  if (fromStatus === 'approved_or_done' && toStatus === 'in_progress') {
    if (!normalizedReason) {
      throw validationError(
        'A reason is required when reopening an approved task',
        { reason: ['Provide a non-empty reason for reopening this task'] },
        'VALIDATION_ERROR',
      );
    }
    return {
      fromStatus,
      toStatus,
      eventAction: 'reopened',
      requiredPermission: 'task:reopen',
      auditAction: 'task.reopen',
      reason: normalizedReason,
    };
  }

  throw validationError(
    `Illegal board transition from ${fromStatus} to ${toStatus}`,
    { toStatus: [`Cannot move task directly from ${fromStatus} to ${toStatus}`] },
    'INVALID_TRANSITION',
  );
}

// ML-02: deterministic tie order by dueAt ASC, createdAt ASC, id ASC.
export function sortBoardTasks(tasks: readonly TaskRecord[]): TaskRecord[] {
  return [...tasks].sort((a, b) => {
    const dueDiff = Date.parse(a.dueAt) - Date.parse(b.dueAt);
    if (dueDiff !== 0) {
      return dueDiff;
    }
    const createdDiff = Date.parse(a.createdAt) - Date.parse(b.createdAt);
    if (createdDiff !== 0) {
      return createdDiff;
    }
    return a.id.localeCompare(b.id);
  });
}
