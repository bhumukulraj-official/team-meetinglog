# As-Built Data Inventory & Processor Register — MeetingLog (`v0.1.0`)

> **Disclaimer (`docs/product/SCOPE.md`, `02-STANDARDS.md §S3`):** Factual technical inventory verified against `db/migrations/0001_initial.up.sql`, `src/lib/logger.ts`, and `src/domain/exports/validators.ts` for review by the client owner and legal counsel. Not legal advice or a compliance certification.

---

## 1. Stored Data Elements & Exposure Boundaries

| Data Element | Table & Column | Classification | Read Access (`can()`) | In Approved CSV? | In Logs / URLs? | In `audit_entries`? | In `.mlbak` Encrypted Backup? |
|---|---|---|---|---|---|---|---|
| Team identifier & name | `businesses.{id,slug,name}` | Internal team metadata | Authenticated same-team users | No | `businessId` only | `business_id` only | Yes |
| Member email | `users.email` | Internal team personal data | Authenticated same-team users | Only if `ownerEmail` column selected | Never (redacted) | Never | Yes |
| Member display name | `users.display_name` | Internal team personal data | Authenticated same-team users | Only if `ownerName` column selected | Never | Never | Yes |
| Password hash | `users.password_hash` | Credential (`Argon2id`) | Auth service only (never returned) | Never | Never (redacted) | Never | Yes |
| Session token hash & CSRF | `sessions.{token_hash,csrf_token}` | Ephemeral session credential | Session guard only | Never | Never (redacted) | Never | **No** (excluded by `scripts/backup.ts`) |
| Contact / company label | `call_records.contact_label` | Confidential customer/contact data | `team_lead` (team); `rep` (own calls + approved board/export); `task_owner` (linked assigned tasks) | Only if `contactLabel` selected on `approved_or_done` tasks | Never (redacted) | Never | Yes |
| Call participants | `call_records.participants` | Confidential third-party personal data | `team_lead` (team); `rep` (own calls); `task_owner` (linked assigned call) | Never | Never (redacted) | Never | Yes |
| Call notes & outcome | `call_records.{notes,outcome}` | Confidential customer call text | `team_lead` (team); `rep` (own calls); `task_owner` (linked assigned call) | Never | Never (redacted) | Never | Yes |
| Call timestamp & TZ | `call_records.{called_at,time_zone}` | Operational timestamp | Same as `call_records` | Never | Never | Never | Yes |
| Task title & notes | `tasks.{title,notes}` | Confidential follow-up content | `team_lead`, `rep` (team); `task_owner` (assigned tasks); `worker` (projection/render) | `taskTitle` / `taskNotes` on `approved_or_done` tasks only | Never (redacted) | Never | Yes |
| Task due date, TZ & status | `tasks.{due_at,time_zone,status,approved_at}` | Operational task metadata | Same as `tasks` | If selected (`dueAt`, `timeZone`, `status`, `approvedAt`) | Status/IDs only | Status action only | Yes |
| Assignment & event reasons | `task_assignments.reason`, `task_events.reason` | Internal operational reason (`<= 500` chars) | Role-scoped history readers | Never | Never (redacted) | Never | Yes |
| Private CSV artifact | `export_batches.file_key` + `EXPORT_STORAGE_DIR/*.csv` | Confidential export artifact | `team_lead`, `rep` of same team | Is the CSV artifact | Never | `export:{id}` only | Yes (`exportFiles` in `.mlbak`) |
| Security & lifecycle audit | `audit_entries.{actor,action,resource,outcome,timestamp}` | Append-only security/compliance metadata | Scoped history readers (`IND-02`) | Never | Structured event metadata | Primary audit store | Yes |

---

## 2. Retention, Soft-Delete & Privacy CLI Hooks

1. **UI/API soft delete (`deleted_at`):** Excludes soft-deleted calls and tasks from active lists, board columns, and CSV exports while preserving append-only `task_events`, `task_assignments`, and `audit_entries` (`ADR-002`). Soft delete does **not** erase personal data.
2. **Retention purge (`scripts/retention-purge.ts`):** Dry-run by default; in `--apply --owner-approved` mode scrubs expired `call_records` (`CALL_RETENTION_DAYS`, default `365`) and deletes expired CSV files (`EXPORT_RETENTION_DAYS`, default `30`) while keeping content-free `audit_entries` for ≥ 365 days (`02-STANDARDS.md §S3`).
3. **Subject correction & hard-erase (`scripts/privacy-correct-contact.ts`, `scripts/privacy-hard-erase.ts`):** Team-scoped, dry-run-by-default CLI hooks requiring explicit `--apply` and owner-approval flags; `hard-erase` scrubs personal text (`[ERASED]`), sets `purged_at`, removes team CSV files that could contain the erased record, and preserves content-free `audit_entries`.

---

## 3. Data Processors & Sub-Processors

| Processor | Purpose | Owner |
|---|---|---|
| Client-chosen Node.js application host | Runs the single Next.js server behind HTTPS | Client (`DEPLOYMENT.md`) |
| Client-chosen PostgreSQL 16 database | Stores relational tables & append-only audit trail | Client (`DEPLOYMENT.md`) |
| Client-chosen private export volume & encrypted backup target | Stores mode `0600` CSV files and `AES-256-GCM` `.mlbak` backups | Client (`DEPLOYMENT.md`) |

**Absent processors (verified in code & `DEPENDENCY-AUDIT.md`):** Zero CRM integrations, zero telephony/recording/transcription services, zero email/SMS/WhatsApp gateways, zero payment gateways, zero third-party analytics/telemetry services, and zero external LLM/inference providers.
