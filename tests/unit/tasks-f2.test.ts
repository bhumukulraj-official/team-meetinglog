import { describe, expect, it } from 'vitest';
import {
  computeTaskOverdue,
  validateCreateTaskInput,
  validateUpdateTaskInput,
} from '../../src/domain/tasks/validators';

describe('F2 task validators and overdue projection', () => {
  it('ML-F2-P: validates linked task payload and computes Asia/Kolkata overdue boundary accurately', () => {
    const valid = validateCreateTaskInput(
      {
        ownerId: 'usr_alpha_owner_01',
        title: 'Send revised GST invoice',
        notes: 'Include updated HSN code and payment terms.',
        dueAt: '2026-12-06T23:59:00+05:30',
        timeZone: 'Asia/Kolkata',
      },
      'Asia/Kolkata',
    );
    expect(valid.title).toBe('Send revised GST invoice');
    expect(valid.dueAt.toISOString()).toBe('2026-12-06T18:29:00.000Z');
    expect(valid.timeZone).toBe('Asia/Kolkata');

    // 1 second before 23:59 IST -> not overdue
    expect(computeTaskOverdue('task_open', valid.dueAt, new Date('2026-12-06T18:28:59.000Z'))).toBe(
      false,
    );

    // 1 second after 23:59 IST -> overdue for task_open and in_progress
    expect(computeTaskOverdue('task_open', valid.dueAt, new Date('2026-12-06T18:29:01.000Z'))).toBe(
      true,
    );
    expect(
      computeTaskOverdue('in_progress', valid.dueAt, new Date('2026-12-06T18:29:01.000Z')),
    ).toBe(true);

    // Approved/done tasks are never marked overdue even past dueAt
    expect(
      computeTaskOverdue('approved_or_done', valid.dueAt, new Date('2026-12-06T18:29:01.000Z')),
    ).toBe(false);
  });

  it('ML-F2-F: rejects notification fields, missing owner, invalid dueAt/timeZone, and overlong text', () => {
    expect(() =>
      validateCreateTaskInput(
        {
          ownerId: 'usr_alpha_owner_01',
          title: 'Follow up',
          dueAt: '2026-12-07T10:00:00Z',
          notifyEmail: true,
        },
        'Asia/Kolkata',
      ),
    ).toThrow(/validation failed/i);

    expect(() =>
      validateCreateTaskInput(
        {
          ownerId: '',
          title: 'Follow up',
          dueAt: '2026-12-07T10:00:00Z',
        },
        'Asia/Kolkata',
      ),
    ).toThrow(/validation failed/i);

    expect(() =>
      validateCreateTaskInput(
        {
          ownerId: 'usr_alpha_owner_01',
          title: 'x'.repeat(301),
          dueAt: '2026-12-07T10:00:00Z',
        },
        'Asia/Kolkata',
      ),
    ).toThrow(/validation failed/i);

    expect(() =>
      validateUpdateTaskInput(
        {
          ownerId: 'usr_alpha_owner_01',
          title: 'Valid title',
          notes: '',
          dueAt: '2026-12-07T10:00:00Z',
          timeZone: 'Invalid/Zone',
          version: 1,
        },
        'Asia/Kolkata',
      ),
    ).toThrow(/time zone/i);
  });
});
