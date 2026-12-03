# ADR-002 — PostgreSQL with versioned calls/tasks and audit

- **Status:** Accepted
- **Context:** Call notes, task ownership/status and exports must be attributable, and edits/deletes must not erase history.
- **Decision:** Use PostgreSQL for `CallRecord`, `Task`, `TaskAssignment`, `BoardColumn`, `TaskEvent`, `ExportBatch` and `AuditEntry`. Store call/task versions, assignment history and append-only events. Use soft delete/restore for records under ML-05, unique export IDs and team-scoped foreign keys.
- **Consequences:** Board and export evidence is reproducible and deletions are auditable. The client must approve retention and permissions. Exact constraints/indexes are set after ML-01 to ML-05 close.
