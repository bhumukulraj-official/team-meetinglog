export const ALLOWED_EXPORT_COLUMNS = [
  'taskId',
  'callId',
  'contactLabel',
  'taskTitle',
  'taskNotes',
  'ownerName',
  'ownerEmail',
  'dueAt',
  'timeZone',
  'status',
  'approvedAt',
] as const;

export type ExportColumn = (typeof ALLOWED_EXPORT_COLUMNS)[number];

export type ExportBatchStatus = 'pending' | 'completed' | 'empty' | 'failed';

export interface ApprovedExportRow {
  taskId: string;
  callId: string;
  contactLabel: string;
  taskTitle: string;
  taskNotes: string;
  ownerName: string;
  ownerEmail: string;
  dueAt: string;
  timeZone: string;
  status: 'approved_or_done';
  approvedAt: string;
}

export interface ExportBatchRecord {
  id: string;
  businessId: string;
  idempotencyKey: string;
  filterVersion: string;
  selectedColumns: ExportColumn[];
  dueFrom: string | null;
  dueTo: string | null;
  exportNumber: number;
  status: ExportBatchStatus;
  rowCount: number;
  errorCode: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  downloadUrl: string | null;
}

export interface ValidatedCreateExportInput {
  idempotencyKey: string;
  selectedColumns: ExportColumn[];
  dueFrom: Date | null;
  dueTo: Date | null;
}
