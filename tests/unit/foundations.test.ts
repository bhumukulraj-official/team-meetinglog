import { afterEach, describe, expect, it } from 'vitest';
import { AppError, conflictError, forbiddenError, validationError } from '@/lib/errors';
import { handleRouteError } from '@/lib/http';
import { MemoryIdempotencyStore, withIdempotencyKey } from '@/lib/idempotency';
import { logEvent, setLogSinkForTests } from '@/lib/logger';
import { assertVersion } from '@/lib/version';

describe('cross-cutting foundations: logger redaction, version guard, idempotency, error envelope', () => {
  afterEach(() => {
    setLogSinkForTests(null);
  });

  it('ML-X-06 redacts nested notes, contactLabel, participants, title, cookies, and secrets in logs', () => {
    const lines: string[] = [];
    setLogSinkForTests((line) => lines.push(line));

    logEvent('info', 'call.save.attempt', {
      requestId: 'req_test_01',
      businessId: 'biz_alpha',
      payload: {
        contactLabel: 'Secret Customer Corp',
        participants: 'Alice Secret, Bob Private',
        notes: 'Sensitive negotiation details',
        outcome: 'Confidential quote',
        nested: {
          title: 'Secret follow-up task',
          cookie: 'ml_session=super-secret-cookie',
          password: 'PlaintextPassword123!',
          csvContent: 'taskId,title\n1,Secret',
        },
      },
    });

    expect(lines.length).toBe(1);
    const raw = lines[0] ?? '';
    expect(raw).not.toContain('Secret Customer Corp');
    expect(raw).not.toContain('Alice Secret');
    expect(raw).not.toContain('Sensitive negotiation details');
    expect(raw).not.toContain('Confidential quote');
    expect(raw).not.toContain('Secret follow-up task');
    expect(raw).not.toContain('super-secret-cookie');
    expect(raw).not.toContain('PlaintextPassword123!');

    const parsed = JSON.parse(raw) as {
      event: string;
      requestId: string;
      payload: { contactLabel: string; nested: { cookie: string } };
    };
    expect(parsed.event).toBe('call.save.attempt');
    expect(parsed.requestId).toBe('req_test_01');
    expect(parsed.payload.contactLabel).toBe('[REDACTED]');
    expect(parsed.payload.nested.cookie).toBe('[REDACTED]');
  });

  it('assertVersion passes on matching version and throws 409 STALE_VERSION on mismatch', () => {
    expect(() => assertVersion(3, 3)).not.toThrow();
    try {
      assertVersion(4, 3);
      expect.fail('Expected stale version to throw');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).status).toBe(409);
      expect((err as AppError).code).toBe('STALE_VERSION');
    }
  });

  it('withIdempotencyKey replays matching requests and throws 409 IDEMPOTENCY_CONFLICT on mismatch', async () => {
    const store = new MemoryIdempotencyStore<{ batchId: string }>();
    let executions = 0;

    const first = await withIdempotencyKey(
      store,
      { scope: 'biz_alpha', key: 'exp_key_1', fingerprint: 'fp_same' },
      async () => {
        executions += 1;
        return { batchId: 'batch_001' };
      },
    );
    expect(first).toEqual({ value: { batchId: 'batch_001' }, replayed: false });

    const replay = await withIdempotencyKey(
      store,
      { scope: 'biz_alpha', key: 'exp_key_1', fingerprint: 'fp_same' },
      async () => {
        executions += 1;
        return { batchId: 'batch_002' };
      },
    );
    expect(replay).toEqual({ value: { batchId: 'batch_001' }, replayed: true });
    expect(executions).toBe(1);

    await expect(
      withIdempotencyKey(
        store,
        { scope: 'biz_alpha', key: 'exp_key_1', fingerprint: 'fp_different' },
        async () => ({ batchId: 'batch_003' }),
      ),
    ).rejects.toMatchObject({
      status: 409,
      code: 'IDEMPOTENCY_CONFLICT',
    });
  });

  it('maps typed errors to status codes and masks unexpected 500 internal details', async () => {
    process.env.APP_ORIGIN = 'https://meetinglog.example.test';
    process.env.DATABASE_URL = 'pglite://memory';
    process.env.SESSION_SECRET = 'synthetic-test-session-secret-minimum-32-chars';

    const req = new Request('https://meetinglog.example.test/api/calls', {
      headers: { 'x-request-id': 'req_custom_123' },
    });

    const res422 = handleRouteError(validationError('Invalid input', { notes: ['Required'] }), req);
    expect(res422.status).toBe(422);
    expect(res422.headers.get('x-request-id')).toBe('req_custom_123');
    expect(res422.headers.get('Content-Security-Policy')).toContain("default-src 'self'");
    expect(res422.headers.get('X-Content-Type-Options')).toBe('nosniff');

    const res403 = handleRouteError(forbiddenError(), req);
    expect(res403.status).toBe(403);

    const res409 = handleRouteError(conflictError('STALE_VERSION', 'Version conflict'), req);
    expect(res409.status).toBe(409);

    const res500 = handleRouteError(new Error('SELECT * FROM secret_sql_table failed'), req);
    expect(res500.status).toBe(500);
    const body500 = JSON.stringify(await res500.json());
    expect(body500).not.toContain('secret_sql_table');
  });
});
