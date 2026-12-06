import type { Role } from '@/domain/access/types';
import { conflictError } from '@/lib/errors';

// ML-05: deleting a call that still has active tasks is refused with 409 ACTIVE_TASKS_EXIST.
export function assertCanSoftDeleteCallState(
  isCallDeleted: boolean,
  activeTaskCount: number,
): void {
  if (isCallDeleted) {
    throw conflictError('CALL_DELETED', 'Call record is already deleted');
  }
  if (activeTaskCount > 0) {
    throw conflictError(
      'ACTIVE_TASKS_EXIST',
      'Cannot soft-delete a call record while active follow-up tasks are linked to it',
    );
  }
}

export function assertCanRestoreCallState(isCallDeleted: boolean): void {
  if (!isCallDeleted) {
    throw conflictError('INVALID_TRANSITION', 'Call record is not deleted');
  }
}

export function assertCanSoftDeleteTaskState(isTaskDeleted: boolean): void {
  if (isTaskDeleted) {
    throw conflictError('TASK_DELETED', 'Task is already deleted');
  }
}

// ML-05: restore needs the parent call to be active.
export function assertCanRestoreTaskState(
  isTaskDeleted: boolean,
  isParentCallDeleted: boolean,
): void {
  if (!isTaskDeleted) {
    throw conflictError('INVALID_TRANSITION', 'Task is not deleted');
  }
  if (isParentCallDeleted) {
    throw conflictError(
      'STALE_CALL',
      'Cannot restore a task while its parent call record is deleted; restore the call first',
    );
  }
}

export function isAuditResourceVisibleToRole(
  role: Role,
  resource: string,
  permitted: {
    callIds: ReadonlySet<string>;
    taskIds: ReadonlySet<string>;
    exportIds: ReadonlySet<string>;
  },
): boolean {
  if (role === 'team_lead') {
    return true;
  }
  if (role === 'rep') {
    if (resource.startsWith('call:')) {
      return permitted.callIds.has(resource.slice('call:'.length));
    }
    if (resource.startsWith('task:')) {
      return permitted.taskIds.has(resource.slice('task:'.length));
    }
    if (resource.startsWith('export:')) {
      return permitted.exportIds.has(resource.slice('export:'.length));
    }
    return false;
  }
  if (role === 'task_owner') {
    if (resource.startsWith('task:')) {
      return permitted.taskIds.has(resource.slice('task:'.length));
    }
    return false;
  }
  return false;
}
