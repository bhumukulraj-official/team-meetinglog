import { describe, expect, it } from 'vitest';
import { can } from '../../src/domain/access/policy';
import {
  assertCanSoftDeleteCallState,
  assertCanRestoreTaskState,
  isAuditResourceVisibleToRole,
} from '../../src/domain/history/rules';

describe('Stage 24 soft-delete, restore, and history visibility rules (ML-X-01, ML-X-06)', () => {
  it('ML-X-01: blocks call deletion when active tasks exist and blocks task restore when parent call is deleted', () => {
    expect(() => assertCanSoftDeleteCallState(false, 2)).toThrow(/active follow-up tasks/i);
    expect(() => assertCanSoftDeleteCallState(true, 0)).toThrow(/already deleted/i);
    expect(() => assertCanSoftDeleteCallState(false, 0)).not.toThrow();

    expect(() => assertCanRestoreTaskState(true, true)).toThrow(/parent call/i);
    expect(() => assertCanRestoreTaskState(false, false)).toThrow(/not deleted/i);
    expect(() => assertCanRestoreTaskState(true, false)).not.toThrow();
  });

  it('ML-X-01 & ML-X-05: enforces delete and restore permission matrix across team_lead, rep, task_owner, worker, and anonymous', () => {
    const ownCallCtx = {
      businessId: 'biz_alpha',
      authorId: 'usr_rep_1',
      createdById: 'usr_rep_1',
      callAuthorId: 'usr_rep_1',
      ownerId: 'usr_owner_1',
    };

    expect(
      can(
        { userId: 'usr_lead_1', businessId: 'biz_alpha', role: 'team_lead', active: true },
        'task:delete',
        ownCallCtx,
      ),
    ).toBe(true);
    expect(
      can(
        { userId: 'usr_rep_1', businessId: 'biz_alpha', role: 'rep', active: true },
        'task:delete',
        ownCallCtx,
      ),
    ).toBe(true);
    expect(
      can(
        { userId: 'usr_rep_2', businessId: 'biz_alpha', role: 'rep', active: true },
        'task:delete',
        ownCallCtx,
      ),
    ).toBe(false);
    expect(
      can(
        { userId: 'usr_owner_1', businessId: 'biz_alpha', role: 'task_owner', active: true },
        'task:delete',
        ownCallCtx,
      ),
    ).toBe(false);
    expect(
      can(
        { userId: 'svc_worker', businessId: 'biz_alpha', role: 'worker', active: true },
        'task:delete',
        ownCallCtx,
      ),
    ).toBe(false);
    expect(
      can(
        { userId: null, businessId: null, role: 'anonymous', active: false },
        'call:delete',
        ownCallCtx,
      ),
    ).toBe(false);
  });

  it('ML-X-06: filters audit resource visibility strictly by role and permitted IDs', () => {
    const permitted = {
      callIds: new Set(['call_01']),
      taskIds: new Set(['tsk_01']),
      exportIds: new Set(['exp_01']),
    };

    expect(isAuditResourceVisibleToRole('team_lead', 'call:call_99', permitted)).toBe(true);
    expect(isAuditResourceVisibleToRole('rep', 'call:call_01', permitted)).toBe(true);
    expect(isAuditResourceVisibleToRole('rep', 'call:call_99', permitted)).toBe(false);
    expect(isAuditResourceVisibleToRole('task_owner', 'task:tsk_01', permitted)).toBe(true);
    expect(isAuditResourceVisibleToRole('task_owner', 'task:tsk_99', permitted)).toBe(false);
    expect(isAuditResourceVisibleToRole('task_owner', 'export:exp_01', permitted)).toBe(false);
  });
});
