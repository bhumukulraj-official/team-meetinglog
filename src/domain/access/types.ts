export type Role = 'team_lead' | 'rep' | 'task_owner' | 'worker' | 'anonymous';

export type Action =
  | 'call:read'
  | 'call:create'
  | 'call:edit'
  | 'call:delete'
  | 'call:restore'
  | 'task:read'
  | 'task:create'
  | 'task:edit'
  | 'task:reassign'
  | 'task:move'
  | 'task:approve'
  | 'task:reopen'
  | 'task:delete'
  | 'task:restore'
  | 'board:read'
  | 'export:create'
  | 'export:read'
  | 'export:render'
  | 'history:read'
  | 'projection:overdue'
  | 'team:manage_members'
  | 'team:manage_columns';

export interface Actor {
  userId: string | null;
  businessId: string | null;
  role: Role;
  active: boolean;
  email?: string;
  displayName?: string;
}

export interface AuthenticatedActor {
  userId: string;
  businessId: string;
  role: Exclude<Role, 'anonymous'>;
  active: true;
  email?: string;
  displayName?: string;
  sessionId?: string;
  csrfToken?: string;
}

export interface ResourceContext {
  businessId: string;
  authorId?: string;
  ownerId?: string;
  createdById?: string;
  callAuthorId?: string;
  linkedToOwnerTask?: boolean;
}
