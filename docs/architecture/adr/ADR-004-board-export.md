# ADR-004 — Versioned board transitions and synchronous approved CSV

- **Status:** Accepted
- **Context:** Concurrent board updates can overwrite each other, and exports must include only the approved task set without changing task state.
- **Decision:** Use configured board columns/statuses with version guards and append-only task events. Only authorized roles can move/approve/reopen tasks; reopening requires a reason. Generate CSV synchronously from the approved filter with an export ID, deterministic ordering and spreadsheet-formula escaping. Export does not mutate tasks; failed exports are retryable.
- **Consequences:** Board history and exports are consistent and auditable. The client must close columns/permissions/filter rules. Real-time collaboration, external notifications or CRM sync require new scope and review.
