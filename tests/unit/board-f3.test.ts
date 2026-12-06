import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { resolveBoardTransition, sortBoardTasks } from '../../src/domain/board/transitions';
import type { TaskRecord, TaskStatus } from '../../src/domain/tasks/types';

const ALL_STATUSES: TaskStatus[] = ['task_open', 'in_progress', 'approved_or_done'];

describe('F3 board transition state machine and deterministic ordering (ML-F3-P, ML-F3-F, ML-X-01)', () => {
  it('ML-X-01: accepts every legal transition and rejects every illegal transition across all 9 status pairs', () => {
    const cases: Array<{
      from: TaskStatus;
      to: TaskStatus;
      reason: string | null;
      expectedAction: 'moved' | 'approved' | 'reopened' | null;
    }> = [
      { from: 'task_open', to: 'in_progress', reason: null, expectedAction: 'moved' },
      { from: 'in_progress', to: 'approved_or_done', reason: null, expectedAction: 'approved' },
      {
        from: 'approved_or_done',
        to: 'in_progress',
        reason: 'Customer requested updated line item',
        expectedAction: 'reopened',
      },
      // Illegal transitions:
      { from: 'task_open', to: 'task_open', reason: null, expectedAction: null },
      { from: 'task_open', to: 'approved_or_done', reason: null, expectedAction: null },
      { from: 'in_progress', to: 'in_progress', reason: null, expectedAction: null },
      { from: 'in_progress', to: 'task_open', reason: null, expectedAction: null },
      { from: 'approved_or_done', to: 'approved_or_done', reason: 'same', expectedAction: null },
      { from: 'approved_or_done', to: 'task_open', reason: 'skip back', expectedAction: null },
    ];

    for (const c of cases) {
      if (c.expectedAction) {
        const res = resolveBoardTransition(c.from, c.to, c.reason);
        expect(res.eventAction).toBe(c.expectedAction);
      } else {
        expect(() => resolveBoardTransition(c.from, c.to, c.reason)).toThrow();
      }
    }
  });

  it('ML-X-01: requires non-empty reason when reopening an approved_or_done task', () => {
    expect(() => resolveBoardTransition('approved_or_done', 'in_progress', null)).toThrow(
      /reason is required/i,
    );
    expect(() => resolveBoardTransition('approved_or_done', 'in_progress', '   ')).toThrow(
      /reason is required/i,
    );
  });

  it('ML-F3-P: property-based test confirms deterministic ordering by dueAt ASC, createdAt ASC, id ASC regardless of input shuffle', () => {
    const arbTask = fc
      .record({
        id: fc.stringMatching(/^tsk_[a-z0-9]{4,10}$/),
        dueMs: fc.integer({ min: 1_700_000_000_000, max: 1_800_000_000_000 }),
        createdMs: fc.integer({ min: 1_700_000_000_000, max: 1_800_000_000_000 }),
        status: fc.constantFrom(...ALL_STATUSES),
      })
      .map((r): TaskRecord => ({
        id: r.id,
        businessId: 'biz_alpha',
        callId: 'call_alpha_01',
        contactLabel: 'Synthetic Co',
        createdById: 'usr_alpha_rep_01',
        createdByName: 'Rep',
        ownerId: 'usr_alpha_owner_01',
        ownerName: 'Owner',
        title: 'Task',
        notes: '',
        dueAt: new Date(r.dueMs).toISOString(),
        timeZone: 'Asia/Kolkata',
        status: r.status,
        approvedById: null,
        approvedAt: null,
        version: 1,
        isOverdue: false,
        deletedAt: null,
        createdAt: new Date(r.createdMs).toISOString(),
        updatedAt: new Date(r.createdMs).toISOString(),
      }));

    fc.assert(
      fc.property(fc.uniqueArray(arbTask, { selector: (t) => t.id, maxLength: 25 }), (tasks) => {
        const forward = sortBoardTasks(tasks);
        const reversed = sortBoardTasks([...tasks].reverse());
        expect(forward.map((t) => t.id)).toEqual(reversed.map((t) => t.id));

        for (let i = 1; i < forward.length; i++) {
          const prev = forward[i - 1]!;
          const curr = forward[i]!;
          const dueDiff = Date.parse(prev.dueAt) - Date.parse(curr.dueAt);
          expect(dueDiff).toBeLessThanOrEqual(0);
          if (dueDiff === 0) {
            const createdDiff = Date.parse(prev.createdAt) - Date.parse(curr.createdAt);
            expect(createdDiff).toBeLessThanOrEqual(0);
            if (createdDiff === 0) {
              expect(prev.id.localeCompare(curr.id)).toBeLessThan(0);
            }
          }
        }
      }),
      { numRuns: 50 },
    );
  });
});
