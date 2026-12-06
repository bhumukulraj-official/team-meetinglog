import { z } from 'zod';
import { isValidIanaTimeZone } from '@/domain/calls/validators';
import { validationError } from '@/lib/errors';
import type { TaskStatus, ValidatedCreateTaskInput, ValidatedUpdateTaskInput } from './types';

const hasNoNullBytes = (value: string): boolean => !value.includes('\u0000');

const optionalNotes = z
  .string()
  .nullish()
  .transform((val) => {
    if (val === null || val === undefined) {
      return '';
    }
    return val.trim();
  })
  .refine((val) => hasNoNullBytes(val), 'Task notes contain invalid characters')
  .refine((val) => val.length <= 5000, 'Task notes must be at most 5,000 characters');

const optionalReason = z
  .string()
  .nullish()
  .transform((val) => {
    if (val === null || val === undefined) {
      return null;
    }
    const trimmed = val.trim();
    return trimmed.length === 0 ? null : trimmed;
  })
  .refine((val) => val === null || hasNoNullBytes(val), 'Reason contains invalid characters')
  .refine((val) => val === null || val.length <= 500, 'Reason must be at most 500 characters');

// ML-04: strict allow-list schema; external notification fields are forbidden.
const baseTaskFields = {
  ownerId: z
    .string()
    .trim()
    .min(3, 'Task owner is required')
    .max(100, 'Task owner identifier is invalid')
    .refine(hasNoNullBytes, 'Task owner contains invalid characters'),
  title: z
    .string()
    .trim()
    .min(1, 'Task title is required')
    .max(300, 'Task title must be at most 300 characters')
    .refine(hasNoNullBytes, 'Task title contains invalid characters'),
  notes: optionalNotes,
  dueAt: z
    .string()
    .min(1, 'Due date and time is required')
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Due date and time must be a valid ISO timestamp'),
  timeZone: z.string().trim().min(1).max(100).optional(),
};

const createTaskSchema = z.object(baseTaskFields).strict();

const updateTaskSchema = z
  .object({
    ...baseTaskFields,
    reason: optionalReason,
    version: z.number().int().min(1, 'Version must be a positive integer'),
  })
  .strict();

const listTasksQuerySchema = z.object({
  ownerId: z.string().trim().min(1).max(100).optional(),
  status: z.enum(['task_open', 'in_progress', 'approved_or_done']).optional(),
  overdue: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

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

export function computeTaskOverdue(status: TaskStatus, dueAt: Date | string, now: Date): boolean {
  if (status === 'approved_or_done') {
    return false;
  }
  const dueMs = dueAt instanceof Date ? dueAt.getTime() : new Date(dueAt).getTime();
  return now.getTime() > dueMs;
}

export function validateCreateTaskInput(
  raw: unknown,
  defaultTimeZone: string,
): ValidatedCreateTaskInput {
  const parsed = createTaskSchema.safeParse(raw);
  if (!parsed.success) {
    throw validationError(
      'Task validation failed; review the highlighted fields',
      formatZodIssues(parsed.error.issues),
    );
  }
  const resolvedTz = parsed.data.timeZone ?? defaultTimeZone;
  if (!isValidIanaTimeZone(resolvedTz)) {
    throw validationError('Invalid IANA time zone', {
      timeZone: ['Provide a valid IANA time zone such as Asia/Kolkata'],
    });
  }
  return {
    ownerId: parsed.data.ownerId,
    title: parsed.data.title,
    notes: parsed.data.notes,
    dueAt: new Date(parsed.data.dueAt),
    timeZone: resolvedTz,
  };
}

export function validateUpdateTaskInput(
  raw: unknown,
  defaultTimeZone: string,
): ValidatedUpdateTaskInput {
  const parsed = updateTaskSchema.safeParse(raw);
  if (!parsed.success) {
    throw validationError(
      'Task update validation failed; review the highlighted fields',
      formatZodIssues(parsed.error.issues),
    );
  }
  const resolvedTz = parsed.data.timeZone ?? defaultTimeZone;
  if (!isValidIanaTimeZone(resolvedTz)) {
    throw validationError('Invalid IANA time zone', {
      timeZone: ['Provide a valid IANA time zone such as Asia/Kolkata'],
    });
  }
  return {
    ownerId: parsed.data.ownerId,
    title: parsed.data.title,
    notes: parsed.data.notes,
    dueAt: new Date(parsed.data.dueAt),
    timeZone: resolvedTz,
    reason: parsed.data.reason,
    version: parsed.data.version,
  };
}

export function validateListTasksQuery(params: URLSearchParams): {
  ownerId?: string;
  status?: TaskStatus;
  overdue?: boolean;
  limit: number;
  offset: number;
} {
  const parsed = listTasksQuerySchema.safeParse({
    ownerId: params.get('ownerId') ?? undefined,
    status: params.get('status') ?? undefined,
    overdue: params.get('overdue') ?? undefined,
    limit: params.get('limit') ?? undefined,
    offset: params.get('offset') ?? undefined,
  });
  if (!parsed.success) {
    throw validationError('Invalid task filter parameters', formatZodIssues(parsed.error.issues));
  }
  return {
    ownerId: parsed.data.ownerId,
    status: parsed.data.status,
    overdue: parsed.data.overdue === undefined ? undefined : parsed.data.overdue === 'true',
    limit: parsed.data.limit,
    offset: parsed.data.offset,
  };
}
