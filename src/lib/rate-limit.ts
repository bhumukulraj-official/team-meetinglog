import { getClock } from './clock';
import { rateLimitedError } from './errors';

interface Bucket {
  timestamps: number[];
}

const buckets = new Map<string, Bucket>();

export function enforceRateLimit(key: string, maxRequests: number, windowMs: number): void {
  const nowMs = getClock().now().getTime();
  const cutoff = nowMs - windowMs;
  const existing = buckets.get(key);
  const recent = existing ? existing.timestamps.filter((t) => t > cutoff) : [];

  if (recent.length >= maxRequests) {
    buckets.set(key, { timestamps: recent });
    throw rateLimitedError();
  }

  recent.push(nowMs);
  buckets.set(key, { timestamps: recent });
}

export function resetRateLimitsForTests(): void {
  buckets.clear();
}
