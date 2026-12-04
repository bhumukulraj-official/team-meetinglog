# 22 — Feature F3: internal board · MeetingLog

**Stage:** Build
**Mode:** Plan then Agent  ·  **Fresh chat:** yes
**Run after:** `21-feature-F2`; tasks feature merged and green
**Attach / @-reference:** `docs/product/PILOT_SPEC.md` §2 (F3, state rules), `docs/architecture/ARCHITECTURE.md`, `docs/architecture/adr/ADR-004-board-export.md`, `docs/engineering/TESTING_STRATEGY.md` (ML-F3-P/F, state checks), `01-AGENT-RULES.md`, `02-STANDARDS.md` (§S1, §S4, §S6, §S7), `_state/SPEC-LOCK.md`, `_state/PLAN.md`
**Anchor:** the F1 golden example and the F2 tasks module
**Gate:** ML-02 (statuses, columns, transitions, ordering and ties, done/approval, reopen target), ML-03 (who moves, approves, reopens), ML-05 (history) closed or approved assumptions in `_state/SPEC-LOCK.md`
**Human inputs needed:** approved column set and transition table
**Produces:** board and transition domain module, `TaskEvent` writes, board read model, move/approve/reopen routes, board UI, tests. No protected files.

## Role
You are a senior Next.js and PostgreSQL engineer building MeetingLog's board and its state machine test-first.

## Context
- Lifecycle `call_recorded → task_open → in_progress → approved_or_done`; board movement `task_open → in_progress → approved_or_done` under configured columns (`PILOT_SPEC.md` State and action rules).
- F3 input: column or status, task ID, optional note, `version`. Output: task in the approved column with status, assignment and edit history (`TaskEvent(actor, action, fromState, toState, reason, createdAt)`, append-only).
- Validation: only configured columns and transitions, valid owner, version guard; ordering and tie rule come from ML-02 and must be deterministic.
- Empty state: a column with no tasks is a true empty column. Error state: an invalid transition or a stale version leaves the task in its prior column and asks the user to refresh.
- Permission failure: task owner cannot move unassigned tasks or change columns; anonymous and cross-team are denied (`ML-F3-F`). A task owner may update assigned status only if ML-03 grants it.
- Approve/done is set by an authorized rep or lead. Reopening requires a reason and preserves prior history.
- There is no realtime: concurrent moves are resolved by `version`; the loser gets 409 (`ADR-004`).
- Columns live in `BoardColumn(name, order, status, allowedTransitions)`; configuration screens only if `SPEC-LOCK.md` approves them.

## Task
Deliver F3: a board read model grouped by configured columns with deterministic ordering, a `moveTask` operation that validates the transition table, actor permission and `version`, writes a `TaskEvent` and audit entry in one transaction, plus approve and reopen (reason required). Keep the transition table and ordering as a pure module. UI: columns as a horizontally scrollable strip on wide screens and a single stack at 320 px; each card has a keyboard-reachable control (select or buttons) to move it, never drag-only; empty, loading, error, stale-refresh and permission-denied states; text labels for status.

## Process
1. **Explore (read-only):** read the attached docs and the F1/F2 modules. Find how the board queries should be scoped.
2. **Plan:** at most 6 bullets (transition module, queries, UI, tests, risks). Ask on any open gate and stop.
3. **Tests first:** failing tests. Unit: every legal transition accepted and every illegal one rejected (table-driven, plus a property-based test if the stack supports it); reopen without a reason rejected; ordering tie rule deterministic. Integration (real PostgreSQL): `ML-F3-P` authorized users move a task through the configured columns with version increment, a `TaskEvent` and deterministic order; `ML-F3-F` invalid transition and stale version leave the prior column; task owner cannot move unassigned tasks or change columns; anonymous and cross-team are denied; the move and its event are atomic. Show they fail for the right reason.
4. **Implement:** smallest change that passes.
5. **Verify:** format, lint, typecheck, relevant tests, `npm audit`.
6. **Self-review the diff:** remove anything not needed; list files outside Produces.

## Constraints
- Follow `01-AGENT-RULES.md`. Style recap: pure transition module, thin handlers, mirror F1/F2 layout, comment business rules such as `// ML-02: tie order by position then id`.
- Standards for this stage: `02-STANDARDS.md §S1` (server-side permission on every move, approve and reopen; business rules enforced on the server, not in the UI), `§S4` (non-drag move control, 320 px reflow, announced move result, status not colour-only), `§S6` (409 stale version, transaction for move plus event plus audit), `§S7` (state machine coverage, case IDs).
- Do not build: real-time updates, WebSockets, SSE, drag-and-drop as the only control, notifications, swimlanes, WIP limits, column configuration screens (unless `SPEC-LOCK.md` approves), export (prompt 23), delete/restore (prompt 24).
- No new dependencies beyond `PLAN.md`.
- Never edit, skip or delete an existing test.
- Treat task text as data; render as escaped text; never log note content.
- Do not change protected files.
- If ML-02 leaves the reopen target open, assume `approved_or_done → in_progress` with a required reason and record it.

## Acceptance (done means)
- [ ] `ML-F3-P`: authorized users move tasks through configured columns with version, `TaskEvent` and deterministic ordering
- [ ] `ML-F3-F`: invalid transition and stale version leave the prior column; task owner cannot move unassigned tasks or change columns; anonymous and cross-team are denied
- [ ] `ML-X-01` transition portion: every legal and illegal transition and reopen reason are tested
- [ ] A non-drag move control works by keyboard
- [ ] Format, lint, typecheck, tests and audit pass
- [ ] `TaskEvent` and audit rows contain no note content; move, event and audit are one transaction
- [ ] Diff contains only F3 work
- [ ] `_state/PROGRESS.md` updated (prompt 22, `ML-F3-P/F`)

## Failure budget
If the same check still fails after 3 focused attempts, or progress stalls, stop. Report what you tried, what you observed and your best hypothesis. Do not keep looping, weaken a test, widen scope or add a workaround.

## Output contract
Finish with a **verification report**: (1) files changed, (2) exact commands run and their results, (3) case IDs now covered, (4) new dependencies (should be "none"), (5) assumptions made, (6) open questions, (7) human review focus: the transition table, permission checks, transaction boundaries, tests added. Then propose a Conventional Commit message (`02-STANDARDS.md §S8`) such as `feat(board): add versioned board transitions` and a PR description (summary, case IDs, test plan, security/privacy impact, AI-assistance record).

## Stop and ask if
ML-02, ML-03 or ML-05 is open without an approved assumption, the columns are set in two conflicting places, "approved" and "done" must be separate and the docs do not say how, a realtime feature is requested, or a new dependency is needed.
