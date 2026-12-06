CREATE TABLE IF NOT EXISTS businesses (
  id TEXT PRIMARY KEY CHECK (char_length(id) BETWEEN 3 AND 100),
  slug TEXT NOT NULL UNIQUE CHECK (char_length(slug) BETWEEN 2 AND 100),
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY CHECK (char_length(id) BETWEEN 3 AND 100),
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  email TEXT NOT NULL UNIQUE CHECK (char_length(email) BETWEEN 3 AND 320),
  display_name TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 200),
  password_hash TEXT NOT NULL CHECK (char_length(password_hash) >= 20),
  role TEXT NOT NULL CHECK (role IN ('team_lead', 'rep', 'task_owner', 'worker')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, id)
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY CHECK (char_length(id) BETWEEN 3 AND 100),
  business_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE CHECK (char_length(token_hash) = 64),
  csrf_token TEXT NOT NULL CHECK (char_length(csrf_token) >= 32),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (business_id, user_id) REFERENCES users(business_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS board_columns (
  id TEXT PRIMARY KEY CHECK (char_length(id) BETWEEN 3 AND 100),
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  position INTEGER NOT NULL CHECK (position >= 1),
  status TEXT NOT NULL CHECK (status IN ('task_open', 'in_progress', 'approved_or_done')),
  allowed_transitions TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, status),
  UNIQUE (business_id, position)
);

CREATE TABLE IF NOT EXISTS call_records (
  id TEXT PRIMARY KEY CHECK (char_length(id) BETWEEN 3 AND 100),
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  author_id TEXT NOT NULL,
  contact_label TEXT NOT NULL CHECK (char_length(contact_label) BETWEEN 1 AND 200),
  participants TEXT CHECK (participants IS NULL OR char_length(participants) <= 500),
  called_at TIMESTAMPTZ NOT NULL,
  time_zone TEXT NOT NULL CHECK (char_length(time_zone) BETWEEN 1 AND 100),
  notes TEXT NOT NULL CHECK (char_length(notes) BETWEEN 1 AND 10000),
  outcome TEXT CHECK (outcome IS NULL OR char_length(outcome) <= 500),
  state TEXT NOT NULL DEFAULT 'call_recorded' CHECK (state = 'call_recorded'),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  deleted_at TIMESTAMPTZ,
  purged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, id),
  FOREIGN KEY (business_id, author_id) REFERENCES users(business_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY CHECK (char_length(id) BETWEEN 3 AND 100),
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  call_id TEXT NOT NULL,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 300),
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 5000),
  owner_id TEXT NOT NULL,
  created_by_id TEXT NOT NULL,
  due_at TIMESTAMPTZ NOT NULL,
  time_zone TEXT NOT NULL CHECK (char_length(time_zone) BETWEEN 1 AND 100),
  status TEXT NOT NULL CHECK (status IN ('task_open', 'in_progress', 'approved_or_done')),
  approved_at TIMESTAMPTZ,
  approved_by_id TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  deleted_at TIMESTAMPTZ,
  purged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, id),
  FOREIGN KEY (business_id, call_id) REFERENCES call_records(business_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (business_id, owner_id) REFERENCES users(business_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (business_id, created_by_id) REFERENCES users(business_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS task_assignments (
  id TEXT PRIMARY KEY CHECK (char_length(id) BETWEEN 3 AND 100),
  business_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  from_owner_id TEXT,
  to_owner_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  reason TEXT CHECK (reason IS NULL OR char_length(reason) <= 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (business_id, task_id) REFERENCES tasks(business_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (business_id, to_owner_id) REFERENCES users(business_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS task_events (
  id TEXT PRIMARY KEY CHECK (char_length(id) BETWEEN 3 AND 100),
  business_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('created', 'moved', 'approved', 'reopened', 'edited', 'deleted', 'restored')),
  from_state TEXT CHECK (from_state IS NULL OR from_state IN ('task_open', 'in_progress', 'approved_or_done')),
  to_state TEXT NOT NULL CHECK (to_state IN ('task_open', 'in_progress', 'approved_or_done')),
  reason TEXT CHECK (reason IS NULL OR char_length(reason) <= 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (business_id, task_id) REFERENCES tasks(business_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS export_batches (
  id TEXT PRIMARY KEY CHECK (char_length(id) BETWEEN 3 AND 100),
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL CHECK (char_length(idempotency_key) BETWEEN 1 AND 128),
  request_fingerprint TEXT NOT NULL CHECK (char_length(request_fingerprint) = 64),
  filter_version TEXT NOT NULL CHECK (char_length(filter_version) BETWEEN 1 AND 32),
  selected_columns TEXT[] NOT NULL,
  due_from TIMESTAMPTZ,
  due_to TIMESTAMPTZ,
  export_number INTEGER NOT NULL CHECK (export_number >= 1),
  status TEXT NOT NULL CHECK (status IN ('pending', 'completed', 'empty', 'failed')),
  row_count INTEGER NOT NULL DEFAULT 0 CHECK (row_count >= 0),
  file_key TEXT,
  error_code TEXT,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, idempotency_key),
  UNIQUE (business_id, export_number),
  FOREIGN KEY (business_id, created_by) REFERENCES users(business_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS audit_entries (
  id TEXT PRIMARY KEY CHECK (char_length(id) BETWEEN 3 AND 100),
  business_id TEXT REFERENCES businesses(id) ON DELETE RESTRICT,
  actor TEXT NOT NULL CHECK (char_length(actor) BETWEEN 1 AND 200),
  action TEXT NOT NULL CHECK (char_length(action) BETWEEN 1 AND 120),
  resource TEXT NOT NULL CHECK (char_length(resource) BETWEEN 1 AND 250),
  outcome TEXT NOT NULL CHECK (outcome IN ('succeeded', 'denied', 'failed')),
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION reject_append_only_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only; % is forbidden', TG_TABLE_NAME, TG_OP;
END;
$$;

DROP TRIGGER IF EXISTS trg_task_assignments_append_only ON task_assignments;
CREATE TRIGGER trg_task_assignments_append_only
BEFORE UPDATE OR DELETE ON task_assignments
FOR EACH ROW EXECUTE FUNCTION reject_append_only_mutation();

DROP TRIGGER IF EXISTS trg_task_events_append_only ON task_events;
CREATE TRIGGER trg_task_events_append_only
BEFORE UPDATE OR DELETE ON task_events
FOR EACH ROW EXECUTE FUNCTION reject_append_only_mutation();

DROP TRIGGER IF EXISTS trg_audit_entries_append_only ON audit_entries;
CREATE TRIGGER trg_audit_entries_append_only
BEFORE UPDATE OR DELETE ON audit_entries
FOR EACH ROW EXECUTE FUNCTION reject_append_only_mutation();

CREATE INDEX IF NOT EXISTS idx_users_business_role ON users (business_id, role);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (business_id, user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions (token_hash);
CREATE INDEX IF NOT EXISTS idx_board_columns_business_order ON board_columns (business_id, position);
CREATE INDEX IF NOT EXISTS idx_calls_business_called_at ON call_records (business_id, called_at DESC, id ASC);
CREATE INDEX IF NOT EXISTS idx_calls_business_author_called_at ON call_records (business_id, author_id, called_at DESC, id ASC);
CREATE INDEX IF NOT EXISTS idx_calls_business_contact ON call_records (business_id, contact_label);
CREATE INDEX IF NOT EXISTS idx_tasks_board_hot ON tasks (business_id, status, due_at ASC, created_at ASC, id ASC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_tasks_owner_due ON tasks (business_id, owner_id, due_at ASC, id ASC);
CREATE INDEX IF NOT EXISTS idx_tasks_created_by ON tasks (business_id, created_by_id);
CREATE INDEX IF NOT EXISTS idx_tasks_call ON tasks (business_id, call_id);
CREATE INDEX IF NOT EXISTS idx_task_assignments_task ON task_assignments (business_id, task_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_task_assignments_to_owner ON task_assignments (business_id, to_owner_id);
CREATE INDEX IF NOT EXISTS idx_task_events_task ON task_events (business_id, task_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_export_batches_business_created ON export_batches (business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_export_batches_created_by ON export_batches (business_id, created_by);
CREATE INDEX IF NOT EXISTS idx_audit_entries_business_time ON audit_entries (business_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_audit_entries_actor_time ON audit_entries (actor, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_audit_entries_resource_time ON audit_entries (business_id, resource, timestamp ASC);
