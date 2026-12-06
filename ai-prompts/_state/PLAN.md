# PLAN — MeetingLog Thin-Slice Implementation Plan

Status: **Baseline technical plan derived from `docs/` and `_state/SPEC-LOCK.md` conservative defaults.**

---

## 1. Technical Decisions and Approved Dependency Allow-List

Version policy: **look up current stable / LTS versions from `registry.npmjs.org` at `12-scaffold` time and pin exact versions in `package.json` and `package-lock.json`**. Later prompts may not add dependencies outside this table without stopping for human approval.

### 1.1 Architectural Choices

- **Language (`ASSUMPTION` — `STK-01`):** TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: false`) on Node.js 22 LTS.
- **Framework (`ADR-001`):** Next.js App Router full-stack single application serving both React UI screens and server-side `/api/*` route handlers.
- **Database & Migrations (`ADR-002`, `ASSUMPTION` — `STK-02`):** Parameterised SQL over PostgreSQL using `pg` (`node-postgres`) for `postgresql://` connections (CI, staging, production) and `@electric-sql/pglite` (embedded PostgreSQL 16 engine) for disposable local/test `pglite://` databases, paired with reversible `.up.sql` / `.down.sql` migrations in `db/migrations/` and append-only PL/pgSQL triggers on `task_assignments`, `task_events`, and `audit_entries`. Chosen over binary-downloading ORMs to avoid `postinstall` hooks (`02-STANDARDS.md §S2`).
- **Authentication & Sessions (`ADR-003`, `ASSUMPTION` — `STK-03`):** Server-side PostgreSQL `sessions` table + `@node-rs/argon2` (`Argon2id`) password hashing + Node `node:crypto` CSPRNG tokens (stored SHA-256 hashed), session rotation on login, `HttpOnly; SameSite=Lax; Secure` cookies, synchroniser CSRF token header (`x-csrf-token`) on mutations, and server-side login rate limiting.
- **Validation (`02-STANDARDS.md §S1, §S6`):** `zod` allow-list schemas shared by server handlers and UI validation.
- **CSV Encoder (`ADR-004`):** Standard-library TypeScript module (`src/domain/export/csv.ts`) implementing RFC 4180 quoting and spreadsheet-formula neutralisation (`'` prefix for `=`, `+`, `-`, `@`, `\t`, `\r`). Zero external CSV dependency.
- **Private Export Storage (`ASSUMPTION` — `STK-04`):** Server-side private directory (`EXPORT_STORAGE_DIR`) using Node `node:fs/promises` behind an injected `ExportStorage` interface, with environment-prefixed server-generated keys and authenticated download route `/api/exports/[id]/download`.

### 1.2 Complete Dependency Allow-List

| Package | Category | Registry Link | Licence | Justification (1 line) | Status |
|---|---|---|---|---|---|
| `next` | Runtime | `https://www.npmjs.com/package/next` | MIT | Full-stack React + route-handler web framework mandated by `ADR-001` (look up current stable at scaffold). | `ADR-001` |
| `react` | Runtime | `https://www.npmjs.com/package/react` | MIT | Core UI rendering library required by Next.js (look up current stable at scaffold). | `ADR-001` |
| `react-dom` | Runtime | `https://www.npmjs.com/package/react-dom` | MIT | DOM rendering companion required by Next.js (look up current stable at scaffold). | `ADR-001` |
| `pg` | Runtime | `https://www.npmjs.com/package/pg` | MIT | Standard parameterised PostgreSQL client for `ADR-002` (look up current stable at scaffold). | `ASSUMPTION` |
| `@electric-sql/pglite` | Runtime | `https://www.npmjs.com/package/@electric-sql/pglite` | Apache-2.0 | Embedded real PostgreSQL 16 engine for disposable local/test/sandbox `pglite://` databases without external daemons (look up current stable at scaffold). | `ASSUMPTION` |
| `zod` | Runtime | `https://www.npmjs.com/package/zod` | MIT | Allow-list input and environment schema validation per `02-STANDARDS.md §S1/§S5` (look up current stable at scaffold). | `ASSUMPTION` |
| `@node-rs/argon2` | Runtime | `https://www.npmjs.com/package/@node-rs/argon2` | MIT | Prebuilt N-API Argon2id password hashing with no `postinstall` script per `02-STANDARDS.md §S1/§S2` (look up current stable at scaffold). | `ASSUMPTION` |
| `typescript` | Dev | `https://www.npmjs.com/package/typescript` | Apache-2.0 | Strict static type checking across server and UI code (look up current stable compatible with `eslint-config-next` at scaffold). | `ASSUMPTION` |
| `@types/node` | Dev | `https://www.npmjs.com/package/@types/node` | MIT | TypeScript definitions for Node.js 22 LTS built-in modules (look up current stable at scaffold). | `ASSUMPTION` |
| `@types/react` | Dev | `https://www.npmjs.com/package/@types/react` | MIT | TypeScript definitions for React (look up current stable at scaffold). | `ASSUMPTION` |
| `@types/react-dom` | Dev | `https://www.npmjs.com/package/@types/react-dom` | MIT | TypeScript definitions for React DOM (look up current stable at scaffold). | `ASSUMPTION` |
| `@types/pg` | Dev | `https://www.npmjs.com/package/@types/pg` | MIT | TypeScript definitions for `pg` PostgreSQL driver (look up current stable at scaffold). | `ASSUMPTION` |
| `eslint` | Dev | `https://www.npmjs.com/package/eslint` | MIT | Static code linting (look up current stable compatible with `eslint-config-next` at scaffold). | `ASSUMPTION` |
| `eslint-config-next` | Dev | `https://www.npmjs.com/package/eslint-config-next` | MIT | Next.js and React accessibility/correctness ESLint ruleset (look up current stable at scaffold). | `ASSUMPTION` |
| `prettier` | Dev | `https://www.npmjs.com/package/prettier` | MIT | Deterministic code formatting enforced in CI (look up current stable at scaffold). | `ASSUMPTION` |
| `vitest` | Dev | `https://www.npmjs.com/package/vitest` | MIT | Deterministic runner for unit, integration, security, concurrency, and E2E journey suites (look up current stable at scaffold). | `ASSUMPTION` |
| `@vitest/coverage-v8` | Dev | `https://www.npmjs.com/package/@vitest/coverage-v8` | MIT | V8 branch/line coverage reporting for `50-unit-test-gap-pass` (look up current stable matching `vitest` at scaffold). | `ASSUMPTION` |
| `happy-dom` | Dev | `https://www.npmjs.com/package/happy-dom` | MIT | Lightweight DOM environment for React UI, accessibility, and full-stack journey tests (look up current stable at scaffold). | `ASSUMPTION` |
| `@testing-library/react` | Dev | `https://www.npmjs.com/package/@testing-library/react` | MIT | Component and screen testing via accessible roles and labels (look up current stable at scaffold). | `ASSUMPTION` |
| `@testing-library/dom` | Dev | `https://www.npmjs.com/package/@testing-library/dom` | MIT | Accessible DOM query primitives paired with `@testing-library/react` (look up current stable at scaffold). | `ASSUMPTION` |
| `@testing-library/user-event` | Dev | `https://www.npmjs.com/package/@testing-library/user-event` | MIT | Realistic keyboard and pointer interaction simulation for `38`, `52`, and `56` (look up current stable at scaffold). | `ASSUMPTION` |
| `@testing-library/jest-dom` | Dev | `https://www.npmjs.com/package/@testing-library/jest-dom` | MIT | Semantic DOM matchers for Vitest UI/E2E assertions (look up current stable at scaffold). | `ASSUMPTION` |
| `axe-core` | Dev | `https://www.npmjs.com/package/axe-core` | MPL-2.0 | Automated WCAG 2.2 AA accessibility rule engine for `56-accessibility-and-responsive-checks` (dev-only; look up current stable at scaffold). | `ASSUMPTION` |
| `fast-check` | Dev | `https://www.npmjs.com/package/fast-check` | MIT | Property-based testing for task transition invariants and CSV formula escaping (look up current stable at scaffold). | `ASSUMPTION` |
| `tsx` | Dev | `https://www.npmjs.com/package/tsx` | MIT | CLI execution of TypeScript migration, seed, provisioning, retention, privacy, smoke, and backup/restore scripts (look up current stable at scaffold). | `ASSUMPTION` |

---

## 2. Repository Directory Layout

```text
db/
  migrations/
    0001_initial.up.sql
    0001_initial.down.sql
scripts/
  check-commits.mjs
  check-invisible-chars.mjs
  check-protected-files.mjs
  check-secrets.mjs
  check-test-integrity.mjs
  migrate.ts
  seed.ts
  seed-volume.ts
  provision.ts
  retention-purge.ts
  privacy-correct.ts
  privacy-erase.ts
  backup.ts
  restore.ts
  staging-smoke.ts
src/
  lib/
    env.ts
    db.ts
    clock.ts
    id.ts
    logger.ts
    errors.ts
    http.ts
    version.ts
    idempotency.ts
    rate-limit.ts
  domain/
    access/
      types.ts
      policy.ts
      session.ts
      guard.ts
      service-actor.ts
    audit/
      record-audit.ts
      history.ts
    calls/
      types.ts
      validators.ts
      repository.ts
      service.ts
    tasks/
      types.ts
      validators.ts
      overdue.ts
      repository.ts
      service.ts
    board/
      transitions.ts
      ordering.ts
      service.ts
    export/
      csv.ts
      filter.ts
      storage.ts
      fs-storage.ts
      service.ts
  components/
    AppShell.tsx
    StateViews.tsx
    LiveRegion.tsx
    LoginForm.tsx
    CallsScreen.tsx
    CallDetailScreen.tsx
    BoardScreen.tsx
    ExportsScreen.tsx
    HistoryScreen.tsx
  app/
    layout.tsx
    globals.css
    page.tsx
    login/page.tsx
    calls/page.tsx
    calls/[id]/page.tsx
    board/page.tsx
    exports/page.tsx
    history/page.tsx
    api/
      health/live/route.ts
      health/ready/route.ts
      auth/login/route.ts
      auth/logout/route.ts
      auth/session/route.ts
      team/members/route.ts
      calls/route.ts
      calls/[id]/route.ts
      calls/[id]/delete/route.ts
      calls/[id]/restore/route.ts
      tasks/route.ts
      tasks/[id]/route.ts
      tasks/[id]/reassign/route.ts
      tasks/[id]/delete/route.ts
      tasks/[id]/restore/route.ts
      board/route.ts
      board/move/route.ts
      board/approve/route.ts
      board/reopen/route.ts
      exports/route.ts
      exports/[id]/download/route.ts
      history/route.ts
tests/
  helpers/
    test-db.ts
    fixtures.ts
    fake-storage.ts
  unit/
  integration/
  e2e/
  security/
  concurrency/
  a11y/
```

---

## 3. Cross-Cutting Conventions

1. **Single Error Envelope (`02-STANDARDS.md §S6`):**
   Every non-2xx JSON response returns `{ error: { code: string, message: string, requestId: string, details?: Record<string, string[]> } }` with status codes:
   - `401 UNAUTHENTICATED` — missing/expired/revoked session
   - `403 FORBIDDEN` — authenticated user lacks role/ownership permission within their team, or invalid/missing CSRF token (`CSRF_INVALID`), or worker forbidden action
   - `404 NOT_FOUND` — resource does not exist **or belongs to another `businessId`** (consistent **404-for-cross-team** policy to prevent cross-team ID enumeration; denied cross-team access still writes a content-free `AuditEntry` with outcome `denied`)
   - `409 CONFLICT` — stale `version` (`STALE_VERSION`), stale/deleted parent call (`STALE_CALL`), idempotency key payload mismatch (`IDEMPOTENCY_CONFLICT`), or soft-delete/restore invariant conflict (`ACTIVE_TASKS_EXIST`, `CALL_DELETED`)
   - `422 VALIDATION_ERROR` — schema validation or illegal state transition (`INVALID_TRANSITION`)
   - `429 RATE_LIMITED` — login or export rate limit exceeded
   - `500 INTERNAL_ERROR` — generic message with `requestId` only; never stack traces, SQL, or customer text
2. **Health Check Paths (`STK-05`):**
   - `GET /api/health/live` → `200 { status: "ok" }`
   - `GET /api/health/ready` → checks PostgreSQL `SELECT 1` with timeout; returns `200 { status: "ready" }` or `503` envelope
3. **Configuration Source (`GAP-06`, `02-STANDARDS.md §S5`):**
   - Board columns and allowed status transitions live in PostgreSQL `board_columns` (team-scoped).
   - Operational knobs (`APP_ORIGIN`, `DATABASE_URL`, `SESSION_SECRET`, `CALL_TIME_ZONE`, `CALL_RETENTION_DAYS`, `EXPORT_STORAGE_DIR`, `EXPORT_ENV_PREFIX`, `EXPORT_RETENTION_DAYS`, `BACKUP_RETENTION_DAYS`, `CSV_FORMULA_ESCAPE`, `LOG_LEVEL`) are validated at startup in `src/lib/env.ts`.
4. **Determinism Injection Points (`02-STANDARDS.md §S7`):**
   - `Clock` (`now(): Date`, defaulting to `systemClock`) and `IdGenerator` (`newId(prefix?: string): string`, defaulting to CSPRNG opaque IDs) are accepted by domain services and test harnesses so every timestamp, cutoff, overdue calculation, and ID is deterministic under test.

---

## 4. Thin Vertical Slices and Case Traceability

| Slice & Prompt | Files Produced | Starting Failing Test(s) | Case IDs Mapped | Open-Decision Gates | Done Checks |
|---|---|---|---|---|---|
| **F0 — Scaffold, CI, DB, Auth & Foundations (`12`–`16`)** | Tooling, `.github/workflows/ci.yml`, `scripts/check-*.mjs`, `db/migrations/0001_initial.*`, `src/lib/*`, `src/domain/access/*`, `src/domain/audit/record-audit.ts`, health routes, auth routes, `scripts/provision.ts`, `scripts/seed.ts` | Missing `DATABASE_URL` rejected; CI bidi/skip/protected-file scans fail on bad input; DB composite FK/append-only triggers reject bad writes; `can()` role matrix; anonymous 401 & cross-team 404; logger redaction; `assertVersion` & `withIdempotencyKey` | `ML-X-02`, `ML-X-05`, `ML-X-06` (foundational) | `ML-01`..`ML-05`, `STK-01`..`STK-06` | Format, lint, typecheck, unit+DB+auth tests, build, `npm audit`, reversible migration up/down |
| **S1 — F1 Typed Call Records (`20`, Golden Example)** | `src/domain/calls/*`, `src/app/api/calls/**`, `src/components/CallsScreen.tsx`, `src/app/calls/**`, unit + integration tests | Validator rejects missing fields/oversize notes/invalid TZ; `ML-F1-P` rep creates & lists call with version; `ML-F1-F` stale version 409, owner/anon/cross-team denied, no audio/transcript field | `ML-F1-P`, `ML-F1-F` | `ML-01`, `ML-03`, `ML-05` | Unit + real-DB integration green; audit written without content; golden example established |
| **S2 — F2 Tasks with Owner & Due Date (`21`)** | `src/domain/tasks/*`, `src/app/api/tasks/**`, `src/components/CallDetailScreen.tsx`, unit + integration tests | Validator rejects cross-team owner/bad status; overdue projection with fixed clock; `ML-F2-P` creates linked task + `TaskAssignment`; `ML-F2-F` stale call 409, owner cannot reassign/edit others | `ML-F2-P`, `ML-F2-F` | `ML-02`, `ML-03` | Unit + integration green; non-colour overdue badge; assignment audited |
| **S3 — F3 Internal Board & State Machine (`22`)** | `src/domain/board/*`, `src/app/api/board/**`, `src/components/BoardScreen.tsx`, `src/app/board/page.tsx`, unit + integration tests | Exhaustive legal/illegal transitions + reopen-without-reason rejected; `ML-F3-P` move/approve increments version + writes `TaskEvent` + deterministic order; `ML-F3-F` invalid transition/stale version/unassigned owner denied | `ML-F3-P`, `ML-F3-F`, `ML-X-01` (transitions) | `ML-02`, `ML-03`, `ML-05` | Atomic transaction for task+event+audit; keyboard non-drag move control |
| **S4 — F4 Approved-Task CSV Export (`23`)** | `src/domain/export/{csv,filter,storage,service}.ts`, `src/app/api/exports/route.ts`, `src/components/ExportsScreen.tsx`, `src/app/exports/page.tsx`, unit + integration tests | Formula escaping (`=+-@\t\r`), RFC 4180 quotes/newlines, column allow-list; `ML-F4-P` approved CSV; `ML-F4-F` empty state, store failure retryable without task mutation, owner/anon/cross-team denied; `ML-X-04` idempotency replay & 409 conflict | `ML-F4-P`, `ML-F4-F`, `ML-X-04`, `ML-X-01` (export failure) | `ML-03`, `ML-04`, `ML-05` | Synchronous CSV, zero task mutation, idempotent by `exportId` |
| **S5 — Audit, History, Soft Delete & Restore (`24`)** | Delete/restore handlers for calls & tasks, `src/domain/audit/history.ts`, `src/app/api/history/route.ts`, `src/components/HistoryScreen.tsx`, `src/app/history/page.tsx`, tests | Delete removes from board/export; call with active tasks returns 409; restore with deleted call returns 409; role-scoped history visibility; content-free audit check | `ML-X-01` (delete/restore), `ML-X-06`, `ML-X-04` (deleted excluded) | `ML-03`, `ML-05` | Append-only tables intact; deleted excluded from active views & exports |
| **S6 — Private Export Storage & Download (`33`)** | `src/domain/export/fs-storage.ts`, `src/app/api/exports/[id]/download/route.ts`, upload-absence test | Key generator blocks traversal/user input; authenticated download returns `attachment`, `nosniff`, `no-store`; owner/anon/cross-team denied; no upload route exists | `ML-F4-P`, `ML-F4-F` | `ML-04`, `ML-06`, `STK-04` | Private disk store with `deleteByKey` hook |
| **S7 — Retention Purge & Service Actor (`35`)** | `src/domain/access/service-actor.ts`, `scripts/retention-purge.ts`, unit + integration tests | Service actor denied approve/reassign/delete; dry-run changes nothing; `--apply` purges only expired team records/files and logs content-free audit | `ML-X-05`, `ML-X-06` | `ML-01`, `ML-04`, `ML-05`, `ML-06` | Dry-run default; no daemon or queue |
| **S8 — UI States & Accessibility Sweep (`38`)** | `src/components/StateViews.tsx`, `src/components/LiveRegion.tsx`, screen refinements, UI state tests | Every screen renders loading/empty/error/permission-denied; live region announces save/move/conflict/export error; keyboard board control & 320px stack | Supports `ML-F1-F`..`ML-F4-F` UI states | `ML-02` | WCAG 2.2 AA semantics, 24×24px targets, paste-enabled login |
| **S9 — Privacy Hooks, Inventory & Erasure (`39`)** | `_state/DATA-INVENTORY.md`, `scripts/privacy-correct.ts`, `scripts/privacy-erase.ts`, E2E redaction tests | Log/error/URL capture across all flows contains zero call/task text; dry-run default erase scrubs targeted contact text while keeping content-free audit | `ML-X-06` | `ML-01`, `ML-05`, `ML-06` | Technical hooks only; no contact consent UI or compliance claim |
| **Verification, Review & Ship (`50`–`73`)** | `tests/{unit,integration,e2e,security,concurrency,a11y}/*`, `scripts/{seed-volume,staging-smoke,backup,restore}.ts`, `docs/engineering/TEST_EVIDENCE.md`, `docs/operations/{STAGING-RUNBOOK,RUNBOOK}.md`, `docs/handover/{AS-BUILT,DATA-INVENTORY,SECRETS-AND-ROTATION,LIMITATIONS,DEPENDENCIES}.md`, `CHANGELOG.md`, `_state/{A11Y-RESULTS,PERF-RESULTS,SECURITY-REVIEW,INDEPENDENT-REVIEW,DEPENDENCY-AUDIT,STAGING-SMOKE,RESTORE-DRILL,RELEASE-GATE}.md` | Gap unit/property tests (`50`), cross-feature & atomicity (`51`), E2E journeys J1 & J2 (`52`), doc-driven negative security (`53`), 50-iter concurrency races (`54`), axe checks (`56`), EXPLAIN & p95 load (`57`), backup/restore test (`71`) | `ML-F1-P/F`..`ML-F4-P/F`, `ML-X-01`..`ML-X-07` (all 15 cases) | `ML-06`, `ML-07` | Full evidence register, staging smoke, isolated restore drill, handover pack, release gate audit |

---

## 5. Risks and Stop Points

1. **Note/Label Leakage Risk:** Free-text customer fields (`notes`, `contactLabel`, `participants`, `outcome`, `title`, CSV payload) could accidentally enter error messages, audit rows, or JSON logs. Mitigated by deep key-redaction in `src/lib/logger.ts`, DB column restrictions on `audit_entries`, and automated log-capture assertions (`16`, `39`, `53`).
2. **Silent Concurrent Overwrite Risk:** Simultaneous board moves or call/task edits without atomic version predicates (`WHERE id = $1 AND business_id = $2 AND version = $3`) could lose updates. Mitigated by transactional `UPDATE ... WHERE version = $expected RETURNING *` returning `409 STALE_VERSION` when 0 rows match, proven with 50-iteration race tests (`54`).
3. **Spreadsheet Formula Injection Risk:** Untrusted call/task text exported to CSV could execute formulas in Excel/Sheets. Mitigated by mandatory `'` prefixing for `=`, `+`, `-`, `@`, `\t`, `\r` in `src/domain/export/csv.ts` plus property-based and E2E J1 assertions (`23`, `50`, `52`, `53`).
4. **Hard Stop Points:** Stop immediately if any requirement requests audio/recording upload, transcription, CRM/telephony sync, external notifications, public/guest links, unapproved dependencies, real customer data in fixtures, or marking commercial/acceptance items (`ML-06` signatory, `ML-07` payment/contract) as completed without human sign-off.
