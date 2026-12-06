import { z } from 'zod';
import { validationError } from '@/lib/errors';
import type { TaskStatus } from '@/domain/tasks/types';

const hasNoNullBytes = (value: string): boolean => !value.includes('\u0000');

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

const moveTaskSchema = z
  .object({
    toStatus: z.enum(['task_open', 'in_progress', 'approved_or_done']),
    reason: optionalReason,
    version: z.number().int().min(1, 'Version must be a positive integer'),
  })
  .strict();

const approveTaskSchema = z
  .object({
    reason: optionalReason,
    version: z.number().int().min(1, 'Version must be a positive integer'),
  })
  .strict();

const reopenTaskSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(1, 'A reason is required when reopening an approved task')
      .max(500, 'Reason must be at most 500 characters')
      .refine(hasNoNullBytes, 'Reason contains invalid characters'),
    version: z.number().int().min(1, 'Version must be a positive integer'),
  })
  .strict();

const boardQuerySchema = z.object({
  ownerId: z.string().trim().min(1).max(100).optional(),
  overdue: z.enum(['true', 'false']).optional(),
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

export function validateMoveTaskInput(raw: unknown): {
  toStatus: TaskStatus;
  reason: string | null;
  version: number;
} {
  const parsed = moveTaskSchema.safeParse(raw);
  if (!parsed.success) {
    throw validationError('Move request validation failed', formatZodIssues(parsed.error.issues));
  }
  return parsed.data;
}

export function validateApproveTaskInput(raw: unknown): {
  reason: string | null;
  version: number;
} {
  const parsed = approveTaskSchema.safeParse(raw);
  if (!parsed.success) {
    throw validationError(
      'Approve request validation failed',
      formatZodIssues(parsed.error.issues),
    );
  }
  return parsed.data;
}

export function validateReopenTaskInput(raw: unknown): {
  reason: string;
  version: number;
} {
  const parsed = reopenTaskSchema.safeParse(raw);
  if (!parsed.success) {
    throw validationError(
      'A reason is required when reopening an approved task',
      formatZodIssues(parsed.error.issues),
    );
  }
  return parsed.data;
}

export function validateBoardQuery(params: URLSearchParams): {
  ownerId?: string;
  overdue?: boolean;
} {
  const parsed = boardQuerySchema.safeParse({
    ownerId: params.get('ownerId') ?? undefined,
    overdue: params.get('overdue') ?? undefined,
  });
  if (!parsed.success) {
    throw validationError('Invalid board filter parameters', formatZodIssues(parsed.error.issues));
  }
  return {
    ownerId: parsed.data.ownerId,
    overdue: parsed.data.overdue === undefined ? undefined : parsed.data.overdue === 'true',
  };
}
