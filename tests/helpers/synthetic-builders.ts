export function buildSyntheticCallPayload(
  overrides: Partial<{
    contactLabel: string;
    participants: string | null;
    calledAt: string;
    timeZone: string;
    notes: string;
    outcome: string | null;
  }> = {},
) {
  return {
    contactLabel: overrides.contactLabel ?? 'Synthetic Precision Parts Pvt Ltd',
    participants: overrides.participants ?? 'Meera Synthetic (Procurement)',
    calledAt: overrides.calledAt ?? '2026-12-06T09:30:00Z',
    timeZone: overrides.timeZone ?? 'Asia/Kolkata',
    notes: overrides.notes ?? 'Typed post-call notes for synthetic pilot acceptance.',
    outcome: overrides.outcome ?? 'Send itemized quotation by Friday',
  };
}

export function buildSyntheticTaskPayload(
  overrides: Partial<{
    ownerId: string;
    title: string;
    notes: string;
    dueAt: string;
    timeZone: string;
  }> = {},
) {
  return {
    ownerId: overrides.ownerId ?? 'usr_alpha_owner_01',
    title: overrides.title ?? 'Prepare synthetic quotation for Precision Parts',
    notes: overrides.notes ?? 'Include GST breakdown and delivery timeline.',
    dueAt: overrides.dueAt ?? '2026-12-09T11:00:00Z',
    timeZone: overrides.timeZone ?? 'Asia/Kolkata',
  };
}
