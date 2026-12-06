-- 0002_perf_indexes.up.sql
-- Board read model hot path: active tasks ordered by due_at ASC, created_at ASC, id ASC
CREATE INDEX IF NOT EXISTS idx_tasks_board_due
  ON tasks (business_id, due_at ASC, created_at ASC, id ASC)
  WHERE deleted_at IS NULL;

-- Scoped history summary hot paths: recent task events, recent task assignments, and soft-deleted items
CREATE INDEX IF NOT EXISTS idx_task_events_business_created
  ON task_events (business_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_task_assignments_business_created
  ON task_assignments (business_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_calls_deleted
  ON call_records (business_id, deleted_at DESC, id ASC)
  WHERE deleted_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_tasks_deleted
  ON tasks (business_id, deleted_at DESC, id ASC)
  WHERE deleted_at IS NOT NULL;
