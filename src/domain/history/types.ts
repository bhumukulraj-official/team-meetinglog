import type { TaskEventRecord } from '@/domain/board/types';
import type { CallRecord } from '@/domain/calls/types';
import type { TaskAssignmentRecord, TaskRecord } from '@/domain/tasks/types';

export interface AuditEntryView {
  id: string;
  actor: string;
  action: string;
  resource: string;
  outcome: 'succeeded' | 'denied' | 'failed';
  timestamp: string;
}

export interface HistorySummaryResponse {
  deletedCalls: CallRecord[];
  deletedTasks: TaskRecord[];
  taskEvents: TaskEventRecord[];
  taskAssignments: TaskAssignmentRecord[];
  auditEntries: AuditEntryView[];
}
