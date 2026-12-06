# PROGRESS · MeetingLog

Build agents update this file at the end of every stage. Statuses: `NOT STARTED`, `IN PROGRESS`, `DONE`, `BLOCKED`. Case status: `NOT RUN`, `PASS`, `FAIL` (only with a recorded run in `docs/engineering/TEST_EVIDENCE.md`).

## Prompts

| Prompt | Status | Commit / PR | Notes |
|---|---|---|---|
| 10-discovery-spec-lock | DONE | `99b60ef` | Spec lock ledger created in `_state/SPEC-LOCK.md` with conservative defaults (`OPEN` pending human owner sign-off) |
| 11-plan | DONE | `9f4149d` | Thin-slice architecture, dependency allow-list, and case mapping written in `_state/PLAN.md` |
| 12-scaffold | DONE | `881f03b` | Next.js 16.5.0 + TypeScript + Vitest + ESLint + Prettier scaffolded; env validation, `.env.example`, `.cursorignore`, `AGENTS.md`, README commands green |
| 13-ci-guardrails | DONE | `70320b6` | SHA-pinned GitHub Actions CI, `CODEOWNERS`, PR template, and tested secret/bidi/test-integrity/protected-file/commit guardrails added |
| 14-data-model | DONE | `6e8b9a6` | PostgreSQL schema, composite team FKs, append-only triggers, reversible migrations, and two-team synthetic seed added |
| 15-auth-permissions | DONE | `ce0aad8` | Argon2id sessions, rotation, CSRF, login rate limit, `can()` role policy, guard, provisioning script, and `ML-X-02`/`ML-X-05` tests added |
| 16-cross-cutting-foundations | DONE | `0e2ffa3` | Redacting JSON logger, error envelope, security headers, `/api/health/{live,ready}`, `assertVersion`, `withIdempotencyKey`, `recordAudit`, and denial audit wiring added |
| 20-feature-F1 | DONE | `041c0c2` | Golden-example typed call records domain, routes, UI (`CallsScreen`, `CallDetailScreen`, `LoginForm`, `AppShell`), and `ML-F1-P/F` tests added |
| 21-feature-F2 | DONE | `c2da6d1` | Linked tasks domain, assignment/event history, `Asia/Kolkata` overdue projection, routes, `CallDetailScreen` task UI, and `ML-F2-P/F` tests added |
| 22-feature-F3 | DONE | `f869e0d` | Pure board transition & ordering module, `TaskEvent` writes, board read model, move/approve/reopen routes, keyboard-accessible `BoardScreen`, and `ML-F3-P/F` + `ML-X-01` tests added |
| 23-feature-F4 | DONE | `978e59f` | Formula-safe RFC 4180 CSV encoder, allow-listed `ExportBatch` domain & idempotency, storage interface, export/download routes, `ExportsScreen`, and `ML-F4-P/F` + `ML-X-04` tests added |
| 24-audit-history-soft-delete | DONE | `0cc9526` | Versioned soft-delete/restore for calls & tasks (`ACTIVE_TASKS_EXIST`, `STALE_CALL`), scoped history read model & `HistoryScreen`, and `ML-X-01`/`ML-X-06` tests added |
| 33-files-and-storage | DONE | `7ddaa98` | `PrivateFilesystemExportStorage` (`0700`/`0600`, path traversal & timeout guards), opaque key generator, `private, no-store` download headers, and no-upload assertion tests added |
| 35-background-work | DONE | `bdd8320` | Restricted `createServiceActor`, `computeRetentionCutoff`, dry-run-by-default `runRetentionPurge` + `scripts/retention-purge.ts`, and `ML-X-05`/`ML-X-06` tests added |
| 38-ui-states-and-a11y | DONE | `87b73ba` | Consistent loading/empty/error/permission-denied states across all screens, skip-link, `ML-02` human status labels, ≥24px targets, zero-2D-scroll 320px/200%-zoom board reflow, and RTL/user-event tests |
| 39-privacy-consent-retention | DONE | `ce8f152` | `_state/DATA-INVENTORY.md` technical draft, team-scoped dry-run-by-default contact correction & hard-erase hooks/scripts, and end-to-end log/error/URL redaction tests (`ML-X-06`) |
| 50-unit-test-gap-pass | DONE | `281fcc7` | Added `tests/unit/domain-gap-pass-50.test.ts` covering 100% of pure policy, transition, CSV escaping, validator, soft-delete rule, version, ID, and redaction branches (`86.38%` stmts / `77.60%` branches) |
| 51-integration-tests | DONE | `c94c470` | Added `tests/integration/core-flows-51.test.ts` & `tests/helpers/synthetic-builders.ts` covering full F1–F5 lifecycle, direct-ID role denial matrix, 401/403/404/409/422/429 envelopes, pagination caps, and DB transaction rollback atomicity |
| 52-e2e-acceptance | DONE | `d926102` | Added `tests/e2e/journeys-52.test.tsx`, `tests/helpers/in-process-http-bridge.ts`, and `tests/helpers/node-dom-setup.ts`; J1 & J2 passed 3 consecutive runs with zero flakiness |
| 53-negative-security-privacy-tests | DONE | `b0d998f` | Added spec-derived `tests/security/negative-security-privacy-53.test.ts` covering role-vs-forbidden-action matrix across all routes, cross-team & IDOR, mass assignment, stale writes, SQL/XSS/CSV injection, session rotation/CSRF/rate-limit/headers, and zero PII/note leakage |
| 54-concurrency-idempotency-resilience | DONE | `ac37a30` | Added `tests/helpers/concurrency-barrier.ts` & `tests/integration/concurrency-idempotency-54.test.tsx`; 50-iteration barrier-synchronized board moves, call/task edits, reassignments, double-submit, export replay/retry, mid-tx rollback, and tie-order verified across 3 consecutive runs |
| 55-test-evidence-register | DONE | `7791940` | Recorded fresh `npm run test:coverage` (`30/30` suites, `94/94` tests, `89.51%` Stmts / `80.40%` Branch), a11y, and perf evidence in `docs/engineering/TEST_EVIDENCE.md` (`ML-X-07` kept `NOT RUN` pending `70`/`71`) |
| 56-accessibility-and-responsive-checks | DONE | `be258ce` | Added `tests/integration/a11y-axe-56.test.tsx` (`axe-core` across all screens/states + keyboard-only J1 + contrast/reflow checks), fixed `--border` contrast (`#94a3b8` -> `#64748b`, `4.76:1`), and recorded `_state/A11Y-RESULTS.md` |
| 57-performance-smoke | DONE | `b0b7782` | Added `scripts/seed-volume.ts` (8 users, 2,000 calls, 6,000 tasks, 200 exports), `db/migrations/0002_perf_indexes.{up,down}.sql`, `team_lead` history query optimization, `tests/integration/perf-smoke-57.test.ts` (latency + O(1) N+1 guards + `EXPLAIN ANALYZE`), and `_state/PERF-RESULTS.md` |
| 60-self-review-and-human-pass | DONE | `9c2f286` | Audited full branch diff against `01-AGENT-RULES.md`, `02-STANDARDS.md`, `PLAN.md`, and `SCOPE.md`; replaced 3 non-null assertions in `CallDetailScreen.tsx` and `admin-privacy.ts` with narrowed locals |
| 61-security-review | DONE | `e84b199` | Completed read-only ASVS security review (`0` critical, `0` high, `2` medium, `2` low) in `_state/SECURITY-REVIEW.md` |
| 62-independent-review | DONE | `6e1af71` | Completed read-only independent review against `PILOT_SPEC.md`, `PRD.md`, `SCOPE.md`, `ARCHITECTURE.md`, and `ADR-001..004` in `_state/INDEPENDENT-REVIEW.md` |
| 63-supply-chain-and-license-audit | DONE | `994d553` | Verified all 25 direct deps on `registry.npmjs.org`, `551/551` `sha512` lockfile digests, `0` `npm audit` vulns, SHA-pinned CI actions, and SPDX tree summary in `_state/DEPENDENCY-AUDIT.md` |
| 70-deployment-staging | DONE | `e43e62b` | Added `docs/operations/STAGING-RUNBOOK.md`, `scripts/staging-smoke.ts`, zero-warning `next build`, and production-build HTTP smoke report in `_state/STAGING-SMOKE.md` (external client HTTPS host `NOT RUN` pending `ML-06`) |
| 71-backup-restore-runbook | DONE | `7869925` | Added `scripts/backup.ts` (`AES-256-GCM`), `scripts/restore.ts` (isolated target guard), `tests/integration/backup-restore-71.test.ts`, `docs/operations/RUNBOOK.md`, and `_state/RESTORE-DRILL.md` |
| 72-handover-docs | DONE | `76d1c4e` | Added `docs/handover/{AS-BUILT,DATA-INVENTORY,SECRETS-AND-ROTATION,LIMITATIONS,DEPENDENCIES}.md` and `CHANGELOG.md` (`v0.1.0`) without modifying `HANDOVER.md` |
| 73-release-gate-audit | DONE | pending-commit | Completed read-only M1/M2/M3 release-gate audit in `_state/RELEASE-GATE.md` (`0` Critical/High, `14/15` automated `TEST_EVIDENCE` cases `PASS`, `ML-X-07` local `PASS` / external client host `NOT RUN`, `ML-01..ML-07` & counsel items gated for human sign-off) |
| 90-bugfix, 91-change-request, 92-resume-context, 93-dependency-update | NOT STARTED | | utilities, run when needed |

Skipped by design: 30 (no integration contract), 32 (no payments), 34 (no LLM), 36 (no realtime).

## Acceptance cases

`ML-F*` IDs come from `docs/engineering/TESTING_STRATEGY.md`. `ML-X-*` are derived IDs for its "State, permission and audit checks" and "Security and operational checks" bullets.

| Case | Owning prompt | Level | Also proven in | Status |
|---|---|---|---|---|
| ML-F1-P | 20 | unit + integration | 52 | NOT RUN |
| ML-F1-F | 20 | unit + integration | 53 | NOT RUN |
| ML-F2-P | 21 | unit + integration | 52 | NOT RUN |
| ML-F2-F | 21 | unit + integration | 53 | NOT RUN |
| ML-F3-P | 22 | unit + integration | 52 | NOT RUN |
| ML-F3-F | 22 | unit + integration | 53, 54 | NOT RUN |
| ML-F4-P | 23 | unit + integration | 52 | NOT RUN |
| ML-F4-F | 23 | unit + integration | 33, 53 | NOT RUN |
| ML-X-01 transitions, reopen, delete/restore, export failure | 22, 23, 24 | unit + integration | 50, 51 | NOT RUN |
| ML-X-02 rep vs owner vs lead on direct IDs, assignment, columns, export | 15 | unit + integration | 52, 53 | NOT RUN |
| ML-X-03 concurrent board moves and edits | 54 | integration | 22 | NOT RUN |
| ML-X-04 CSV filter, columns, order, escaping, idempotent re-export | 23 | unit + integration | 54 | NOT RUN |
| ML-X-05 anonymous/cross-team denied; worker cannot approve/reassign/delete | 15 | integration | 53 | NOT RUN |
| ML-X-06 no call/task data in logs or URLs; audit and retention | 16, 24 | unit + integration | 39, 53 | NOT RUN |
| ML-X-07 staging smoke, restore, representative verification | 70, 71 | manual | 55 | NOT RUN |

E2E journeys (prompt 52): J1 rep records call, creates task, moves, approves, exports. J2 task owner sees only assigned work and cannot export.

## Decisions and deviations

(empty — add ADR links and dated notes here)
