# 54 — Concurrency, idempotency and resilience · MeetingLog

**Stage:** Test
**Mode:** Agent  ·  **Fresh chat:** yes
**Run after:** `51-integration-tests`
**Attach / @-reference:** `docs/architecture/adr/ADR-004-board-export.md`, `docs/architecture/ARCHITECTURE.md` (invariants), `docs/engineering/TESTING_STRATEGY.md` (state checks), `docs/product/PILOT_SPEC.md` §2, `01-AGENT-RULES.md`, `02-STANDARDS.md` (§S6, §S7), `_state/PROGRESS.md`
**Anchor:** the F3 board integration tests
**Gate:** none beyond decisions already used by the features
**Human inputs needed:** none
**Produces:** new race and replay tests and small deterministic helpers only. No production changes.

## Role
You are a senior engineer proving MeetingLog's concurrency and idempotency rules with deterministic tests.

## Context
- Docs rules: concurrent board moves and call/task edits cannot overwrite silently; stale `version` returns 409 and leaves state unchanged; export is idempotent by export ID; a failed export leaves tasks unchanged and is retryable; no realtime, so conflicts surface on write.
- Case IDs: `ML-X-03` (concurrent moves and edits), `ML-X-04` (idempotent re-export), `ML-F3-F` (stale version), `ML-F4-F` (retryable failure), `ML-X-01` (export failure).
- `assertVersion`, `withIdempotencyKey`, injected `Clock` and `newId` exist from prompt 16.
- Transactions: board move plus `TaskEvent` plus audit are atomic; reassignment plus `TaskAssignment` plus audit are atomic.
- Database outage and storage outage are named in `DEPLOYMENT.md` incident runbook: calls and tasks stay unexported and retryable.
- Tests must not use sleeps; use controlled interleaving (two transactions or two clients with barriers).

## Task
Write integration tests for: two simultaneous moves of the same task from the same version (exactly one wins, the other receives 409, one `TaskEvent` exists, the final column equals the winner's); two simultaneous edits of a call and of a task; edit during move; simultaneous reassignments; double-submit of task creation from the same form (one task); double-submit of an export with the same export ID (one batch, one file); replay with a changed filter (409); export when the store fails, then retry with the same ID succeeds and tasks never change; a database error mid-transaction rolls back the move, event and audit together; deterministic ordering holds when ties exist; clock and ID source injected so results are reproducible. Run each concurrent test repeatedly (for example 50 iterations) to expose races.

## Process
1. **Explore (read-only):** read the idempotency helper, version guard, transaction usage and the F3 tests.
2. **Plan:** at most 6 bullets (scenarios, interleaving technique, iteration count, risks).
3. **Tests first:** write the tests; show each fails when its guard is removed locally, then restore. A real race exposed here is a finding: report and stop.
4. **Implement:** tests and helpers only.
5. **Verify:** format, lint, typecheck, tests repeated three times, `npm audit`.
6. **Self-review the diff:** only tests and helpers changed.

## Constraints
- Follow `01-AGENT-RULES.md`. Style recap: explicit barrier helpers, names with case IDs, one race per test.
- Standards for this stage: `02-STANDARDS.md §S6` (409 on stale or conflicting key, transactions, idempotency), `§S7` (determinism, no sleeps, injected clock and IDs, flaky is a bug), `§S5` (no false success on failure).
- Anti-cheating: no hard-coded expected values lifted from the implementation, no snapshot-everything, no `skip`/`only`/`xfail`, no mocking the unit under test, no swallowed exceptions to get green, no deleted tests or reduced assertion counts. Assert outcomes, not internals.
- Do not build: production fixes, locking features, queues, realtime updates.
- No new dependencies beyond `PLAN.md`.
- Never edit, skip, delete or loosen an existing test.
- Synthetic data only; disposable database.
- Bugs go to prompt `90`.
- Do not change protected files other than adding tests.

## Acceptance (done means)
- [ ] One winner and one 409 for each simultaneous-write test, repeated without flakiness (`ML-X-03`, `ML-F3-F`)
- [ ] Export replay returns the same batch; changed filter returns 409 (`ML-X-04`)
- [ ] Failed export then retry succeeds; tasks unchanged (`ML-F4-F`, `ML-X-01`)
- [ ] Mid-transaction failure rolls back move, event and audit together
- [ ] Format, lint, typecheck, tests (three runs) and audit pass
- [ ] No production file changed
- [ ] `_state/PROGRESS.md` updated (prompt 54, `ML-X-03`)

## Failure budget
If the same check still fails after 3 focused attempts, or progress stalls, stop. Report what you tried, what you observed and your best hypothesis. Do not keep looping, weaken a test, widen scope or add a workaround.

## Output contract
Finish with a **verification report**: (1) files changed, (2) exact commands run and their results, (3) case IDs now covered, (4) new dependencies (should be "none"), (5) assumptions made, (6) open questions, (7) human review focus: the interleaving helpers, any race found, repeat counts. Then propose a Conventional Commit message (`02-STANDARDS.md §S8`) such as `test: add concurrency and idempotency tests` and a PR description (summary, case IDs, test plan, security/privacy impact, AI-assistance record).

## Stop and ask if
A test shows silent overwrite or a duplicate record, the interleaving needs a production hook, the database cannot give repeatable isolation, or a dependency would be needed.
