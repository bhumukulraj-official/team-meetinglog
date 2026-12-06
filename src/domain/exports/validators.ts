import { z } from 'zod';
import { validationError } from '@/lib/errors';
import {
  ALLOWED_EXPORT_COLUMNS,
  type ExportColumn,
  type ValidatedCreateExportInput,
} from './types';

const hasNoNullBytes = (value: string): boolean => !value.includes('\u0000');

const optionalIsoDate = z
  .string()
  .nullish()
  .transform((val) => {
    if (val === null || val === undefined || val.trim() === '') {
      return null;
    }
    return val.trim();
  })
  .refine(
    (val) => val === null || !Number.isNaN(Date.parse(val)),
    'Date filter must be a valid ISO timestamp',
  );

// ML-04: allow-listed export columns only; unknown fields or non-approved statuses are rejected.
const createExportSchema = z
  .object({
    idempotencyKey: z
      .string()
      .trim()
      .min(1, 'Export idempotency key is required')
      .max(128, 'Export idempotency key must be at most 128 characters')
      .refine(hasNoNullBytes, 'Export idempotency key contains invalid characters'),
    selectedColumns: z
      .array(z.enum(ALLOWED_EXPORT_COLUMNS))
      .min(1, 'Select at least one approved export column')
      .max(ALLOWED_EXPORT_COLUMNS.length)
      .optional(),
    dueFrom: optionalIsoDate,
    dueTo: optionalIsoDate,
  })
  .strict();

function formatZodIssues(issues: z.core.$ZodIssue[]): Record<string, string[]> {
  const details: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join('.') : 'input';
    const list = details[key] ?? [];
    list.push(issue.message);
    details[key] = list;
  }
  return details;
}

export function validateCreateExportInput(raw: unknown): ValidatedCreateExportInput {
  const parsed = createExportSchema.safeParse(raw);
  if (!parsed.success) {
    throw validationError(
      'Export request validation failed; review selected columns and date filters',
      formatZodIssues(parsed.error.issues),
    );
  }

  const columns: ExportColumn[] = [];
  for (const col of parsed.data.selectedColumns ?? ALLOWED_EXPORT_COLUMNS) {
    if (!columns.includes(col)) {
      columns.push(col);
    }
  }

  const dueFrom = parsed.data.dueFrom ? new Date(parsed.data.dueFrom) : null;
  const dueTo = parsed.data.dueTo ? new Date(parsed.data.dueTo) : null;

  if (dueFrom && dueTo && dueFrom.getTime() > dueTo.getTime()) {
    throw validationError('dueFrom must be earlier than or equal to dueTo', {
      dueFrom: ['Start date must not be after end date'],
    });
  }

  return {
    idempotencyKey: parsed.data.idempotencyKey,
    selectedColumns: columns,
    dueFrom,
    dueTo,
  };
}
