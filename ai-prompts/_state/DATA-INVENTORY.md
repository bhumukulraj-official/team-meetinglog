# DATA INVENTORY (Technical Draft for Review) · MeetingLog

> **Status:** Technical engineering draft for client owner and legal counsel review. This document records what data the MeetingLog codebase stores and processes; it is **not** a legal record or a certification of regulatory compliance (`docs/product/SCOPE.md`).

## 1. Personal and Team Data Fields

| Field | Table & Column | Purpose | Role Read Access (`can()`) | In CSV Export | In Logs | In Audit | In Backups |
|---|---|---|---|---|---|---|---|
| Business / Team Name | `businesses.name` | Team workspace identification | Same-team authenticated members | No | Never | Never | Yes (`BACKUP_RETENTION_DAYS`) |
| User Email | `users.email` | Internal team sign-in identifier | Same-team `team_lead`, `rep`, `task_owner` | No | Never (redacted) | Never | Yes |
| User Display Name | `users.display_name` | Author, owner, and actor attribution | Same-team `team_lead`, `rep`, `task_owner` | Yes (`ownerName`) | Never | Never | Yes |
| User Password Hash | `users.password_hash` | Argon2id password verification | Internal auth service only (never returned) | No | Never (redacted) | Never | Yes |
| Session Token Hash & CSRF | `sessions.token_hash`, `sessions.csrf_token` | Authenticated cookie session & CSRF check | Internal auth guard only | No | Never (redacted) | Never | Yes |
| Contact / Company Label | `call_records.contact_label` | Identifies external call contact/company | `team_lead`, `rep` (all team); `task_owner` (linked assigned tasks only) | Yes (`contactLabel`, approved tasks only) | Never (redacted) | Never | Yes |
| Call Participants | `call_records.participants` | Optional typed names/roles on the call | `team_lead`, `rep` (all team); `task_owner` (linked assigned call only) | No | Never (redacted) | Never | Yes |
| Call Timestamp & Time Zone | `call_records.called_at`, `call_records.time_zone` | Chronological ordering & `CALL_RETENTION_DAYS` cutoff | `team_lead`, `rep`, linked `task_owner` | Yes (`callCalledAt`, approved tasks only) | Never | Never | Yes |
| Typed Call Notes | `call_records.notes` | Typed post-call summary (no audio/transcripts) | `team_lead`, `rep`, linked `task_owner` | No | Never (redacted) | Never | Yes |
| Call Outcome | `call_records.outcome` | Optional typed outcome summary | `team_lead`, `rep`, linked `task_owner` | No | Never (redacted) | Never | Yes |
| Task Title | `tasks.title` | Actionable follow-up summary | `team_lead`, `rep` (all team); `task_owner` (assigned tasks only); `worker` (projection/export render) | Yes (`taskTitle`, approved tasks only) | Never (redacted) | Never | Yes |
| Task Notes | `tasks.notes` | Optional typed follow-up details | `team_lead`, `rep` (all team); `task_owner` (assigned tasks only) | No | Never (redacted) | Never | Yes |
| Task Owner & Creator IDs | `tasks.owner_id`, `tasks.created_by_id`, `tasks.approved_by_id` | Ownership, creation, and approval attribution | Same-team scoped per role | Yes (`ownerName`, `approvedAt`) | Opaque IDs only | Opaque IDs only | Yes |
| Assignment History Reason | `task_assignments.reason` | Append-only reason on reassignment | Same-team scoped per role | No | Never (redacted) | Never | Yes |
| Lifecycle Reopen Reason | `task_events.reason` | Append-only reason when reopening an approved task | Same-team scoped per role | No | Never (redacted) | Never | Yes |
| Export CSV File Artifact | `export_batches.file_key` + private storage file | Formula-safe CSV of approved tasks (`EXPORT_RETENTION_DAYS`) | `team_lead`, `rep` of same team (`worker` renders only) | Yes (is the CSV) | Never | Opaque batch ID only | Storage volume only |
| Security & Action Audit | `audit_entries.*` | Append-only breach/incident & accountability log (`GAP-12`) | `team_lead`, `rep`, `task_owner` (scoped) | No | Structured event metadata | Yes (content-free IDs) | Yes |

## 2. Technical Privacy & Retention Hooks Built

1. **Redacting Structured Logger (`src/lib/logger.ts`):** Strips `password`, `notes`, `contactLabel`, `participants`, `outcome`, `title`, `description`, `csv`, cookies, secrets, and tokens at every nesting depth; error responses and URLs carry opaque IDs only (`ML-X-06`).
2. **Soft Delete vs. Hard Erase (`ADR-002`, `ML-05`):**
   - Soft delete (`POST /api/calls/:id/delete`, `POST /api/tasks/:id/delete`) sets `deleted_at` to hide records from active views and CSV exports while preserving append-only history; it is **not** erasure.
   - Hard erase (`scripts/privacy-hard-erase.ts`) and retention purge (`scripts/retention-purge.ts`) scrub `call_records` and `tasks` content fields (`[ERASED]` / `[REDACTED-RETENTION]`), set `purged_at`, remove private CSV export files, and leave content-free `audit_entries` intact. Both are team-scoped, dry-run by default, blocked for the `worker` service actor, and require explicit owner approval flags.
3. **Correction Hook (`scripts/privacy-correct-contact.ts`):** Team-scoped, dry-run-by-default CLI script to update a contact label across a team's calls with a content-free audit entry.
4. **Optional Grievance Contact Footer (`AppShell.tsx`):** Supports displaying a single configured grievance contact line if supplied by the owner; omitted by default when unset. No contact-facing consent UI or cookie banner exists.

## 3. Processors and Sub-processors

| Processor | Role | Notes |
|---|---|---|
| Client-selected Node.js web host | Runs the Next.js server process | Configured per `docs/operations/DEPLOYMENT.md` |
| Client-selected managed PostgreSQL | Primary relational store & encrypted backups | Enforces `BACKUP_RETENTION_DAYS` on host backup snapshots |
| Private export storage (`PrivateFilesystemExportStorage`) | Stores mode `0600` CSV files under `0700` directory | Swept after `EXPORT_RETENTION_DAYS` (`scripts/retention-purge.ts`) |

**Explicitly absent processors:** Zero AI/LLM APIs, zero audio/transcription processors, zero WhatsApp/SMS/email gateways, zero payment processors, zero third-party analytics/telemetry SDKs.

## 4. Open Items for Client Owner & Legal Counsel

- **Notice & Lawful Basis for Third-Party Call Contacts:** Call contacts never log into MeetingLog; counsel must confirm notice obligations and lawful basis under applicable law (e.g., DPDP Act 2023).
- **Production Retention Periods (`ML-01`, `ML-04`, `ML-06`):** Confirm production values for `CALL_RETENTION_DAYS` (code default `365`), `EXPORT_RETENTION_DAYS` (code default `30`), and `BACKUP_RETENTION_DAYS` (code default `30`) before loading non-synthetic customer data.
- **Erasure Request Workflow (`ML-05`):** Confirm operational sign-off workflow before running `scripts/privacy-hard-erase.ts --apply --confirm-owner-approved-erasure`.
- **Grievance Contact:** Supply the official privacy/grievance email or address if the footer line should be enabled in production.
