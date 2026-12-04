# 21 — Feature F2: tasks with owner and due date · MeetingLog

**Stage:** Build
**Mode:** Plan then Agent  ·  **Fresh chat:** yes
**Run after:** `20-feature-F1`; calls feature merged and green
**Attach / @-reference:** `docs/product/PILOT_SPEC.md` §2 (F2, state rules), `docs/architecture/ARCHITECTURE.md`, `docs/engineering/TESTING_STRATEGY.md` (ML-F2-P/F), `01-AGENT-RULES.md`, `02-STANDARDS.md` (§S1, §S4, §S6, §S7), `_state/SPEC-LOCK.md`, `_state/PLAN.md`
**Anchor:** the F1 calls module, route and tests (golden example)
**Gate:** ML-02 (statuses, initial status) and ML-03 (who may create tasks, assign and reassign) closed or approved assumptions in `_state/SPEC-LOCK.md`
**Human inputs needed:** approved status list; synthetic team members for owners
**Produces:** task domain module, assignment history, route handlers or server actions, task create/edit UI, tests. No protected files.

## Role
You are a senior Next.js and PostgreSQL engineer building MeetingLog's tasks feature test-first, imitating the F1 golden example.

## Context
- F2 actor: rep/operator or team lead under ML-03. Input: linked call, task title and notes, owner, due date with time zone, initial status (`PILOT_SPEC.md` §F2). Output: `Task` with owner, due date, status and assignment history.
- Validation: required title, owner and due date; owner must belong to the team; valid status; bounded notes.
- Empty state: no tasks shows an empty list or board and an add-task action. Error state: invalid owner, date or status, or a stale call, leaves the task unchanged with a retryable error.
- Permission failure: task owner cannot reassign or edit others' tasks; anonymous and cross-team access are denied (`ML-F2-F`).
- Creating a task from a call yields `task_open` and links the call; assignment and reassignment write `TaskAssignment(fromOwnerId, toOwnerId, actor, reason, createdAt)` and an audit entry (`ARCHITECTURE.md`).
- "Stale call" means the call's `version` changed or the call was deleted since the form loaded.
- Overdue is computed from the saved due date and the injected clock; nothing is stored and nothing notifies anyone.

## Task
Deliver F2: create a task linked to a call, edit its title, notes and due date with `version` guard, reassign with an audit trail, list tasks per call and per owner. Keep domain logic (owner-in-team check, status validity, due-date and time-zone handling, overdue projection, reassignment rule) in a plain `tasks` module. Write a `TaskAssignment` row on creation (no previous owner) and on each reassignment. UI: task form on a call, task list with owner and due date, an overdue indicator that uses text, not colour alone, and empty, loading, error and permission-denied states.

## Process
1. **Explore (read-only):** read the attached docs and the F1 module and tests. Reuse the F1 shape.
2. **Plan:** at most 6 bullets (files, validators, tests, risks). Ask on any open gate and stop.
3. **Tests first:** failing tests. Unit: validators (missing title/owner/due date, owner from another team, unknown status), overdue projection with a fixed clock, reassignment rule from the ML-03 matrix. Integration (real PostgreSQL): `ML-F2-P` an authorized user creates a task on a call with a valid team owner, due date and initial status and a `TaskAssignment` exists; `ML-F2-F` invalid owner, date or status leave the DB unchanged; a stale call version is rejected; task owner cannot reassign or edit another owner's task; anonymous and cross-team are denied. Show they fail for the right reason.
4. **Implement:** smallest change that passes, following F1 patterns.
5. **Verify:** format, lint, typecheck, relevant tests, `npm audit`.
6. **Self-review the diff:** remove anything not needed; list files outside Produces.

## Constraints
- Follow `01-AGENT-RULES.md`. Style recap: mirror F1 file layout and naming, plain functions, domain vocabulary (`task`, `owner`, `assignment`).
- Standards for this stage: `02-STANDARDS.md §S1` (every task route checks team, role and ownership; owner must belong to the actor's team; no task notes in logs), `§S4` (labelled fields, overdue not colour-only, announced save/error), `§S6` (409 stale call or version, UTC `dueAt` plus `timeZone`), `§S7` (case IDs in names).
- Do not build: email or chat notifications, reminders, recurring tasks, subtasks, attachments, comments, cross-team owners, board movement (prompt 22), delete or restore (prompt 24).
- No new dependencies beyond `PLAN.md`.
- Never edit, skip or delete an existing test; if an F1 test looks wrong, stop and explain.
- Treat task text as data; render as escaped text.
- Do not change protected files.
- If ML-03 leaves reassignment open, deny reassignment for everyone except the team lead and record the assumption.

## Acceptance (done means)
- [ ] `ML-F2-P`: an authorized user creates a linked task with a team owner, due date and initial status, with assignment history
- [ ] `ML-F2-F`: invalid owner/date/status and stale call leave the task unchanged; task owner cannot reassign or edit others; anonymous and cross-team are denied
- [ ] Tests at unit and integration level, named with case IDs
- [ ] Format, lint, typecheck, tests and audit pass
- [ ] Standards checks pass: S1 denial tests, S4 form labels and overdue text, S6 409
- [ ] Assignment and edit audit entries contain no task content
- [ ] Diff contains only F2 work
- [ ] `_state/PROGRESS.md` updated (prompt 21, `ML-F2-P/F`)

## Failure budget
If the same check still fails after 3 focused attempts, or progress stalls, stop. Report what you tried, what you observed and your best hypothesis. Do not keep looping, weaken a test, widen scope or add a workaround.

## Output contract
Finish with a **verification report**: (1) files changed, (2) exact commands run and their results, (3) case IDs now covered, (4) new dependencies (should be "none"), (5) assumptions made, (6) open questions, (7) human review focus: owner-in-team check, reassignment permission, tests added. Then propose a Conventional Commit message (`02-STANDARDS.md §S8`) such as `feat(tasks): add tasks with owner and due date` and a PR description (summary, case IDs, test plan, security/privacy impact, AI-assistance record).

## Stop and ask if
ML-02 or ML-03 is open without an approved assumption, task creation would need a notification or CRM call, the owner may come from another team, a new dependency is needed, or a change would touch the F1 behaviour.
