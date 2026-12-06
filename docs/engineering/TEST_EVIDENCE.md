# Test Execution Evidence Register — MeetingLog

- **Execution timestamp (UTC):** `2026-12-06T16:04:45Z`
- **Evaluated commit SHA:** `b0b7782131808de9817b3882c60a82f172de5028` (`b0b7782`)
- **Environment:** Automated CI/sandbox verification environment (`Node v22+`, Next.js `16.5.0` App Router Route Handlers, PostgreSQL 16 engine via `@electric-sql/pglite@0.6.1`, synthetic fixtures `biz_alpha`, `biz_beta`, and volume fixture `biz_vol`)
- **Automated reviewer:** Automated CI + Agent Verification (`human sign-off pending M3`)
- **Proposed one-line reference for a human to add to `docs/engineering/TESTING_STRATEGY.md`:**
  `See [TEST_EVIDENCE.md](./TEST_EVIDENCE.md) for recorded execution evidence across ML-F1..ML-F4 and ML-X-01..ML-X-07.`

---

## 1. Suite Execution & Coverage Summary

Commands executed:
```bash
npm run test:coverage
npm run test:a11y
npm run test:perf
npm run audit
```

| Metric | Measured Result | Target (`02-STANDARDS.md §S8, §S12`) | Status |
|---|---:|---:|---|
| Test files passed | `30 / 30` | `100%` green | `PASS` |
| Individual tests passed | `94 / 94` | `0` skipped, `0` failed | `PASS` |
| Statement coverage (`src/domain/**`, `src/lib/**`) | `89.51%` | `≥ 80%` | `PASS` |
| Branch coverage (`src/domain/**`, `src/lib/**`) | `80.40%` | `≥ 75%` | `PASS` |
| Function coverage (`src/domain/**`, `src/lib/**`) | `93.58%` | `≥ 80%` | `PASS` |
| Line coverage (`src/domain/**`, `src/lib/**`) | `89.59%` | `≥ 80%` | `PASS` |
| `npm audit --audit-level=high` | `0 vulnerabilities` | `0` critical/high | `PASS` |

---

## 2. Feature Acceptance Cases (`TESTING_STRATEGY.md`)

| Case ID | Feature | Fixture ID | Environment | Result | Timestamp (UTC) | Reviewer | Sanitized Evidence & Automated Test Files |
|---|---|---|---|---|---|---|---|
| `ML-F1-P` | Typed call records (pass) | `biz_alpha` (`usr_alpha_rep_01`, `call_alpha_01..02`) | Automated PGlite PG16 + Next.js App Router | `PASS` | `2026-12-06T16:04:45Z` | Automated CI (human M3 sign-off pending) | Rep creates typed call with `authorId`, `timeZone: 'Asia/Kolkata'`, `version: 1`, and views it in scoped team calls list (`tests/integration/calls-f1.test.ts`, `tests/integration/core-flows-51.test.ts`, `tests/e2e/journeys-52.test.tsx` J1). |
| `ML-F1-F` | Typed call records (fail) | `biz_alpha`, `biz_beta` (`usr_alpha_owner_01`, `call_beta_01`) | Automated PGlite PG16 + Next.js App Router | `PASS` | `2026-12-06T16:04:45Z` | Automated CI (human M3 sign-off pending) | Rejects missing/oversize/null-byte/audio/recording fields (`422`), stale version (`409 STALE_VERSION`) with stored row unchanged, anonymous (`401`), `task_owner` on unrelated calls (`403`), and cross-team `call_beta_01` (`403`) (`tests/unit/calls-validators.test.ts`, `tests/integration/calls-f1.test.ts`, `tests/security/negative-security-privacy-53.test.ts`). |
| `ML-F2-P` | Follow-up tasks, owner & due date (pass) | `biz_alpha` (`call_alpha_01`, `usr_alpha_owner_01`, `usr_alpha_lead_01`) | Automated PGlite PG16 + Next.js App Router | `PASS` | `2026-12-06T16:04:45Z` | Automated CI (human M3 sign-off pending) | Creates task linked to `call_alpha_01` with `status: 'task_open'`, `version: 1`, `task_assignments` + `task_events` entries, `Asia/Kolkata` overdue calculation, and `team_lead` reassignment (`version` incremented, assignment row appended) (`tests/unit/tasks-f2.test.ts`, `tests/integration/tasks-f2.test.ts`, `tests/e2e/journeys-52.test.tsx` J1). |
| `ML-F2-F` | Follow-up tasks, owner & due date (fail) | `biz_alpha`, `biz_beta` (`tsk_alpha_01`, `call_beta_01`) | Automated PGlite PG16 + Next.js App Router | `PASS` | `2026-12-06T16:04:45Z` | Automated CI (human M3 sign-off pending) | Rejects missing/cross-team/deleted `callId`, cross-team/inactive `ownerId`, notification fields (`422`), `rep`/`task_owner` reassignment (`403`), `task_owner` editing others' tasks (`403`), anonymous (`401`), and stale version (`409`) (`tests/unit/tasks-f2.test.ts`, `tests/integration/tasks-f2.test.ts`, `tests/e2e/journeys-52.test.tsx` J2, `tests/security/negative-security-privacy-53.test.ts`). |
| `ML-F3-P` | Internal follow-up board (pass) | `biz_alpha` (`col_alpha_open..done`, `tsk_alpha_01..03`) | Automated PGlite PG16 + Next.js App Router | `PASS` | `2026-12-06T16:04:45Z` | Automated CI (human M3 sign-off pending) | Moves tasks `task_open` → `in_progress` → `approved_or_done` and reopens `approved_or_done` → `in_progress` with mandatory reason, incrementing `version`, recording `task_events` + `audit_entries`, and sorting deterministically by `dueAt ASC, createdAt ASC, id ASC` (`tests/unit/board-f3.test.ts`, `tests/integration/board-f3.test.ts`, `tests/e2e/journeys-52.test.tsx` J1). |
| `ML-F3-F` | Internal follow-up board (fail) | `biz_alpha`, `biz_beta` (`tsk_alpha_02`, `tsk_alpha_04`, `tsk_beta_01`) | Automated PGlite PG16 + Next.js App Router | `PASS` | `2026-12-06T16:04:45Z` | Automated CI (human M3 sign-off pending) | Rejects illegal transitions (`task_open` → `approved_or_done`, `422`), reopen without reason (`422`), stale version (`409`), `task_owner` moving unassigned tasks or approving (`403`), anonymous (`401`), and cross-team `tsk_beta_01` (`403`) (`tests/unit/board-f3.test.ts`, `tests/integration/board-f3.test.ts`, `tests/integration/concurrency-idempotency-54.test.tsx`). |
| `ML-F4-P` | Approved-task CSV export (pass) | `biz_alpha` (`tsk_alpha_03`, `MemoryExportStorageAdapter`, `PrivateFilesystemExportStorage`) | Automated PGlite PG16 + Next.js App Router | `PASS` | `2026-12-06T16:04:45Z` | Automated CI (human M3 sign-off pending) | Exports only `approved_or_done` non-deleted team tasks with selected allow-listed columns, neutralizes leading `=+-@\t\r` formula prefixes (`'=SUM(10,20)...`), persists `export_batches` (`status: 'completed'`, `export_number`), and serves authenticated download with `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, and `Cache-Control: private, no-store` (`tests/unit/exports-f4.test.ts`, `tests/integration/exports-f4.test.ts`, `tests/integration/storage-f4.test.ts`, `tests/e2e/journeys-52.test.tsx` J1). |
| `ML-F4-F` | Approved-task CSV export (fail) | `biz_alpha`, `biz_beta` (`usr_alpha_owner_01`, failing storage adapter) | Automated PGlite PG16 + Next.js App Router | `PASS` | `2026-12-06T16:04:45Z` | Automated CI (human M3 sign-off pending) | Zero matching approved tasks produces `status: 'empty'` (`rowCount: 0`, `fileKey: null`); storage write failure marks batch `status: 'failed'` (`STORAGE_FAILED`) without mutating tasks and succeeds cleanly on retry; `task_owner` (`403`), anonymous (`401`), and cross-team (`403`) denied (`tests/integration/exports-f4.test.ts`, `tests/integration/storage-f4.test.ts`, `tests/integration/concurrency-idempotency-54.test.tsx`). |

---

## 3. Cross-Cutting State, Permission, Concurrency, Security, A11y & Performance Cases

| Case ID | Check | Fixture ID | Environment | Result | Timestamp (UTC) | Sanitized Evidence & Automated Test Files |
|---|---|---|---|---|---|---|
| `ML-X-01` | State machine, reopen, soft delete/restore & transaction atomicity | `biz_alpha` (`call_alpha_01..03`, `tsk_alpha_01..04`) | Automated PGlite PG16 | `PASS` | `2026-12-06T16:04:45Z` | Exhaustive 3×3 board transition table verified; call soft-delete blocked while active tasks exist (`409 ACTIVE_TASKS_EXIST`); task restore blocked while parent call deleted (`409 STALE_CALL`); soft-deleted approved tasks excluded from board and CSV export; mid-transaction failure rolls back `tasks` + `task_events` + `audit_entries` atomically (`tests/unit/board-f3.test.ts`, `tests/unit/history-f5.test.ts`, `tests/integration/history-f5.test.ts`, `tests/integration/core-flows-51.test.ts`). |
| `ML-X-02` | Role vs direct-ID permission matrix (`team_lead`, `rep`, `task_owner`, `worker`) | `biz_alpha`, `biz_beta` | Automated PGlite PG16 + UI E2E | `PASS` | `2026-12-06T16:04:45Z` | Default-deny `can()` unit matrix + route-level direct-ID matrix across all endpoints + UI J2 verification (`tests/unit/access-policy.test.ts`, `tests/unit/domain-gap-pass-50.test.ts`, `tests/integration/core-flows-51.test.ts`, `tests/e2e/journeys-52.test.tsx`, `tests/security/negative-security-privacy-53.test.ts`). |
| `ML-X-03` | Optimistic concurrency on simultaneous board moves, call/task edits & reassignments | `biz_alpha` (50 barrier-synchronized rounds) | Automated PGlite PG16 | `PASS` | `2026-12-06T16:04:45Z` | 50 barrier-synchronized iterations per race (`board move`, `call edit`, `task edit`, `edit during move`, `task reassign`): exactly 1 `200` winner (`version = v + 1`) and 1 `409 STALE_VERSION` loser per iteration, zero silent overwrites, verified across 3 consecutive runs (`tests/integration/concurrency-idempotency-54.test.tsx`). |
| `ML-X-04` | CSV filter, column allow-list, formula escaping & export idempotency | `biz_alpha` (`tsk_alpha_03`) | Automated PGlite PG16 | `PASS` | `2026-12-06T16:04:45Z` | Same `(businessId, idempotencyKey)` + same filter replays existing batch (`replayed: true`) with single `export_number`; changed filter with same key rejected (`409 IDEMPOTENCY_CONFLICT`); formula prefixes `=+-@\t\r` escaped (`tests/unit/exports-f4.test.ts`, `tests/integration/exports-f4.test.ts`, `tests/integration/concurrency-idempotency-54.test.tsx`). |
| `ML-X-05` | Anonymous, cross-team & worker isolation + session/CSRF/rate-limit | `biz_alpha`, `biz_beta`, `svc_projection_renderer` | Automated PGlite PG16 | `PASS` | `2026-12-06T16:04:45Z` | Composite DB FKs `(business_id, id)` + server-side `businessId` scoping block cross-team reads/writes; anonymous gets `401` on all protected routes; `worker` denied `approve`/`reassign`/`delete`; Argon2id sessions rotate on login, invalidate on logout, enforce CSRF (`Origin` + `x-csrf-token`), and rate-limit login (`429`) (`tests/integration/db-schema.test.ts`, `tests/integration/auth-permissions.test.ts`, `tests/integration/retention-35.test.ts`, `tests/security/negative-security-privacy-53.test.ts`). |
| `ML-X-06` | Content-free audit, append-only triggers, log/URL redaction & retention/erasure | `biz_alpha` | Automated PGlite PG16 | `PASS` | `2026-12-06T16:04:45Z` | `BEFORE UPDATE OR DELETE` triggers enforce append-only `task_events`, `task_assignments`, and `audit_entries`; sentinel confidential strings verified absent from logs, error envelopes, URLs, and `audit_entries`; retention purge defaults to dry-run; privacy hard-erase scrubs personal text while preserving content-free `audit_entries` (`tests/integration/db-schema.test.ts`, `tests/integration/foundations-health-audit.test.ts`, `tests/integration/retention-35.test.ts`, `tests/integration/privacy-39.test.ts`, `tests/security/negative-security-privacy-53.test.ts`). |
| `ML-X-07` | Staging smoke, backup/restore drill & end-to-end handover verification | Staging / PG16 dump-restore | Staging + Runbook drill | `NOT RUN` | — | Pending execution in `70-deployment-staging` and `71-backup-restore-runbook` prior to M3 sign-off. |
| `A11Y-AA` | WCAG 2.2 AA automated `axe-core`, contrast, target size & keyboard-only J1 | `biz_alpha` | Automated DOM + `axe-core@4.14.1` | `PASS` (automated) / `NOT RUN` (human assistive pass) | `2026-12-06T15:49:58Z` | `0` `axe-core` violations across Login, Calls, CallDetail, Board, Exports, and History in normal, empty, error, and permission-denied states; `--border` fixed to `#64748b` (`4.76:1`); keyboard-only J1 completed with zero mouse clicks (`tests/integration/a11y-axe-56.test.tsx`, `ai-prompts/_state/A11Y-RESULTS.md`). |
| `PERF-VOL` | Default pilot volume latency, N+1 query-count guards & `EXPLAIN ANALYZE` | `biz_vol` (`8` users, `2,000` calls, `6,000` tasks, `200` exports) | Automated PGlite PG16 (`VACUUM ANALYZE`) | `PASS` | `2026-12-06T16:01:55Z` | Calls `p95=7.96ms` (`2` queries), Board `p95=27.44ms` (`3` queries, `Index Scan using idx_tasks_board_due`), 1,985-row CSV export `p95=51.27ms` (`6` queries), History `p95=17.28ms` (`6` queries, `Index Only Scan using idx_task_events_business_created`) (`tests/integration/perf-smoke-57.test.ts`, `ai-prompts/_state/PERF-RESULTS.md`). |
