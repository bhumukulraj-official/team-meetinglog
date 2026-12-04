# 16 — Cross-cutting foundations · MeetingLog

**Stage:** Start
**Mode:** Plan then Agent  ·  **Fresh chat:** yes
**Run after:** `15-auth-permissions`; guard and policy exist. **Runs before every `20+` prompt.**
**Attach / @-reference:** `docs/architecture/ARCHITECTURE.md`, `docs/operations/DEPLOYMENT.md` (env, monitoring), `docs/engineering/TESTING_STRATEGY.md` (security checks), `01-AGENT-RULES.md`, `02-STANDARDS.md` (§S1, §S5, §S6), `_state/PLAN.md`
**Anchor:** none yet
**Gate:** none
**Human inputs needed:** none
**Produces:** env validation, structured logger with redaction, request ID, error envelope, health endpoints, security headers, validation helpers, version-guard and idempotency helpers, audit append helper, clock and ID sources, denial audit wiring. May touch the guard from `15`.

## Role
You are a senior Next.js engineer building the shared plumbing so that each feature stage does not reinvent it.

## Context
- All data is customer call content: logs, errors, URLs and audit rows must never contain `notes`, `contactLabel`, participants, task notes, CSV content, cookies or secrets (`ARCHITECTURE.md`, `TESTING_STRATEGY.md` security checks, case `ML-X-06`).
- Stale writes must return 409 and leave the record unchanged; export is idempotent by export ID (`ADR-004`).
- Audit records: actor, action, resource, timestamp, outcome. Needed for edits, assignments, board transitions, deletes/restores, exports and denied attempts.
- Time: injected clock and ID source so tests are deterministic (`02-STANDARDS.md §S7`).
- The docs supply no health path; choose liveness and readiness paths in `PLAN.md`.
- `DEPLOYMENT.md` monitoring watches call/task save errors, board conflicts, export failures; the logger must support those events without payloads.

## Task
Build: (1) env validation module extended for the variables `PLAN.md` kept, failing fast; (2) a JSON logger writing to stdout with level, timestamp, request ID and a redaction list (keys: `notes`, `contactLabel`, `participants`, `outcome`, `title`, `password`, `token`, `cookie`, `authorization`, `sessionSecret` and CSV body) that also scrubs nested objects; (3) request-ID middleware that echoes the ID in responses; (4) one error envelope (`code`, `message`, optional `details`) with typed errors: validation 422, unauthenticated 401, forbidden 403, not found 404, stale version or idempotency conflict 409, rate limit 429, and a generic 500 with no internals; (5) liveness and readiness endpoints (readiness checks the database); (6) security headers (HSTS, CSP, `X-Content-Type-Options`, `Referrer-Policy`, frame restrictions) and no CORS beyond `APP_ORIGIN`; (7) `assertVersion(current, expected)` returning a typed stale-version error; (8) `withIdempotencyKey` helper keyed on export ID that returns the original result on replay and a 409 when the same key arrives with a different request; (9) `recordAudit()` appending to `AuditEntry` in the caller's transaction; (10) `Clock` and `newId()` abstractions; (11) denied-attempt audit wired into the guard from `15`.

## Process
1. **Explore (read-only):** read attached docs, the scaffold, the guard and schema. Find existing error-handling style.
2. **Plan:** at most 6 bullets (modules, files, tests, risks). Stop on any ambiguity.
3. **Tests first:** failing unit tests: logger redacts nested `notes` and cookie values; env schema rejects a missing `DATABASE_URL`; error envelope maps each typed error to its status; `assertVersion` throws on stale; idempotent helper replays and conflicts; request ID present on response; readiness fails when the database is unreachable; a denied attempt creates an `AuditEntry` with no content. Show they fail for the right reason.
4. **Implement:** the smallest helpers that pass. Plain functions, no framework.
5. **Verify:** format, lint, typecheck, tests, `npm audit`.
6. **Self-review the diff:** remove unused options; list files outside Produces.

## Constraints
- Follow `01-AGENT-RULES.md`. Style recap: small functions, no abstraction for a single use, no global singletons that block tests.
- Standards for this stage: `02-STANDARDS.md §S1` (headers, logging events, no secrets or note content in logs, fail closed), `§S5` (stdout JSON logs, health endpoints, env validation), `§S6` (one error envelope, 409 on stale/idempotency, injected time and IDs).
- Do not build: a metrics or tracing stack, an alerting service, a queue, feature routes, or UI beyond what the error pages need.
- No new dependencies beyond `PLAN.md`.
- Never edit or weaken existing tests; add only.
- Never log request bodies. Treat headers like `cookie` and `authorization` as secrets.
- Protected files: only new tests and the guard module from `15`.

## Acceptance (done means)
- [ ] Redaction tests pass for note, label, participant, title and cookie keys (`ML-X-06`)
- [ ] Every typed error maps to its status in the single envelope; 500 leaks nothing
- [ ] `assertVersion` and the idempotency helper are unit tested, including replay and mismatch
- [ ] Liveness and readiness endpoints work; readiness reflects the database
- [ ] Security headers present on a sample response
- [ ] Denied attempt writes an audit row with no content
- [ ] Format, lint, typecheck, tests and audit pass
- [ ] `_state/PROGRESS.md` updated

## Failure budget
If the same check still fails after 3 focused attempts, or progress stalls, stop. Report what you tried, what you observed and your best hypothesis. Do not keep looping, weaken a test, widen scope or add a workaround.

## Output contract
Finish with a **verification report**: (1) files changed, (2) exact commands run and their results, (3) case IDs now covered (`ML-X-06` partial), (4) new dependencies (should be none), (5) assumptions made, (6) open questions, (7) human review focus: the redaction list, the CSP, the error mapping, the idempotency helper. Then propose a Conventional Commit message (`02-STANDARDS.md §S8`) such as `feat(core): add logging, errors, health and helpers`, and a PR description (summary, case IDs, test plan, security/privacy impact, AI-assistance record).

## Stop and ask if
A redaction rule conflicts with the audit requirement, a CSP rule breaks the framework in a way that needs `unsafe-inline`, a new dependency is needed, or the health path choice would expose internal detail.
