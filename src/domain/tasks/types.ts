export type TaskStatus = 'task_open' | 'in_progress' | 'approved_or_done';

export interface TaskRecord {
  id: string;
  businessId: string;
  callId: string;
  contactLabel: string;
  createdById: string;
  createdByName: string;
  ownerId: string;
  ownerName: string;
  title: string;
  notes: string;
  dueAt: string;
  timeZone: string;
  status: TaskStatus;
  approvedById: string | null;
  approvedAt: string | null;
  version: number;
  isOverdue: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TaskAssignmentRecord {
  id: string;
  businessId: string;
  taskId: string;
  fromOwnerId: string | null;
  fromOwnerName: string | null;
  toOwnerId: string;
  toOwnerName: string;
  actorId: string;
  actorName: string;
  reason: string | null;
  createdAt: string;
}

export interface ValidatedCreateTaskInput {
  ownerId: string;
  title: string;
  notes: string;
  dueAt: Date;
  timeZone: string;
}

export interface ValidatedUpdateTaskInput extends ValidatedCreateTaskInput {
  reason: string | null;
  version: number;
}
