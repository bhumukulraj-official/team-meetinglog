import type { Action } from '@/domain/access/types';
import type { TaskRecord, TaskStatus } from '@/domain/tasks/types';

export type TaskEventAction =
  'created' | 'moved' | 'approved' | 'reopened' | 'edited' | 'deleted' | 'restored';

export interface BoardColumnRecord {
  id: string;
  businessId: string;
  name: string;
  position: number;
  status: TaskStatus;
  allowedTransitions: TaskStatus[];
  tasks: TaskRecord[];
}

export interface TaskEventRecord {
  id: string;
  businessId: string;
  taskId: string;
  actorId: string;
  actorName: string;
  action: TaskEventAction;
  fromState: TaskStatus | null;
  toState: TaskStatus;
  reason: string | null;
  createdAt: string;
}

export interface TransitionResolution {
  fromStatus: TaskStatus;
  toStatus: TaskStatus;
  eventAction: 'moved' | 'approved' | 'reopened';
  requiredPermission: Extract<Action, 'task:move' | 'task:approve' | 'task:reopen'>;
  auditAction: 'task.move' | 'task.approve' | 'task.reopen';
  reason: string | null;
}
