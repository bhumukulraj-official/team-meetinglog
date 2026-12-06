import type { AuthenticatedActor } from './types';

// GAP-05 & PILOT_SPEC §2: restricted in-process service actor for projections and export rendering;
// cannot approve, reassign, or delete/restore.
export function createServiceActor(businessId: string): AuthenticatedActor {
  return {
    userId: 'svc_projection_renderer',
    businessId,
    email: 'service.internal@meetinglog.invalid',
    displayName: 'MeetingLog Restricted Service Actor',
    role: 'worker',
    active: true,
  };
}
