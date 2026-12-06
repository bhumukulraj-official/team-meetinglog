# As-Built Technical Reference — MeetingLog (`v0.1.0`)

- **Truthful status (`docs/handover/HANDOVER.md`):** Proposed MeetingLog typed-call/task-board pilot for one team (`v0.1.0`). No production deployment, client acceptance, source transfer, or payment is claimed here.
- **Architecture (`ADR-001`..`ADR-004`):** Single Next.js `16.5.0` App Router full-stack TypeScript application (`Node.js >= 22.0.0`) backed by PostgreSQL 16 (`pg@8.23.1` for `postgresql://` and `@electric-sql/pglite@0.6.1` for local/test `pglite://`) and private filesystem CSV storage (`EXPORT_STORAGE_DIR`).

---

## 1. Layered Code Modules

| Path | Responsibility |
|---|---|
| `src/lib/{env,db,clock,id,errors,rate-limit,http,logger,version,idempotency}.ts` | Startup env validation (`zod`), parameterised SQL adapter & transactions, structured redacting logger, security headers, optimistic version guard, and idempotency fingerprinting. |
| `src/domain/access/{types,policy,session,guard,service-actor}.ts` | Default-deny `can()` policy, Argon2id + SHA-256 server-side sessions (`ml_session`), `Origin` + `x-csrf-token` guard, and restricted `worker` service actor. |
| `src/domain/audit/record-audit.ts` | Append-only content-free `audit_entries` writer and denial audit hook (`wireDenialAudit()`). |
| `src/domain/calls/{types,validators,service}.ts` | **F1:** Typed call records (`call_recorded`), author/team scoping, pagination (`limit <= 50`), and optimistic `version` checks. |
| `src/domain/tasks/{types,validators,service}.ts` | **F2:** Call-linked follow-up tasks (`task_open`), IANA timezone overdue computation, `team_lead` reassignment, and append-only `task_assignments`. |
| `src/domain/board/{types,validators,transitions,service}.ts` | **F3:** Configured 3-column board (`Open`, `In Progress`, `Approved / Done`), transition state machine, mandatory reopen reason, deterministic `dueAt ASC, createdAt ASC, id ASC` ordering, and append-only `task_events`. |
| `src/domain/exports/{types,validators,csv,storage-interface,private-fs-storage,service}.ts` | **F4:** Synchronous approved-task CSV encoder (`=+-@\t\r` formula escaping), idempotency by `(business_id, idempotency_key)`, retryable `failed` state, and mode `0700`/`0600` private storage. |
| `src/domain/history/{types,validators,rules,service}.ts` | Soft delete (`deleted_at`), restore guards (`ACTIVE_TASKS_EXIST`, `STALE_CALL`), and role-scoped history summary. |
| `src/domain/{retention,privacy}/**` & `scripts/*.ts` | One-off CLI scripts for migrations, synthetic/volume seeding, member provisioning, dry-run retention purge, contact correction/hard-erase, staging smoke, and `AES-256-GCM` backup/restore. |
| `src/components/*.tsx` & `src/app/{login,calls,board,exports,history}/**` | Accessible React 19 UI screens with `LiveRegion` polite announcements, explicit keyboard board buttons (no drag-only interactions), and consistent loading/empty/error/permission-denied states. |

---

## 2. Database Schema as Migrated (`db/migrations/`)

Applied migrations: `0001_initial.{up,down}.sql`, `0002_perf_indexes.{up,down}.sql`.

| Table | Key Constraints & Triggers |
|---|---|
| `businesses` | `id` PK, `slug` UNIQUE |
| `users` | `id` PK, `UNIQUE (business_id, id)`, `UNIQUE (email)`, `role IN ('team_lead','rep','task_owner')`, `active BOOLEAN` |
| `sessions` | `id` PK, `token_hash` UNIQUE (SHA-256), `csrf_token`, `expires_at`, composite FK `(business_id, user_id)` |
| `board_columns` | `id` PK, `UNIQUE (business_id, position)`, `UNIQUE (business_id, status)`, `allowed_transitions TEXT[]` |
| `call_records` | `id` PK, `UNIQUE (business_id, id)`, composite FK `(business_id, author_id)`, `state = 'call_recorded'`, `version >= 1`, `deleted_at`, `purged_at` |
| `tasks` | `id` PK, `UNIQUE (business_id, id)`, composite FKs `(business_id, call_id)` & `(business_id, owner_id)`, `status IN ('task_open','in_progress','approved_or_done')`, `version >= 1`, `deleted_at`, `purged_at` |
| `task_assignments` | Append-only (`trg_task_assignments_append_only` `BEFORE UPDATE OR DELETE`), composite FKs to `tasks` and `users` |
| `task_events` | Append-only (`trg_task_events_append_only` `BEFORE UPDATE OR DELETE`), `action IN ('created','moved','approved','reopened','edited','deleted','restored')` |
| `export_batches` | `UNIQUE (business_id, idempotency_key)`, `UNIQUE (business_id, export_number)`, `status IN ('pending','completed','empty','failed')` |
| `audit_entries` | Append-only (`trg_audit_entries_append_only` `BEFORE UPDATE OR DELETE`), content-free `(id, business_id, actor, action, resource, outcome, timestamp)` |

---

## 3. Role & Permission Matrix as Implemented (`src/domain/access/policy.ts`)

All checks require `actor.active === true` and `actor.businessId === resource.businessId`; any unmatched action defaults to `false`.

| Action | `team_lead` | `rep` | `task_owner` | `worker` (service actor) | `anonymous` |
|---|---|---|---|---|---|
| `call:create` | Allow | Allow | Deny | Deny | Deny (`401`) |
| `call:read` | Allow (team) | Own call only (`GAP-03`) | Only if assigned active task on call | Allow (projection) | Deny (`401`) |
| `call:edit` / `call:delete` / `call:restore` | Allow (team) | Own call only | Deny | Deny | Deny (`401`) |
| `task:create` | Allow (team) | Own call only | Deny | Deny | Deny (`401`) |
| `task:read` | Allow (team) | Allow (team board/task) | Own assigned tasks only | Allow (projection) | Deny (`401`) |
| `task:edit` | Allow (team) | Created-by or own-call tasks | Own assigned tasks (non-owner fields) | Deny | Deny (`401`) |
| `task:reassign` | Allow (team) | Deny (`ASSUMPTION ML-03`) | Deny | Deny | Deny (`401`) |
| `task:move` (`task_open → in_progress`) | Allow | Allow | Own assigned tasks only | Deny | Deny (`401`) |
| `task:approve` / `task:reopen` | Allow | Allow | Deny | Deny | Deny (`401`) |
| `task:delete` / `task:restore` | Allow (team) | Created-by or own-call tasks | Deny | Deny | Deny (`401`) |
| `board:read` | Allow (team) | Allow (team) | Allow (filtered to own tasks) | Allow | Deny (`401`) |
| `export:create` / `export:read` | Allow (team) | Allow (team) | Deny | Render only (`export:render`) | Deny (`401`) |
| `history:read` | Allow (team) | Scoped to own/permitted IDs | Scoped to own assigned `taskId`s | Deny | Deny (`401`) |

---

## 4. State Machine, Board Columns & CSV Export Rules

- **Lifecycle:** `call_recorded` → `task_open` (`Open`, col 1) → `in_progress` (`In Progress`, col 2) → `approved_or_done` (`Approved / Done`, col 3); `reopen` moves `approved_or_done` → `in_progress` and requires a non-empty `reason` (`<= 500` chars).
- **Deterministic board sort (`ML-02`):** `dueAt ASC, createdAt ASC, id ASC`.
- **Approved CSV filter & allow-listed columns (`ML-04`):** Exports only rows with `t.status = 'approved_or_done' AND t.deleted_at IS NULL AND c.deleted_at IS NULL` within `actor.businessId`. Allow-listed columns (`src/domain/exports/validators.ts`): `taskId`, `callId`, `contactLabel`, `taskTitle`, `taskNotes`, `ownerName`, `ownerEmail`, `dueAt`, `timeZone`, `status`, `approvedAt`. Formula neutralisation prefixes leading `=`, `+`, `-`, `@`, `\t`, `\r` with `'` when `CSV_FORMULA_ESCAPE=true`.

---

## 5. HTTP Endpoints & Verified Commands

- **Health probes:** `GET /api/health/live` (`200`), `GET /api/health/ready` (`200` when DB reachable, `503` when unreachable).
- **Auth:** `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/session`, `GET /api/team/members`.
- **Domain APIs:** `/api/calls`, `/api/calls/[id]`, `/api/calls/[id]/{tasks,delete,restore}`, `/api/tasks`, `/api/tasks/[id]`, `/api/tasks/[id]/{move,approve,reopen,delete,restore,events}`, `/api/board`, `/api/exports`, `/api/exports/[id]/download`, `/api/history`.
- **Verified CLI commands (`package.json`):** `npm ci`, `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:coverage`, `npm run test:a11y`, `npm run test:perf`, `npm run audit`, `npm run build`, `npm run start`, `npm run db:migrate`, `npm run db:migrate:down`, `npm run db:seed`, `npm run db:seed:volume`, `npm run db:backup`, `npm run db:restore`, `npm run smoke:staging`.

---

## 6. Documented Deviations & Conservative Resolutions vs Initial Proposal Docs

| Topic | Initial Doc Reference | As-Built Implementation | Governance Reference |
|---|---|---|---|
| Migration runner | `DEPLOYMENT.md` proposed `npx prisma migrate deploy` | Plain SQL migrations via `scripts/migrate.ts` (`pg` / `PGlite`) to avoid binary-downloading `postinstall` hooks (`02-STANDARDS.md §S2`) | `ADR-002`, `_state/PLAN.md §1.1` |
| Call `participants` column | Listed in `PILOT_SPEC.md §F1`, omitted in `ARCHITECTURE.md` entity tuple | Included as optional bounded `participants TEXT` (`<= 500` chars, redacted in logs) | `_state/SPEC-LOCK.md GAP-01` |
| Worker role | Listed in `PILOT_SPEC.md §2`; `ADR-001` specifies single-process synchronous runtime | Implemented as restricted in-process `createServiceActor(businessId)` denied `approve`, `reassign`, and `delete` | `ADR-001`, `_state/SPEC-LOCK.md GAP-05` |
| `task_owner` audit visibility | `ARCHITECTURE.md` lists `Team lead/Rep` on `AuditEntry` | `getScopedHistorySummary` includes `AuditEntry` rows matching `task:{id}` for the owner's own assigned tasks (`IND-02`) | Flagged in `_state/INDEPENDENT-REVIEW.md IND-02` for `ML-05` confirmation |
| Admin provisioning UI | Mentioned under `Team lead/admin` in `PILOT_SPEC.md §2`, excluded in `SCOPE.md` | Provided via audited one-off CLI scripts (`scripts/provision.ts`, `scripts/seed.ts`) | `_state/SPEC-LOCK.md GAP-10`, `02-STANDARDS.md §S5` |
