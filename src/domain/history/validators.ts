import { z } from 'zod';
import { validationError } from '@/lib/errors';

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

const versionedLifecycleSchema = z
  .object({
    reason: optionalReason,
    version: z.number().int().min(1, 'Version must be a positive integer'),
  })
  .strict();

const historyQuerySchema = z.object({
  callId: z.string().trim().min(1).max(100).optional(),
  taskId: z.string().trim().min(1).max(100).optional(),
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

export function validateLifecycleMutationInput(raw: unknown): {
  reason: string | null;
  version: number;
} {
  const parsed = versionedLifecycleSchema.safeParse(raw);
  if (!parsed.success) {
    throw validationError(
      'Lifecycle request validation failed',
      formatZodIssues(parsed.error.issues),
    );
  }
  return parsed.data;
}

export function validateHistoryQuery(params: URLSearchParams): {
  callId?: string;
  taskId?: string;
} {
  const parsed = historyQuerySchema.safeParse({
    callId: params.get('callId') ?? undefined,
    taskId: params.get('taskId') ?? undefined,
  });
  if (!parsed.success) {
    throw validationError(
      'Invalid history filter parameters',
      formatZodIssues(parsed.error.issues),
    );
  }
  return parsed.data;
}
