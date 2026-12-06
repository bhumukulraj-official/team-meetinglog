# Independent Review — MeetingLog (Prompt 62)

- **Review timestamp (UTC):** `2026-12-06T16:15:00Z`
- **Evaluated commit:** `e84b199`
- **Mode:** Strict read-only review against `docs/product/{PILOT_SPEC,PRD,SCOPE}.md`, `docs/architecture/ARCHITECTURE.md`, `ADR-001..004`, `docs/engineering/TESTING_STRATEGY.md`, `01-AGENT-RULES.md`, and `02-STANDARDS.md`. Zero code, test, or doc files edited.

---

## 1. Feature & Role Rule Verification Matrix

| Specification Rule | Source | Status | Evidence |
|---|---|---|---|
| **F1:** Rep creates/edits typed call records (`contactLabel`, `calledAt`, `timeZone`, `participants`, `notes`, `outcome`) with author & version; no audio/recording/transcription | `PILOT_SPEC.md §F1`, `SCOPE.md` | **VERIFIED** | `src/domain/calls/{validators,service}.ts`, `src/components/{CallsScreen,CallDetailScreen}.tsx`, `tests/integration/calls-f1.test.ts`. |
| **F2:** Rep/lead creates tasks linked to a call with team owner, due date/TZ, `task_open` initial status, and append-only `TaskAssignment` | `PILOT_SPEC.md §F2`, `ADR-002` | **VERIFIED** | `src/domain/tasks/{validators,service}.ts`, `db/migrations/0001_initial.up.sql:82-95`, `tests/integration/tasks-f2.test.ts`. |
| **F3:** Internal board moves `task_open → in_progress → approved_or_done`, requires reason on `reopen`, guards version (`409`), and orders deterministically (`dueAt ASC, createdAt ASC, id ASC`) | `PILOT_SPEC.md §F3`, `ADR-004` | **VERIFIED** | `src/domain/board/{transitions,service}.ts`, `src/components/BoardScreen.tsx`, `tests/unit/board-f3.test.ts`, `tests/integration/board-f3.test.ts`, `tests/integration/concurrency-idempotency-54.test.tsx`. |
| **F4:** Synchronous CSV export includes only non-deleted `approved_or_done` team tasks, escapes formula prefixes (`=+-@\t\r`), is idempotent by `(businessId, idempotencyKey)`, and leaves tasks unchanged on storage failure | `PILOT_SPEC.md §F4`, `ADR-004` | **VERIFIED** | `src/domain/exports/{csv,service,private-fs-storage}.ts`, `tests/unit/exports-f4.test.ts`, `tests/integration/exports-f4.test.ts`, `tests/integration/storage-f4.test.ts`. |
| **Role limit — `task_owner`:** Views/moves own assigned tasks (`task_open → in_progress`); cannot read unrelated calls, create/delete calls, reassign tasks, approve tasks, or export CSV | `PILOT_SPEC.md §2` | **VERIFIED** (see `IND-02` re: scoped `AuditEntry` visibility) | `src/domain/access/policy.ts:86-127`, `tests/unit/access-policy.test.ts`, `tests/e2e/journeys-52.test.tsx` J2, `tests/security/negative-security-privacy-53.test.ts`. |
| **Role limit — `rep`:** Manages own calls, creates tasks, moves/approves board tasks, exports approved CSV; cannot read/edit another rep's unpermitted calls or reassign owners (`ASSUMPTION ML-03`) | `PILOT_SPEC.md §2`, `ARCHITECTURE.md` | **VERIFIED** | `src/domain/access/policy.ts:40-84`, `tests/integration/calls-f1.test.ts`, `tests/integration/tasks-f2.test.ts`. |
| **Role limit — `worker` (service actor):** Reads projections, renders exports, runs retention; cannot `approve`, `reassign`, or `delete` | `PILOT_SPEC.md §2`, `ADR-001` | **VERIFIED** | `src/domain/access/{service-actor,policy}.ts:130-156`, `tests/unit/retention-35.test.ts`, `tests/integration/retention-35.test.ts`. |
| **Role limit — `anonymous` & cross-team users:** Denied across all calls, tasks, board, history, and exports | `PILOT_SPEC.md §2`, `TESTING_STRATEGY.md` | **VERIFIED** | `src/domain/access/guard.ts`, composite FKs in `0001_initial.up.sql`, `tests/security/negative-security-privacy-53.test.ts`. |
| **Scope exclusions:** Zero recording, transcription, telephony, CRM sync, notifications, realtime sockets, file uploads, public UI, payments, or LLM calls | `SCOPE.md` | **VERIFIED** | Full-repository code and dependency check: zero out-of-scope routes, UI controls, or packages exist. |

---

## 2. Ranked Findings (`0 Critical`, `0 High`, `2 Medium`, `2 Low`, `1 Note`)

| ID | Severity | File & Line | Impact | Suggested Fix |
|---|---|---|---|---|
| `IND-01` | **Medium** | `docs/product/PILOT_SPEC.md:79-89`, `ai-prompts/_state/SPEC-LOCK.md:62-97` | `ML-01` through `ML-07` remain marked `Open — blocker` / `commercial gate` in `PILOT_SPEC.md`; the codebase implements conservative `ASSUMPTION` defaults documented in `SPEC-LOCK.md` (`Asia/Kolkata` TZ, 3 board columns, `team_lead`-only reassignment, 11 CSV columns, 365/30-day retention). Deploying with real customer data before client confirmation would violate `PILOT_SPEC.md §3`. | Present the 7 owner questions in `SPEC-LOCK.md §5` to the client team lead, client owner, and studio lead and record written sign-off before M3 / production cutover. |
| `IND-02` | **Medium** | `src/domain/history/rules.ts:68-78`, `docs/architecture/ARCHITECTURE.md:21` | `ARCHITECTURE.md` line 21 specifies `AuditEntry — Team lead/Rep read within scope; service append`, whereas `isAuditResourceVisibleToRole` also exposes `AuditEntry` rows matching `task:{id}` to `task_owner` for tasks assigned to that owner (alongside `TaskEvent` and `TaskAssignment`). | Confirm under `ML-05` whether `task_owner` should see `AuditEntry` rows for their own assigned tasks or only `TaskEvent`/`TaskAssignment` rows; if restricted, return `false` for `role === 'task_owner'` in `isAuditResourceVisibleToRole`. |
| `IND-03` | **Low** | `src/domain/exports/service.ts:95-120`, `src/domain/calls/service.ts:112-136` | Under `GAP-03` (`SPEC-LOCK.md`), a `rep` reads only their own `CallRecord` notes, yet `createExportBatch` exports all `approved_or_done` tasks in `actor.businessId` (including `contactLabel` and `taskTitle` from other reps' calls, matching `getBoardReadModel`). | Confirm with the client under `ML-03`/`ML-04` that team-wide board and approved-CSV visibility for `rep` (while keeping raw `CallRecord.notes` author-scoped) matches their workflow. |
| `IND-04` | **Low** | `docs/engineering/TESTING_STRATEGY.md:3,28`, `docs/engineering/TEST_EVIDENCE.md:1-60` | Because `TESTING_STRATEGY.md` is a protected doc, its header still states `execution not yet recorded` / `All current results are NOT RUN`, while recorded evidence lives in `docs/engineering/TEST_EVIDENCE.md` (`ML-X-07` remains `NOT RUN` pending Prompts `70`/`71`). | Have a human maintainer add the proposed 1-line link from `TESTING_STRATEGY.md` to `TEST_EVIDENCE.md` and complete `ML-X-07` in `70`/`71`. |
| `IND-05` | **Note** | `tests/e2e/journeys-52.test.tsx:1-310`, `tests/integration/a11y-axe-56.test.tsx:1-360` | Automated E2E and a11y suites exercise real React screens, real Next.js Route Handlers, and real PostgreSQL 16 (`PGlite`) in a Node + `happy-dom` bridge rather than a real browser engine (no Chromium binary installed in sandbox). | Run a manual real-browser walkthrough (including 320px/200% zoom visual check and keyboard/assistive pass) during `70-deployment-staging` before M3 sign-off. |

---

## 3. Test Quality Assessment by Case ID

- **`ML-F1-P / ML-F1-F`..`ML-F4-P / ML-F4-F` & `ML-X-01..ML-X-06`:** Zero `.skip`/`.only`/`.todo`, zero snapshot-everything tests, and zero mocked units-under-test; integration, security, concurrency, and journey suites execute real SQL migrations, triggers, Argon2id sessions, and route handlers against PostgreSQL 16 (`PGlite`).
- **`ML-X-07`:** Honest `NOT RUN` in `docs/engineering/TEST_EVIDENCE.md` — staging smoke (`70`) and backup/restore drill (`71`) must run before M3.

---

## 4. Checked and Found Fine

- Clean layered module boundaries (`src/lib` → `src/domain` → `src/app/api` → `src/components`) with zero circular imports, zero ORMs, zero `any` casts, and zero non-null assertions.
- Reversible SQL migrations (`0001_initial`, `0002_perf_indexes`) with composite `(business_id, id)` foreign keys and `BEFORE UPDATE OR DELETE` append-only triggers on `task_assignments`, `task_events`, and `audit_entries`.
- Synthetic-only seed fixtures (`@example.test`, `*Synthetic*`) with zero real customer data anywhere in the repository.
