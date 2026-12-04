# 35 — Retention purge and service identity · MeetingLog

**Stage:** Build
**Mode:** Plan then Agent  ·  **Fresh chat:** yes
**Run after:** `33-files-and-storage`; delete-by-key for exports and soft delete exist
**Attach / @-reference:** `docs/operations/DEPLOYMENT.md` (retention, backups, environment), `docs/product/PILOT_SPEC.md` §2 (worker/service role), `docs/architecture/ARCHITECTURE.md`, `docs/architecture/adr/ADR-001-stack.md`, `01-AGENT-RULES.md`, `02-STANDARDS.md` (§S3, §S5), `_state/SPEC-LOCK.md`, `_state/PLAN.md`
**Anchor:** the F1 golden example and the F4 export module
**Gate:** ML-01 (`CALL_RETENTION_DAYS`), ML-04 (`EXPORT_RETENTION_DAYS`), ML-05 (what purge may remove), ML-06 (retention, `BACKUP_RETENTION_DAYS`) closed or approved in `_state/SPEC-LOCK.md`. If the owner has not approved scheduled deletion, **stop and report; do not build the purge.**
**Human inputs needed:** approved retention periods; how the client schedules a script on its host (cron or the managed host's scheduler)
**Produces:** a one-off retention purge script, the restricted service identity helper, tests. No protected files.

## Role
You are a senior engineer implementing only the retention and service-actor behaviour that MeetingLog's docs require, without adding a queue.

## Context
- The architecture is synchronous with no worker process or queue (`ADR-001`, `ADR-004`). The "worker/service" in the docs is a restricted actor that computes due/overdue projections and renders CSV and **cannot approve, reassign or delete** (`PILOT_SPEC.md` Roles).
- Overdue is computed on read from saved dates; it needs no job.
- Retention knobs exist: `CALL_RETENTION_DAYS`, `EXPORT_RETENTION_DAYS`, `BACKUP_RETENTION_DAYS` (`DEPLOYMENT.md`). Their values are open until ML-01/ML-04/ML-06 close.
- Soft delete is not erasure (`ADR-002`). Audit rows hold no content, so purging call or task content leaves audit intact.
- Admin tasks are one-off scripts, not hidden endpoints (`02-STANDARDS.md §S5`).
- Purge must be dry-run by default, team-scoped, logged without content and audited.

## Task
(1) Implement a `service` actor capability set used by the export renderer and overdue projection, tested to be unable to approve, reassign or delete. (2) If scheduled deletion is approved: a retention script, run by the client's scheduler, that in dry-run mode lists counts and in apply mode removes export files past `EXPORT_RETENTION_DAYS` using the delete-by-key operation and removes or anonymises call and task content past `CALL_RETENTION_DAYS` according to ML-01/ML-05, writing one audit entry per run and per class of record. Backups are the client's responsibility; the script documents `BACKUP_RETENTION_DAYS` but does not touch backups.

## Process
1. **Explore (read-only):** read attached docs, the schema, the storage adapter and the audit helper.
2. **Plan:** at most 6 bullets (script, selection queries, safety switches, tests, risks). Confirm the approval gate and stop if it is missing.
3. **Tests first:** failing tests with an injected clock. Unit: retention cutoff maths and the service capability set. Integration (real PostgreSQL, temporary export store): dry run changes nothing and reports counts; apply removes only records and files past the cutoff, only for the targeted team; a record inside the window is untouched; audit has one row per run with counts and no content; the script refuses to run without an explicit apply flag; the service actor cannot approve, reassign or delete (`ML-X-05`). Show they fail for the right reason.
4. **Implement:** smallest change that passes.
5. **Verify:** format, lint, typecheck, tests, `npm audit`.
6. **Self-review the diff:** remove anything not needed; list files outside Produces.

## Constraints
- Follow `01-AGENT-RULES.md`. Style recap: one script, plain functions, injected clock, comments for the rule such as `// ML-01: cutoff is calledAt, not createdAt`.
- Standards for this stage: `02-STANDARDS.md §S3` (retention only as the owner approves; erase vs soft delete distinguished; no personal data in logs), `§S5` (scripts not hidden endpoints, timeouts, no false success), `§S1` (service actor least privilege, audit of runs).
- Do not build: a queue, worker process, cron daemon inside the app, a retention endpoint, backup deletion, reminders or notifications, analytics.
- No new dependencies beyond `PLAN.md`.
- Never edit, skip or delete an existing test.
- Never run apply mode against any database that is not a disposable test or an explicitly named staging database approved by the human.
- Do not change protected files.
- Purge scripts must never print record content.

## Acceptance (done means)
- [ ] The service actor cannot approve, reassign or delete (`ML-X-05`)
- [ ] If approved: dry run is the default; apply removes only past-cutoff data for the targeted team and logs one audit row per run (`ML-X-06`)
- [ ] Cutoff maths is unit tested with a fixed clock
- [ ] Format, lint, typecheck, tests and audit pass
- [ ] No record content in logs or script output
- [ ] Diff contains only this stage's work
- [ ] `_state/PROGRESS.md` updated (prompt 35, `ML-X-05`, `ML-X-06`)

## Failure budget
If the same check still fails after 3 focused attempts, or progress stalls, stop. Report what you tried, what you observed and your best hypothesis. Do not keep looping, weaken a test, widen scope or add a workaround.

## Output contract
Finish with a **verification report**: (1) files changed, (2) exact commands run and their results, (3) case IDs now covered, (4) new dependencies (should be "none"), (5) assumptions made, (6) open questions, (7) human review focus: the purge selection queries, the apply flag, the audit entry, the service capability test. Then propose a Conventional Commit message (`02-STANDARDS.md §S8`) such as `feat(retention): add purge script and service actor` and a PR description (summary, case IDs, test plan, security/privacy impact, AI-assistance record).

## Stop and ask if
Scheduled deletion is not approved, retention periods are open, ML-05 does not say what purge may remove, a queue or worker process is requested, or apply mode would run against non-disposable data.
