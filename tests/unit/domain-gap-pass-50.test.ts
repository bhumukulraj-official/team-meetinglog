import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { can } from '@/domain/access/policy';
import type { Action, Actor, ResourceContext } from '@/domain/access/types';
import { resolveBoardTransition, sortBoardTasks } from '@/domain/board/transitions';
import {
  validateApproveTaskInput,
  validateBoardQuery,
  validateMoveTaskInput,
  validateReopenTaskInput,
} from '@/domain/board/validators';
import {
  isValidIanaTimeZone,
  validateCreateCallInput,
  validateListCallsQuery,
  validateUpdateCallInput,
} from '@/domain/calls/validators';
import { ALLOWED_EXPORT_COLUMNS, buildApprovedTasksCsv, escapeCsvCell } from '@/domain/exports/csv';
import { validateCreateExportInput } from '@/domain/exports/validators';
import {
  assertCanRestoreCallState,
  assertCanRestoreTaskState,
  assertCanSoftDeleteCallState,
  assertCanSoftDeleteTaskState,
  isAuditResourceVisibleToRole,
} from '@/domain/history/rules';
import { validateHistoryQuery, validateLifecycleMutationInput } from '@/domain/history/validators';
import type { TaskRecord, TaskStatus } from '@/domain/tasks/types';
import {
  computeTaskOverdue,
  validateCreateTaskInput,
  validateListTasksQuery,
  validateUpdateTaskInput,
} from '@/domain/tasks/validators';
import {
  defaultIdGenerator,
  newId,
  randomToken,
  setIdGeneratorForTests,
  sha256Hex,
} from '@/lib/id';
import { redactSensitiveValue } from '@/lib/logger';
import { assertVersion } from '@/lib/version';

const ALL_ACTIONS: readonly Action[] = [
  'call:create',
  'call:read',
  'call:edit',
  'call:delete',
  'call:restore',
  'task:create',
  'task:read',
  'task:edit',
  'task:reassign',
  'task:move',
  'task:approve',
  'task:reopen',
  'task:delete',
  'task:restore',
  'board:read',
  'export:create',
  'export:read',
  'export:render',
  'history:read',
  'projection:overdue',
  'team:manage_members',
  'team:manage_columns',
];

function makeTaskFixture(overrides: Partial<TaskRecord> & { id: string }): TaskRecord {
  return {
    id: overrides.id,
    businessId: 'biz_alpha',
    callId: 'call_alpha_01',
    contactLabel: 'Synthetic Co',
    title: 'Follow up',
    notes: '',
    ownerId: 'usr_alpha_owner_01',
    ownerName: 'Kiran Synthetic',
    createdById: 'usr_alpha_rep_01',
    createdByName: 'Rohan Synthetic',
    dueAt: overrides.dueAt ?? '2026-12-10T10:00:00.000Z',
    timeZone: 'Asia/Kolkata',
    status: overrides.status ?? 'task_open',
    isOverdue: false,
    approvedAt: null,
    approvedById: null,
    version: 1,
    deletedAt: null,
    createdAt: overrides.createdAt ?? '2026-12-06T10:00:00.000Z',
    updatedAt: '2026-12-06T10:00:00.000Z',
  };
}

describe('Stage 50 unit test gap pass across pure domain modules', () => {
  it('ML-X-02 / ML-X-05: evaluates every role and action pair in can() including inactive, cross-team, and scoped ownership branches', () => {
    const ownedCtx: ResourceContext = {
      businessId: 'biz_alpha',
      authorId: 'usr_1',
      callAuthorId: 'usr_1',
      createdById: 'usr_1',
      ownerId: 'usr_1',
      linkedToOwnerTask: true,
    };
    const unownedCtx: ResourceContext = {
      businessId: 'biz_alpha',
      authorId: 'usr_other',
      callAuthorId: 'usr_other',
      createdById: 'usr_other',
      ownerId: 'usr_other',
      linkedToOwnerTask: false,
    };

    // Anonymous and inactive actors are denied every action
    const anon: Actor = { userId: null, businessId: null, role: 'anonymous', active: false };
    const inactiveLead: Actor = {
      userId: 'usr_1',
      businessId: 'biz_alpha',
      role: 'team_lead',
      active: false,
    };
    const crossTeamLead: Actor = {
      userId: 'usr_1',
      businessId: 'biz_beta',
      role: 'team_lead',
      active: true,
    };

    for (const action of ALL_ACTIONS) {
      expect(can(anon, action, ownedCtx)).toBe(false);
      expect(can(inactiveLead, action, ownedCtx)).toBe(false);
      expect(can(crossTeamLead, action, ownedCtx)).toBe(false);
    }

    // Active team_lead on same team is allowed every action
    const lead: Actor = {
      userId: 'usr_1',
      businessId: 'biz_alpha',
      role: 'team_lead',
      active: true,
    };
    for (const action of ALL_ACTIONS) {
      expect(can(lead, action, unownedCtx)).toBe(true);
    }

    // Worker has strictly 4 allowed read/render/projection actions
    const worker: Actor = {
      userId: 'svc_1',
      businessId: 'biz_alpha',
      role: 'worker',
      active: true,
    };
    for (const action of ALL_ACTIONS) {
      const expected =
        action === 'projection:overdue' ||
        action === 'export:render' ||
        action === 'call:read' ||
        action === 'task:read';
      expect(can(worker, action, unownedCtx)).toBe(expected);
    }

    // Rep matrix on owned vs unowned resources, plus history:read via ownerId branch
    const rep: Actor = { userId: 'usr_1', businessId: 'biz_alpha', role: 'rep', active: true };
    expect(can(rep, 'task:reassign', ownedCtx)).toBe(false);
    expect(can(rep, 'export:render', ownedCtx)).toBe(false);
    expect(can(rep, 'team:manage_members', ownedCtx)).toBe(false);
    expect(can(rep, 'team:manage_columns', ownedCtx)).toBe(false);
    expect(can(rep, 'call:edit', ownedCtx)).toBe(true);
    expect(can(rep, 'call:edit', unownedCtx)).toBe(false);
    expect(can(rep, 'task:delete', ownedCtx)).toBe(true);
    expect(can(rep, 'task:delete', unownedCtx)).toBe(false);
    expect(
      can(rep, 'history:read', {
        businessId: 'biz_alpha',
        authorId: 'usr_other',
        createdById: 'usr_other',
        callAuthorId: 'usr_other',
        ownerId: 'usr_1',
      }),
    ).toBe(true);
    expect(can(rep, 'history:read', unownedCtx)).toBe(false);

    // Task owner matrix
    const owner: Actor = {
      userId: 'usr_1',
      businessId: 'biz_alpha',
      role: 'task_owner',
      active: true,
    };
    expect(can(owner, 'board:read', unownedCtx)).toBe(true);
    expect(can(owner, 'call:read', ownedCtx)).toBe(true);
    expect(can(owner, 'call:read', unownedCtx)).toBe(false);
    expect(can(owner, 'task:move', ownedCtx)).toBe(true);
    expect(can(owner, 'task:move', unownedCtx)).toBe(false);
    expect(can(owner, 'task:approve', ownedCtx)).toBe(false);
    expect(can(owner, 'export:create', ownedCtx)).toBe(false);
    expect(can(owner, 'export:read', ownedCtx)).toBe(false);
  });

  it('ML-F3-F / ML-X-01: validates exhaustive 3x3 board transition table, configured column constraints, and deterministic 3-key tie sorting', () => {
    const statuses: readonly TaskStatus[] = ['task_open', 'in_progress', 'approved_or_done'];

    for (const from of statuses) {
      for (const to of statuses) {
        if (from === 'task_open' && to === 'in_progress') {
          expect(resolveBoardTransition(from, to, null).eventAction).toBe('moved');
        } else if (from === 'in_progress' && to === 'approved_or_done') {
          expect(resolveBoardTransition(from, to, 'Looks good').eventAction).toBe('approved');
        } else if (from === 'approved_or_done' && to === 'in_progress') {
          expect(resolveBoardTransition(from, to, 'Customer requested revision').eventAction).toBe(
            'reopened',
          );
          expect(() => resolveBoardTransition(from, to, '   ')).toThrow(/reason is required/i);
        } else {
          expect(() => resolveBoardTransition(from, to, 'reason')).toThrow(/Illegal board/i);
        }
      }
    }

    // Configured column set restriction
    expect(() =>
      resolveBoardTransition('task_open', 'in_progress', null, ['approved_or_done']),
    ).toThrow(/Illegal board transition/i);

    // Three-level tie-breaker: dueAt ASC, createdAt ASC, id ASC
    const tC = makeTaskFixture({
      id: 'tsk_c',
      dueAt: '2026-12-10T10:00:00.000Z',
      createdAt: '2026-12-06T10:00:00.000Z',
    });
    const tA = makeTaskFixture({
      id: 'tsk_a',
      dueAt: '2026-12-10T10:00:00.000Z',
      createdAt: '2026-12-06T10:00:00.000Z',
    });
    const tEarlierCreated = makeTaskFixture({
      id: 'tsk_z',
      dueAt: '2026-12-10T10:00:00.000Z',
      createdAt: '2026-12-06T09:00:00.000Z',
    });
    const tEarlierDue = makeTaskFixture({
      id: 'tsk_m',
      dueAt: '2026-12-09T10:00:00.000Z',
      createdAt: '2026-12-06T12:00:00.000Z',
    });

    const sorted = sortBoardTasks([tC, tA, tEarlierCreated, tEarlierDue]);
    expect(sorted.map((t) => t.id)).toEqual(['tsk_m', 'tsk_z', 'tsk_a', 'tsk_c']);

    // Property-based check: sortBoardTasks produces identical output regardless of input permutation
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            id: fc.stringMatching(/^tsk_[a-z0-9]{4}$/),
            dueOffsetMin: fc.integer({ min: 0, max: 5 }),
            createdOffsetMin: fc.integer({ min: 0, max: 5 }),
          }),
          { minLength: 1, maxLength: 15 },
        ),
        (specs) => {
          const items = specs.map((s, idx) =>
            makeTaskFixture({
              id: `${s.id}_${idx}`,
              dueAt: new Date(1_796_550_000_000 + s.dueOffsetMin * 60_000).toISOString(),
              createdAt: new Date(1_796_500_000_000 + s.createdOffsetMin * 60_000).toISOString(),
            }),
          );
          const forward = sortBoardTasks(items).map((x) => x.id);
          const reversed = sortBoardTasks([...items].reverse()).map((x) => x.id);
          expect(forward).toEqual(reversed);
        },
      ),
      { numRuns: 50 },
    );
  });

  it('ML-X-04: neutralises all spreadsheet formula prefixes (=, +, -, @, tab, CR) and quotes RFC 4180 delimiters across edge and property inputs', () => {
    const prefixes = ['=', '+', '-', '@', '\t', '\r'];
    for (const prefix of prefixes) {
      const plain = escapeCsvCell(`${prefix}cmd|' /C calc'!A0`);
      expect(plain.startsWith(`'${prefix}`) || plain.startsWith(`"'${prefix}`)).toBe(true);
    }

    expect(escapeCsvCell(null)).toBe('');
    expect(escapeCsvCell(undefined)).toBe('');
    expect(escapeCsvCell('')).toBe('');
    expect(escapeCsvCell('=raw', false)).toBe('=raw');
    expect(escapeCsvCell('=1+1,"quoted"\nnext')).toBe(`"'=1+1,""quoted""\nnext"`);

    const longValue = '=' + 'A'.repeat(9000);
    expect(escapeCsvCell(longValue)).toBe(`'${longValue}`);

    const csv = buildApprovedTasksCsv(
      [
        {
          taskId: 'tsk_1',
          callId: 'call_1',
          contactLabel: '-Dash Corp\r\nLine2',
          taskTitle: '@mention, "urgent"',
          taskNotes: '\tTabStart',
          ownerName: '+91-90000-00000',
          ownerEmail: 'owner@example.test',
          dueAt: '2026-12-10T10:00:00.000Z',
          timeZone: 'Asia/Kolkata',
          status: 'approved_or_done',
          approvedAt: '2026-12-06T12:00:00.000Z',
        },
      ],
      ALLOWED_EXPORT_COLUMNS,
    );
    expect(csv).toContain(`"'@mention, ""urgent"""`);
    expect(csv).toContain(`'+91-90000-00000`);
    expect(csv).toContain(`"'-Dash Corp\r\nLine2"`);

    fc.assert(
      fc.property(fc.string({ maxLength: 200 }), (arbitraryText) => {
        const escaped = escapeCsvCell(arbitraryText, true);
        if (escaped.length > 0) {
          const unquotedFirst = escaped.startsWith('"') ? escaped.slice(1) : escaped;
          expect(['=', '+', '-', '@', '\t', '\r']).not.toContain(unquotedFirst[0]);
        }
      }),
      { numRuns: 100 },
    );
  });

  it('ML-F1-F / ML-F2-F / ML-F3-F / ML-F4-F: rejects invalid validator inputs and computes overdue boundaries at Asia/Kolkata and UTC midnight', () => {
    // Calls validator branches
    expect(isValidIanaTimeZone('')).toBe(false);
    expect(isValidIanaTimeZone('Asia/Kolkata\u0000')).toBe(false);
    expect(isValidIanaTimeZone('Invalid/Zone')).toBe(false);
    expect(isValidIanaTimeZone('Asia/Kolkata')).toBe(true);

    expect(() =>
      validateCreateCallInput(
        {
          contactLabel: 'Synthetic Co',
          calledAt: '2026-12-06T10:00:00Z',
          notes: 'Notes',
          audioFile: 'forbidden.mp3',
        },
        'Asia/Kolkata',
      ),
    ).toThrow(/validation failed/i);

    expect(() =>
      validateUpdateCallInput(
        {
          contactLabel: 'Synthetic Co',
          participants: null,
          calledAt: '2026-12-06T10:00:00Z',
          timeZone: 'Not/AZone',
          notes: 'Notes',
          outcome: null,
          version: 1,
        },
        'Asia/Kolkata',
      ),
    ).toThrow(/IANA time zone/i);

    expect(() => validateUpdateCallInput({ contactLabel: '', version: 0 }, 'Asia/Kolkata')).toThrow(
      /update validation failed/i,
    );

    expect(() => validateListCallsQuery(new URLSearchParams('limit=999'))).toThrow(/pagination/i);

    // Tasks validator & overdue midnight boundaries (Asia/Kolkata 2026-12-07T00:00:00+05:30 === 2026-12-06T18:30:00.000Z)
    const kolkataMidnightDue = '2026-12-07T00:00:00+05:30';
    expect(
      computeTaskOverdue('task_open', kolkataMidnightDue, new Date('2026-12-06T18:30:00.000Z')),
    ).toBe(false);
    expect(
      computeTaskOverdue('task_open', kolkataMidnightDue, new Date('2026-12-06T18:30:00.001Z')),
    ).toBe(true);
    expect(
      computeTaskOverdue(
        'approved_or_done',
        kolkataMidnightDue,
        new Date('2026-12-07T18:30:00.000Z'),
      ),
    ).toBe(false);

    expect(() =>
      validateCreateTaskInput(
        {
          ownerId: 'usr_alpha_owner_01',
          title: 'Follow up',
          dueAt: '2026-12-10T10:00:00Z',
          timeZone: 'Bad/Zone',
        },
        'Asia/Kolkata',
      ),
    ).toThrow(/IANA time zone/i);

    expect(() =>
      validateUpdateTaskInput(
        {
          ownerId: 'usr_alpha_owner_01',
          title: 'Follow up',
          dueAt: '2026-12-10T10:00:00Z',
          timeZone: 'Bad/Zone',
          version: 1,
        },
        'Asia/Kolkata',
      ),
    ).toThrow(/IANA time zone/i);

    expect(() => validateUpdateTaskInput({ title: '' }, 'Asia/Kolkata')).toThrow(
      /update validation failed/i,
    );
    expect(() => validateListTasksQuery(new URLSearchParams('status=unknown'))).toThrow(/filter/i);

    // Board & Export validator branches
    expect(() => validateMoveTaskInput({ toStatus: 'invalid', version: 1 })).toThrow(/Move/i);
    expect(() => validateApproveTaskInput({ version: 0 })).toThrow(/Approve/i);
    expect(() => validateReopenTaskInput({ reason: '   ', version: 1 })).toThrow(/reason/i);
    expect(() => validateBoardQuery(new URLSearchParams('overdue=maybe'))).toThrow(/filter/i);

    const defaultedExport = validateCreateExportInput({
      idempotencyKey: 'idem_1',
      selectedColumns: ['taskId', 'taskId'],
      dueFrom: '   ',
    });
    expect(defaultedExport.selectedColumns).toEqual(['taskId']);
    expect(defaultedExport.dueFrom).toBeNull();

    const allColsExport = validateCreateExportInput({ idempotencyKey: 'idem_all' });
    expect(allColsExport.selectedColumns).toEqual(ALLOWED_EXPORT_COLUMNS);

    expect(() =>
      validateCreateExportInput({
        idempotencyKey: 'idem_bad_range',
        dueFrom: '2026-12-10T00:00:00Z',
        dueTo: '2026-12-05T00:00:00Z',
      }),
    ).toThrow(/dueFrom/i);

    expect(() =>
      validateCreateExportInput({
        idempotencyKey: 'idem_extra',
        selectedColumns: ['notes' as never],
      }),
    ).toThrow(/validation failed/i);
  });

  it('ML-X-01 / ML-X-06: covers soft-delete/restore state guards, history query validators, version guard off-by-ones, ID injection, and circular/date log redaction', () => {
    expect(() => assertCanSoftDeleteCallState(true, 0)).toThrow(/already deleted/i);
    expect(() => assertCanSoftDeleteCallState(false, 2)).toThrow(/active follow-up tasks/i);
    expect(() => assertCanSoftDeleteCallState(false, 0)).not.toThrow();

    expect(() => assertCanRestoreCallState(false)).toThrow(/not deleted/i);
    expect(() => assertCanRestoreCallState(true)).not.toThrow();

    expect(() => assertCanSoftDeleteTaskState(true)).toThrow(/already deleted/i);
    expect(() => assertCanSoftDeleteTaskState(false)).not.toThrow();

    expect(() => assertCanRestoreTaskState(false, false)).toThrow(/not deleted/i);
    expect(() => assertCanRestoreTaskState(true, true)).toThrow(/parent call record is deleted/i);
    expect(() => assertCanRestoreTaskState(true, false)).not.toThrow();

    const permitted = {
      callIds: new Set(['call_1']),
      taskIds: new Set(['tsk_1']),
      exportIds: new Set(['exp_1']),
    };
    expect(isAuditResourceVisibleToRole('team_lead', 'anything:1', permitted)).toBe(true);
    expect(isAuditResourceVisibleToRole('rep', 'call:call_1', permitted)).toBe(true);
    expect(isAuditResourceVisibleToRole('rep', 'task:tsk_1', permitted)).toBe(true);
    expect(isAuditResourceVisibleToRole('rep', 'export:exp_1', permitted)).toBe(true);
    expect(isAuditResourceVisibleToRole('rep', 'session:1', permitted)).toBe(false);
    expect(isAuditResourceVisibleToRole('task_owner', 'task:tsk_1', permitted)).toBe(true);
    expect(isAuditResourceVisibleToRole('task_owner', 'call:call_1', permitted)).toBe(false);
    expect(isAuditResourceVisibleToRole('worker', 'task:tsk_1', permitted)).toBe(false);

    expect(validateLifecycleMutationInput({ version: 2, reason: '   ' })).toEqual({
      version: 2,
      reason: null,
    });
    expect(() => validateLifecycleMutationInput({ version: 0 })).toThrow(/Lifecycle/i);
    expect(validateHistoryQuery(new URLSearchParams('callId=call_1&taskId=tsk_1'))).toEqual({
      callId: 'call_1',
      taskId: 'tsk_1',
    });
    expect(() => validateHistoryQuery(new URLSearchParams(`callId=${'x'.repeat(120)}`))).toThrow(
      /history/i,
    );

    // Version guard equality & off-by-one checks
    expect(() => assertVersion(3, 3)).not.toThrow();
    expect(() => assertVersion(3, 2)).toThrow(/updated by another request/i);
    expect(() => assertVersion(3, 4)).toThrow(/updated by another request/i);
    expect(() => assertVersion(1, 0)).toThrow(/updated by another request/i);
    expect(() => assertVersion(1, 1.5)).toThrow(/updated by another request/i);

    // Deterministic ID injection & restore
    let seq = 0;
    setIdGeneratorForTests((prefix = 'id') => `${prefix}_det_${++seq}`);
    expect(newId('tsk')).toBe('tsk_det_1');
    setIdGeneratorForTests(null);
    expect(defaultIdGenerator('aud')).toMatch(/^aud_/);
    expect(sha256Hex('abc')).toHaveLength(64);
    expect(randomToken(16).length).toBeGreaterThan(10);

    // Logger redaction for Date, arrays, circular refs, and sensitive keys
    const cyclic: Record<string, unknown> = {
      at: new Date('2026-12-06T10:00:00.000Z'),
      items: [{ notes: 'secret-note', ok: 1 }],
      contactLabel: 'Secret Co',
    };
    cyclic.self = cyclic;
    const redacted = redactSensitiveValue(cyclic) as Record<string, unknown>;
    expect(redacted.at).toBe('2026-12-06T10:00:00.000Z');
    expect(redacted.contactLabel).toBe('[REDACTED]');
    expect(redacted.self).toBe('[CIRCULAR]');
    expect((redacted.items as Array<Record<string, unknown>>)[0]?.notes).toBe('[REDACTED]');
  });
});
