import { describe, expect, it } from 'vitest';
import { can } from '@/domain/access/policy';
import type { Action, Actor, ResourceContext } from '@/domain/access/types';

const lead: Actor = {
  userId: 'usr_lead',
  businessId: 'biz_alpha',
  role: 'team_lead',
  active: true,
};

const rep1: Actor = {
  userId: 'usr_rep_1',
  businessId: 'biz_alpha',
  role: 'rep',
  active: true,
};

const owner1: Actor = {
  userId: 'usr_owner_1',
  businessId: 'biz_alpha',
  role: 'task_owner',
  active: true,
};

const worker: Actor = {
  userId: 'svc_worker',
  businessId: 'biz_alpha',
  role: 'worker',
  active: true,
};

const anon: Actor = {
  userId: null,
  businessId: null,
  role: 'anonymous',
  active: false,
};

const ownCall: ResourceContext = {
  businessId: 'biz_alpha',
  authorId: 'usr_rep_1',
};

const otherRepCall: ResourceContext = {
  businessId: 'biz_alpha',
  authorId: 'usr_rep_2',
};

const linkedCallForOwner1: ResourceContext = {
  businessId: 'biz_alpha',
  authorId: 'usr_rep_1',
  linkedToOwnerTask: true,
};

const assignedTaskForOwner1: ResourceContext = {
  businessId: 'biz_alpha',
  ownerId: 'usr_owner_1',
  createdById: 'usr_rep_1',
  callAuthorId: 'usr_rep_1',
};

const unassignedTaskForOwner1: ResourceContext = {
  businessId: 'biz_alpha',
  ownerId: 'usr_owner_2',
  createdById: 'usr_rep_2',
  callAuthorId: 'usr_rep_2',
};

const otherTeamResource: ResourceContext = {
  businessId: 'biz_beta',
  authorId: 'usr_rep_1',
  ownerId: 'usr_owner_1',
  createdById: 'usr_rep_1',
  callAuthorId: 'usr_rep_1',
  linkedToOwnerTask: true,
};

describe('ML-X-02 and ML-X-05 permission policy matrix can()', () => {
  const allActions: Action[] = [
    'call:read',
    'call:create',
    'call:edit',
    'call:delete',
    'call:restore',
    'task:read',
    'task:create',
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

  it('ML-X-05 denies anonymous and deactivated actors across every action', () => {
    const deactivatedLead: Actor = { ...lead, active: false };
    for (const action of allActions) {
      expect(can(anon, action, ownCall)).toBe(false);
      expect(can(deactivatedLead, action, ownCall)).toBe(false);
    }
  });

  it('ML-X-05 denies cross-team access across every role and action', () => {
    for (const actor of [lead, rep1, owner1, worker]) {
      for (const action of allActions) {
        expect(can(actor, action, otherTeamResource)).toBe(false);
      }
    }
  });

  it('ML-X-05 restricts worker/service actor and forbids approve, reassign, and delete', () => {
    expect(can(worker, 'projection:overdue', assignedTaskForOwner1)).toBe(true);
    expect(can(worker, 'export:render', assignedTaskForOwner1)).toBe(true);
    expect(can(worker, 'call:read', ownCall)).toBe(true);
    expect(can(worker, 'task:read', assignedTaskForOwner1)).toBe(true);

    for (const forbidden of [
      'task:approve',
      'task:reassign',
      'task:delete',
      'task:restore',
      'call:delete',
      'call:restore',
      'call:create',
      'call:edit',
      'task:create',
      'task:edit',
      'task:move',
      'task:reopen',
      'export:create',
      'team:manage_members',
      'team:manage_columns',
    ] as const) {
      expect(can(worker, forbidden, assignedTaskForOwner1)).toBe(false);
    }
  });

  it('ML-X-02 enforces rep permissions on own vs other calls, tasks, board, reassignment, and export', () => {
    expect(can(rep1, 'call:create', { businessId: 'biz_alpha' })).toBe(true);
    expect(can(rep1, 'call:read', ownCall)).toBe(true);
    expect(can(rep1, 'call:edit', ownCall)).toBe(true);
    expect(can(rep1, 'call:delete', ownCall)).toBe(true);
    expect(can(rep1, 'call:restore', ownCall)).toBe(true);

    expect(can(rep1, 'call:read', otherRepCall)).toBe(false);
    expect(can(rep1, 'call:edit', otherRepCall)).toBe(false);
    expect(can(rep1, 'call:delete', otherRepCall)).toBe(false);

    expect(can(rep1, 'task:create', { businessId: 'biz_alpha', callAuthorId: 'usr_rep_1' })).toBe(
      true,
    );
    expect(can(rep1, 'task:create', { businessId: 'biz_alpha', callAuthorId: 'usr_rep_2' })).toBe(
      false,
    );
    expect(can(rep1, 'task:reassign', assignedTaskForOwner1)).toBe(false);
    expect(can(rep1, 'board:read', { businessId: 'biz_alpha' })).toBe(true);
    expect(can(rep1, 'task:move', assignedTaskForOwner1)).toBe(true);
    expect(can(rep1, 'task:approve', assignedTaskForOwner1)).toBe(true);
    expect(can(rep1, 'task:reopen', assignedTaskForOwner1)).toBe(true);
    expect(can(rep1, 'export:create', { businessId: 'biz_alpha' })).toBe(true);
    expect(can(rep1, 'export:read', { businessId: 'biz_alpha' })).toBe(true);
    expect(can(rep1, 'team:manage_members', { businessId: 'biz_alpha' })).toBe(false);
    expect(can(rep1, 'team:manage_columns', { businessId: 'biz_alpha' })).toBe(false);
  });

  it('ML-X-02 enforces task_owner restrictions on unrelated calls, unassigned tasks, reassignment, approval, and export', () => {
    expect(can(owner1, 'board:read', { businessId: 'biz_alpha' })).toBe(true);
    expect(can(owner1, 'task:read', assignedTaskForOwner1)).toBe(true);
    expect(can(owner1, 'task:edit', assignedTaskForOwner1)).toBe(true);
    expect(can(owner1, 'task:move', assignedTaskForOwner1)).toBe(true);
    expect(can(owner1, 'history:read', assignedTaskForOwner1)).toBe(true);
    expect(can(owner1, 'call:read', linkedCallForOwner1)).toBe(true);

    expect(can(owner1, 'call:read', ownCall)).toBe(false);
    expect(can(owner1, 'call:create', { businessId: 'biz_alpha' })).toBe(false);
    expect(can(owner1, 'task:read', unassignedTaskForOwner1)).toBe(false);
    expect(can(owner1, 'task:edit', unassignedTaskForOwner1)).toBe(false);
    expect(can(owner1, 'task:move', unassignedTaskForOwner1)).toBe(false);
    expect(can(owner1, 'task:reassign', assignedTaskForOwner1)).toBe(false);
    expect(can(owner1, 'task:approve', assignedTaskForOwner1)).toBe(false);
    expect(can(owner1, 'task:reopen', assignedTaskForOwner1)).toBe(false);
    expect(can(owner1, 'task:delete', assignedTaskForOwner1)).toBe(false);
    expect(can(owner1, 'export:create', { businessId: 'biz_alpha' })).toBe(false);
    expect(can(owner1, 'export:read', { businessId: 'biz_alpha' })).toBe(false);
  });

  it('ML-X-02 grants team_lead full team-scoped capabilities', () => {
    for (const action of allActions) {
      expect(can(lead, action, assignedTaskForOwner1)).toBe(true);
    }
  });
});
