DROP TRIGGER IF EXISTS trg_audit_entries_append_only ON audit_entries;
DROP TRIGGER IF EXISTS trg_task_events_append_only ON task_events;
DROP TRIGGER IF EXISTS trg_task_assignments_append_only ON task_assignments;
DROP FUNCTION IF EXISTS reject_append_only_mutation();

DROP TABLE IF EXISTS audit_entries;
DROP TABLE IF EXISTS export_batches;
DROP TABLE IF EXISTS task_events;
DROP TABLE IF EXISTS task_assignments;
DROP TABLE IF EXISTS tasks;
DROP TABLE IF EXISTS call_records;
DROP TABLE IF EXISTS board_columns;
DROP TABLE IF EXISTS sessions;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS businesses;
