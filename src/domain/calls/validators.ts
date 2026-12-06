import { z } from 'zod';
import { validationError } from '@/lib/errors';
import type { ValidatedCreateCallInput, ValidatedUpdateCallInput } from './types';

const hasNoNullBytes = (value: string): boolean => !value.includes('\u0000');

export function isValidIanaTimeZone(timeZone: string): boolean {
  if (!timeZone || !hasNoNullBytes(timeZone)) {
    return false;
  }
  try {
    Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

const optionalBoundedText = (maxLen: number, fieldLabel: string) =>
  z
    .union([z.string(), z.null(), z.undefined()])
    .transform((val) => {
      if (val === null || val === undefined) {
        return null;
      }
      const trimmed = val.trim();
      return trimmed.length === 0 ? null : trimmed;
    })
    .refine(
      (val) => val === null || hasNoNullBytes(val),
      `${fieldLabel} contains invalid characters`,
    )
    .refine(
      (val) => val === null || val.length <= maxLen,
      `${fieldLabel} must be at most ${maxLen} characters`,
    );

// ML-01: strict allow-list schema; audio, recording, and transcription fields are forbidden.
const baseCallFields = {
  contactLabel: z
    .string()
    .trim()
    .min(1, 'Contact or company label is required')
    .max(200, 'Contact or company label must be at most 200 characters')
    .refine(hasNoNullBytes, 'Contact label contains invalid characters'),
  participants: optionalBoundedText(500, 'Participants'),
  calledAt: z
    .string()
    .min(1, 'Call date and time is required')
    .refine(
      (v) => !Number.isNaN(Date.parse(v)),
      'Call date and time must be a valid ISO timestamp',
    ),
  timeZone: z.string().trim().min(1).max(100).optional(),
  notes: z
    .string()
    .trim()
    .min(1, 'Typed call notes are required')
    .max(10_000, 'Typed call notes must be at most 10,000 characters')
    .refine(hasNoNullBytes, 'Typed call notes contain invalid characters'),
  outcome: optionalBoundedText(500, 'Outcome'),
};

const createCallSchema = z.object(baseCallFields).strict();

const updateCallSchema = z
  .object({
    ...baseCallFields,
    version: z.number().int().min(1, 'Version must be a positive integer'),
  })
  .strict();

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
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

export function validateCreateCallInput(
  raw: unknown,
  defaultTimeZone: string,
): ValidatedCreateCallInput {
  const parsed = createCallSchema.safeParse(raw);
  if (!parsed.success) {
    throw validationError(
      'Call record validation failed; review the highlighted fields',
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
    contactLabel: parsed.data.contactLabel,
    participants: parsed.data.participants,
    calledAt: new Date(parsed.data.calledAt),
    timeZone: resolvedTz,
    notes: parsed.data.notes,
    outcome: parsed.data.outcome,
  };
}

export function validateUpdateCallInput(
  raw: unknown,
  defaultTimeZone: string,
): ValidatedUpdateCallInput {
  const parsed = updateCallSchema.safeParse(raw);
  if (!parsed.success) {
    throw validationError(
      'Call record update validation failed; review the highlighted fields',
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
    contactLabel: parsed.data.contactLabel,
    participants: parsed.data.participants,
    calledAt: new Date(parsed.data.calledAt),
    timeZone: resolvedTz,
    notes: parsed.data.notes,
    outcome: parsed.data.outcome,
    version: parsed.data.version,
  };
}

export function validateListCallsQuery(params: URLSearchParams): {
  limit: number;
  offset: number;
} {
  const parsed = listQuerySchema.safeParse({
    limit: params.get('limit') ?? undefined,
    offset: params.get('offset') ?? undefined,
  });
  if (!parsed.success) {
    throw validationError('Invalid pagination parameters', formatZodIssues(parsed.error.issues));
  }
  return parsed.data;
}
