import type { Action, Actor, ResourceContext } from './types';

// ML-03 conservative role matrix: deny by default, explicit allow per role and ownership.
export function can(actor: Actor, action: Action, resource: ResourceContext): boolean {
  if (actor.role === 'anonymous' || !actor.active || !actor.userId || !actor.businessId) {
    return false;
  }

  if (actor.businessId !== resource.businessId) {
    return false;
  }

  switch (actor.role) {
    case 'team_lead':
      return true;

    case 'worker':
      return (
        action === 'projection:overdue' ||
        action === 'export:render' ||
        action === 'call:read' ||
        action === 'task:read'
      );

    case 'rep':
      switch (action) {
        case 'call:create':
        case 'board:read':
        case 'task:read':
        case 'task:move':
        case 'task:approve':
        case 'task:reopen':
        case 'export:create':
        case 'export:read':
        case 'projection:overdue':
          return true;
        case 'call:read':
          return resource.authorId === actor.userId || Boolean(resource.linkedToOwnerTask);
        case 'call:edit':
        case 'call:delete':
        case 'call:restore':
          return resource.authorId === actor.userId;
        case 'task:create':
          return resource.callAuthorId === actor.userId;
        case 'task:edit':
          return (
            resource.createdById === actor.userId ||
            resource.callAuthorId === actor.userId ||
            resource.ownerId === actor.userId
          );
        case 'task:delete':
        case 'task:restore':
          return resource.createdById === actor.userId || resource.callAuthorId === actor.userId;
        case 'history:read':
          return (
            resource.authorId === actor.userId ||
            resource.createdById === actor.userId ||
            resource.callAuthorId === actor.userId ||
            resource.ownerId === actor.userId
          );
        case 'task:reassign':
        case 'export:render':
        case 'team:manage_members':
        case 'team:manage_columns':
          return false;
      }

    case 'task_owner':
      switch (action) {
        case 'board:read':
          return true;
        case 'call:read':
          return Boolean(resource.linkedToOwnerTask);
        case 'task:read':
        case 'task:edit':
        case 'task:move':
        case 'history:read':
          return resource.ownerId === actor.userId;
        default:
          return false;
      }
  }
}
