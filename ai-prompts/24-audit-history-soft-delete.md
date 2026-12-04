# 24 — Audit, history, soft delete and restore · MeetingLog

**Stage:** Build
**Mode:** Plan then Agent  ·  **Fresh chat:** yes
**Run after:** `23-feature-F4`; calls, tasks, board and export work and write audit entries
**Attach / @-reference:** `docs/product/PILOT_SPEC.md` §2 (state rules), `docs/architecture/ARCHITECTURE.md` (audit, soft delete), `docs/architecture/adr/ADR-002-data.md`, `docs/engineering/TESTING_STRATEGY.md` (state, permission and audit checks), `01-AGENT-RULES.md`, `02-STANDARDS.md` (§S1, §S3, §S6, §S7), `_state/SPEC-LOCK.md`, `_state/PLAN.md`
**Anchor:** the F1 golden example and the F3 transition module
**Gate:** ML-05 (edit/delete/restore audit, soft-delete effect on linked tasks, who restores, who sees history) and ML-03 (delete and restore rights) closed or approved assumptions in `_state/SPEC-LOCK.md`
**Human inputs needed:** approved delete and restore rules; who may read history
**Produces:** delete and restore operations for calls and tasks, history read model and screen, audit coverage tests. No protected files.

## Role
You are a senior engineer completing MeetingLog's auditability: soft delete, restore and history, without losing any past record.

## Context
- Soft delete and restore preserve audit and exclude deleted records from the active board and export unless explicitly included (`PILOT_SPEC.md` State and action rules).
- Calls and tasks carry `deletedAt` and `version`. Deleting never erases history (`ADR-002`).
- Audit covers call and task edits, assignments, board transitions, deletes and restores, exports and denied attempts. `AuditEntry` holds actor, action, resource, timestamp and outcome only.
- History visibility: team lead and rep read within scope; task owner reads own within scope (`ARCHITECTURE.md` data access); final rule is ML-05.
- Worker/service cannot delete (`PILOT_SPEC.md` Roles).
- Cases: `ML-X-01` delete/restore portion, `ML-X-06` audit and retention portion, and a deleted task is not exported (`ML-X-04`).
- Hard erasure is not part of this stage; it belongs to `39` if the owner approves.

## Task
Implement soft delete and restore for calls and tasks with the permission rules from ML-03/ML-05, `version` guard, an audit entry for each action and a reason where ML-05 requires one. Decide the linked-task behaviour from ML-05 (default if open: deleting a call that still has non-deleted tasks is refused with 409 and a clear message). Restore must not resurrect a task whose call is still deleted. Add a history read model (task events, assignments and audit entries for one call or task) with the approved visibility, and a simple history screen. Add tests proving deleted items vanish from the board and export queries and return on restore.

## Process
1. **Explore (read-only):** read attached docs, the F1–F4 modules, and how queries filter `deletedAt`.
2. **Plan:** at most 6 bullets (operations, query changes, history model, tests, risks). Ask on any open gate and stop.
3. **Tests first:** failing tests. Unit: delete and restore state rules, permission matrix for delete/restore for each role, history visibility rule. Integration (real PostgreSQL): deleting a task removes it from the board and export set and writes an audit entry; restoring returns it with history intact; stale version on delete or restore returns 409; worker cannot delete; task owner and anonymous cannot delete; cross-team denied; a call with active tasks cannot be deleted under the default rule; history shows events in order and hides what the role may not see; no audit row contains note or title text. Show they fail for the right reason.
4. **Implement:** the smallest change that passes; reuse the existing audit helper.
5. **Verify:** format, lint, typecheck, tests, `npm audit`.
6. **Self-review the diff:** remove anything not needed; list files outside Produces.

## Constraints
- Follow `01-AGENT-RULES.md`. Style recap: reuse F1–F3 patterns, plain functions, comments only for the rule such as `// ML-05: restore needs the call to be active`.
- Standards for this stage: `02-STANDARDS.md §S1` (server-side permission, audit of denied attempts, no content in audit), `§S3` (soft delete is not erasure; do not claim it removes personal data), `§S6` (409 stale version, transactional delete plus audit), `§S7` (state machine tests, case IDs).
- Do not build: hard delete or purge endpoints, trash bin retention jobs (prompt 35), bulk delete, undo timers, export of history, audit-log editing.
- No new dependencies beyond `PLAN.md`.
- Never edit, skip or delete an existing test; add only.
- Never include note content in audit rows or logs.
- Do not change protected files; do not edit applied migrations (add a new one if a column is missing).
- Append-only tables (`TaskEvent`, `TaskAssignment`, `AuditEntry`) must stay append-only.

## Acceptance (done means)
- [ ] `ML-X-01` delete/restore: deleted calls and tasks leave the board and export; restore brings them back with history intact
- [ ] `ML-X-06`: audit exists for edits, assignments, transitions, deletes, restores, exports and denials, with no content
- [ ] Worker, task owner, anonymous and cross-team cannot delete or restore
- [ ] History visibility follows the approved rule
- [ ] Format, lint, typecheck, tests and audit pass
- [ ] Diff contains only this stage's work
- [ ] `_state/PROGRESS.md` updated (prompt 24, `ML-X-01`, `ML-X-06`)

## Failure budget
If the same check still fails after 3 focused attempts, or progress stalls, stop. Report what you tried, what you observed and your best hypothesis. Do not keep looping, weaken a test, widen scope or add a workaround.

## Output contract
Finish with a **verification report**: (1) files changed, (2) exact commands run and their results, (3) case IDs now covered, (4) new dependencies (should be "none"), (5) assumptions made, (6) open questions, (7) human review focus: delete and restore permissions, the history visibility check, the append-only guarantee, tests added. Then propose a Conventional Commit message (`02-STANDARDS.md §S8`) such as `feat(audit): add soft delete, restore and history` and a PR description (summary, case IDs, test plan, security/privacy impact, AI-assistance record).

## Stop and ask if
ML-05 or ML-03 is open without an approved assumption, a requirement implies erasing history, the owner wants a hard delete, or a column is needed that needs an ADR.
