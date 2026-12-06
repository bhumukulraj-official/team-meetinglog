import { conflictError } from './errors';

export interface StoredIdempotentRecord<T> {
  fingerprint: string;
  value: T;
}

export interface IdempotencyStore<T> {
  get(scope: string, key: string): Promise<StoredIdempotentRecord<T> | null>;
  set(scope: string, key: string, record: StoredIdempotentRecord<T>): Promise<void>;
}

export class MemoryIdempotencyStore<T> implements IdempotencyStore<T> {
  private readonly records = new Map<string, StoredIdempotentRecord<T>>();

  async get(scope: string, key: string): Promise<StoredIdempotentRecord<T> | null> {
    return this.records.get(`${scope}:${key}`) ?? null;
  }

  async set(scope: string, key: string, record: StoredIdempotentRecord<T>): Promise<void> {
    this.records.set(`${scope}:${key}`, record);
  }
}

export async function withIdempotencyKey<T>(
  store: IdempotencyStore<T>,
  params: { scope: string; key: string; fingerprint: string },
  operation: () => Promise<T>,
): Promise<{ value: T; replayed: boolean }> {
  const existing = await store.get(params.scope, params.key);
  if (existing) {
    if (existing.fingerprint !== params.fingerprint) {
      throw conflictError(
        'IDEMPOTENCY_CONFLICT',
        'Idempotency key was already used with a different request filter or column set',
      );
    }
    return { value: existing.value, replayed: true };
  }

  const created = await operation();
  await store.set(params.scope, params.key, {
    fingerprint: params.fingerprint,
    value: created,
  });
  return { value: created, replayed: false };
}
