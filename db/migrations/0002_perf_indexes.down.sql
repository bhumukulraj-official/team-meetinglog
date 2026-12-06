-- 0002_perf_indexes.down.sql
DROP INDEX IF EXISTS idx_tasks_deleted;
DROP INDEX IF EXISTS idx_calls_deleted;
DROP INDEX IF EXISTS idx_task_assignments_business_created;
DROP INDEX IF EXISTS idx_task_events_business_created;
DROP INDEX IF EXISTS idx_tasks_board_due;
