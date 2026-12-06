# Changelog

All notable changes to the proposed MeetingLog single-team pilot are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html) (`0.x` pre-acceptance until the client signatory records final M3 acceptance).

## [0.1.0] - 2026-12-06

### Added

- **Foundations & CI Guardrails:** Next.js 16 App Router TypeScript scaffold, validated environment configuration (`src/lib/env.ts`), parameterised PostgreSQL / PGlite database adapter (`src/lib/db.ts`), content-redacting structured JSON logger (`src/lib/logger.ts`), security headers (`src/lib/http.ts`), health probes (`/api/health/live`, `/api/health/ready`), reversible migrations (`0001_initial`, `0002_perf_indexes`), append-only database triggers, synthetic two-team seed (`scripts/seed.ts`), and SHA-pinned CI guardrails (`scripts/check-*.mjs`).
- **Authentication & Role Policy (`ADR-003`):** Argon2id password authentication, SHA-256 hashed server-side sessions with login rotation, `Origin` + `x-csrf-token` mutation protection, login rate limiting, default-deny `can()` authorization across `team_lead`, `rep`, `task_owner`, and `worker`, and CLI user provisioning (`scripts/provision.ts`).
- **F1 — Typed Call Records:** Create, list, view, and version-guarded edit of typed call records (`contactLabel`, `participants`, `calledAt`, `timeZone`, `notes`, `outcome`) on `/calls` and `/calls/[id]` with zero audio, recording, or transcription features.
- **F2 — Call-Linked Follow-up Tasks:** Create, list, edit, and `team_lead`-only reassign follow-up tasks with team owner, IANA timezone due date/overdue calculation, and append-only `task_assignments` history.
- **F3 — Internal Follow-up Board (`ADR-004`):** Configured 3-column board (`Open`, `In Progress`, `Approved / Done`) on `/board` with explicit keyboard-accessible move, approve, and reason-required reopen actions, optimistic concurrency (`409 STALE_VERSION`), deterministic `dueAt ASC, createdAt ASC, id ASC` ordering, and append-only `task_events`.
- **F4 — Approved-Task CSV Export (`ADR-004`):** Synchronous UTF-8 CSV export of non-deleted `approved_or_done` team tasks on `/exports` with `=+-@\t\r` spreadsheet formula escaping, `(business_id, idempotency_key)` replay/conflict protection, retryable storage failure handling, and authenticated downloads from mode `0700`/`0600` private storage (`PrivateFilesystemExportStorage`).
- **Audit, Soft Delete, Retention & Privacy Hooks (`ADR-002`):** Soft delete and restore guards (`ACTIVE_TASKS_EXIST`, `STALE_CALL`), scoped `/history` timeline, dry-run-by-default retention purge (`scripts/retention-purge.ts`), and dry-run-by-default contact correction & hard-erase scripts (`scripts/privacy-correct-contact.ts`, `scripts/privacy-hard-erase.ts`).
- **Verification, Operations & Handover Pack:** 31 automated Vitest suites (`95` tests across unit, integration, E2E journeys J1/J2, negative security/privacy, 50-round barrier concurrency, `axe-core` WCAG 2.2 AA accessibility, default-volume performance smoke, and `AES-256-GCM` backup/restore), `docs/engineering/TEST_EVIDENCE.md`, `docs/operations/{STAGING-RUNBOOK,RUNBOOK}.md`, and `docs/handover/{AS-BUILT,DATA-INVENTORY,SECRETS-AND-ROTATION,LIMITATIONS,DEPENDENCIES}.md`.

### Fixed

- Increased `--border` CSS token contrast from `#94a3b8` (`2.56:1`) to `#64748b` (`4.76:1` against `#ffffff`) in `src/app/globals.css` to meet WCAG 2.2 AA 1.4.11 non-text contrast.
- Added `idx_tasks_board_due` and `idx_task_events_business_created` indexes (`0002_perf_indexes`) and direct `business_id` `team_lead` scoping in `getScopedHistorySummary` to eliminate sequential sort/ID-array overhead at 6,000-task pilot volume.
