import { describe, expect, it } from 'vitest';
import { can } from '../../src/domain/access/policy';
import { createServiceActor } from '../../src/domain/access/service-actor';
import { computeRetentionCutoff } from '../../src/domain/retention/purge';

describe('Stage 35 retention cutoff maths and restricted service identity (ML-X-05, ML-X-06)', () => {
  it('computes exact UTC retention cutoffs from an injected fixed clock and rejects non-positive days', () => {
    const fixedNow = new Date('2026-12-06T12:00:00.000Z');
    expect(computeRetentionCutoff(fixedNow, 30).toISOString()).toBe('2026-11-06T12:00:00.000Z');
    expect(computeRetentionCutoff(fixedNow, 365).toISOString()).toBe('2025-12-06T12:00:00.000Z');

    expect(() => computeRetentionCutoff(fixedNow, 0)).toThrow(/positive/i);
    expect(() => computeRetentionCutoff(fixedNow, -5)).toThrow(/positive/i);
  });

  it('ML-X-05: service actor can compute overdue projections and render exports, and cannot approve, reassign, or delete', () => {
    const svc = createServiceActor('biz_alpha');
    const ctx = {
      businessId: 'biz_alpha',
      authorId: svc.userId,
      createdById: svc.userId,
      callAuthorId: svc.userId,
      ownerId: svc.userId,
    };

    expect(can(svc, 'projection:overdue', ctx)).toBe(true);
    expect(can(svc, 'export:render', ctx)).toBe(true);

    expect(can(svc, 'task:approve', ctx)).toBe(false);
    expect(can(svc, 'task:reassign', ctx)).toBe(false);
    expect(can(svc, 'task:delete', ctx)).toBe(false);
    expect(can(svc, 'task:restore', ctx)).toBe(false);
    expect(can(svc, 'call:delete', ctx)).toBe(false);
    expect(can(svc, 'call:restore', ctx)).toBe(false);
  });
});
