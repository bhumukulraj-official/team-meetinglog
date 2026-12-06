export interface CallRecord {
  id: string;
  businessId: string;
  authorId: string;
  authorName: string;
  contactLabel: string;
  participants: string | null;
  calledAt: string;
  timeZone: string;
  notes: string;
  outcome: string | null;
  state: 'call_recorded';
  version: number;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ValidatedCreateCallInput {
  contactLabel: string;
  participants: string | null;
  calledAt: Date;
  timeZone: string;
  notes: string;
  outcome: string | null;
}

export interface ValidatedUpdateCallInput extends ValidatedCreateCallInput {
  version: number;
}

export interface PaginatedCallList {
  calls: CallRecord[];
  limit: number;
  offset: number;
}
