# Deployment, integrations and operations — MeetingLog

Status: **proposed runbook, not a record of an existing deployment**. No source repository, host, database, export storage or production URL exists yet. Runtime: one Next.js full-stack application with server-side call/task/board/export modules and PostgreSQL. Exact commands and variable names below are proposed and must be pinned to the implementation at M1.

## Client-owned prerequisites

- One Node.js-supported host/managed Next.js environment with HTTPS, one PostgreSQL database and private approved-task CSV storage.
- Client team lead supplies call fields/required values/time zone/retention (ML-01), task statuses/board columns/transitions/ordering/ties/done/approval semantics (ML-02), rep/task-owner/team-lead permissions/assignment/export rights (ML-03), approved-task filter/CSV columns/formula escaping/retention (ML-04), edit/delete/restore audit/soft-delete/history visibility (ML-05), representative calls/tasks/users and acceptance signatory.
- No CRM, telephony, recording, transcription or external notification account is required. The client pays hosting/storage directly.

## Provider-specific readiness

There is no live outside provider. Before activation, verify typed call records, task ownership/board transitions, approved-task CSV and edit/delete/restore audit with synthetic users. Confirm no recording/transcription/CRM call occurs and only approved tasks are exported. Any future CRM, telephony or external notification integration needs a new ADR, integration contract and scope/price decision.

## Environment separation

Use separate synthetic development, staging and production teams, databases and export prefixes. Proposed configuration names (final names are implementation-defined and must appear in a redacted `.env.example`):

- `APP_ORIGIN`, `DATABASE_URL`, `SESSION_SECRET` — application origin, PostgreSQL and rep/task-owner/team-lead sessions.
- `CALL_FIELDS_JSON`, `CALL_REQUIRED_FIELDS`, `CALL_TIME_ZONE`, `CALL_RETENTION_DAYS` — approved call records.
- `TASK_STATUSES`, `BOARD_COLUMNS`, `TASK_TRANSITION_RULE`, `TASK_ORDERING_RULE`, `DONE_APPROVAL_RULE` — board behavior.
- `ROLE_PERMISSION_MATRIX`, `ASSIGNMENT_RULE`, `EXPORT_RIGHTS` — ownership/permissions.
- `APPROVED_TASK_FILTER`, `CSV_COLUMNS`, `CSV_FORMULA_ESCAPE=true`, `EXPORT_STORAGE_DIR` or `EXPORT_BUCKET`, `EXPORT_RETENTION_DAYS` — private export.
- `SOFT_DELETE_RULE`, `AUDIT_HISTORY_VISIBILITY`, `BACKUP_RETENTION_DAYS`, `LOG_LEVEL` — audit, recovery baseline and sanitized logging.

Never commit real call notes, task/customer data, credentials or session secrets. Use synthetic calls/tasks until production retention/access is approved.

## Proposed commands and deployment sequence

1. Pin Node.js and dependencies in the lockfile. Install with `npm ci`, run checks with `npm test` and build with `npm run build`.
2. Provision PostgreSQL and private export storage. Back up before migration, then apply the controlled migration (proposed `npx prisma migrate deploy`). Restrict network, database and storage access.
3. Deploy staging with `npm run start` behind HTTPS. Run F1–F4 smoke and failure cases: invalid call fields, invalid task transition/order, unauthorized assignment/export and failed export/soft-delete restore.
4. Verify typed call record/version/audit, task owner/due date, board columns/transitions/ties, approved-task CSV filter/columns/formula escaping and edit/delete/restore history. Confirm no recording/CRM/telephony call and cross-team/owner access is denied.
5. Deploy production only after client approval. Record version, migration, call/task/board/export versions and smoke result. Keep the previous release for rollback; schema rollback may require a forward fix or restore.

## Backups, retention and recovery ownership

The client team lead/technical contact owns database/export backups and call/task/audit retention. Proposed baseline until ML-06 closes: daily encrypted PostgreSQL and private-export backups with seven daily copies, stored separately from production credentials. Restore at least one isolated sample before M3 and after material schema changes. Call/task/board/export/audit retention and deletion require written agreement. Recovery point/time and acceptable data loss are not sold as an SLA.

## Monitoring and cost control

Observe call/task save errors, board transition conflicts, export failures, audit growth, database health and backup age. Alert through one client-approved channel without call/task payloads or secrets. No external per-record provider cost exists; hosting/storage spend remains under the client-approved cap.

## Minimal incident runbook

- **Incorrect call/task/board state:** pause affected mutations/export, preserve version/audit evidence, obtain team-lead correction and identify affected records; never claim CRM/telephony sync.
- **Call/task exposure:** revoke affected sessions/exports, stop public sharing, preserve sanitized evidence and notify the team lead under the approved response process.
- **Bad deploy/migration:** stop writes, compare version/migration, roll back only if schema-compatible; otherwise forward-fix or restore with approval.
- **Database/storage outage:** keep calls/tasks unexported, preserve retryable state and reconcile export IDs after recovery.

Support contact, production URL, actual commands, health path, observability destination and recovery test results are required at handover and currently **not supplied**.
