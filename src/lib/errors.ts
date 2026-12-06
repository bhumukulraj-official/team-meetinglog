export type ErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'CSRF_INVALID'
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'INVALID_TRANSITION'
  | 'STALE_VERSION'
  | 'STALE_CALL'
  | 'IDEMPOTENCY_CONFLICT'
  | 'ACTIVE_TASKS_EXIST'
  | 'CALL_DELETED'
  | 'TASK_DELETED'
  | 'TASK_APPROVED_LOCKED'
  | 'RATE_LIMITED'
  | 'STORAGE_FAILED'
  | 'INTERNAL_ERROR';

export class AppError extends Error {
  public readonly status: number;
  public readonly code: ErrorCode;
  public readonly details?: Record<string, string[]>;

  constructor(
    status: number,
    code: ErrorCode,
    message: string,
    details?: Record<string, string[]>,
  ) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function unauthenticatedError(message = 'Authentication required'): AppError {
  return new AppError(401, 'UNAUTHENTICATED', message);
}

export function forbiddenError(message = 'Access denied', code: ErrorCode = 'FORBIDDEN'): AppError {
  return new AppError(403, code, message);
}

export function notFoundError(message = 'Resource not found'): AppError {
  return new AppError(404, 'NOT_FOUND', message);
}

export function conflictError(code: ErrorCode, message: string): AppError {
  return new AppError(409, code, message);
}

export function validationError(
  message: string,
  details?: Record<string, string[]>,
  code: ErrorCode = 'VALIDATION_ERROR',
): AppError {
  return new AppError(422, code, message, details);
}

export function rateLimitedError(message = 'Too many requests; please retry shortly'): AppError {
  return new AppError(429, 'RATE_LIMITED', message);
}
