# 51 — Integration tests · MeetingLog

**Stage:** Test
**Mode:** Agent  ·  **Fresh chat:** yes
**Run after:** `50-unit-test-gap-pass`
**Attach / @-reference:** `docs/engineering/TESTING_STRATEGY.md`, `docs/product/PILOT_SPEC.md` §2, `docs/architecture/ARCHITECTURE.md`, `01-AGENT-RULES.md`, `02-STANDARDS.md` (§S7, §S6), `_state/PROGRESS.md`
**Anchor:** the F1 golden example integration tests
**Gate:** none beyond decisions already used by the features
**Human inputs needed:** none
**Produces:** new integration tests and test fixtures/builders only. No production code changes.

## Role
You are a senior test engineer proving MeetingLog's behaviour with real route handlers or server actions and a real PostgreSQL database.

## Context
- Integration level runs the services and handlers together against a disposable PostgreSQL schema or container; only the clock, ID source and export storage are faked (`02-STANDARDS.md §S7`).
- No external provider exists, so there are no provider fakes and no contract tests.
- Cross-feature flows to prove: call → task → board move → approve → export; reopen with a reason; soft delete and restore across board and export; export failure and retry; stale versions across calls, tasks and board moves.
- Permission matrix against real routes: rep, task owner, team lead, worker/service, anonymous, and a second team (seed has two synthetic teams).
- State rules to cover (`PILOT_SPEC.md`): call creation, task creation from a call, board movement, approval/done, reopen needs reason, export idempotent by export ID and not mutating tasks, soft delete/restore.
- Case IDs proven here: `ML-F1`…`ML-F4` pass/fail at API level, `ML-X-01`, `ML-X-02`, `ML-X-04`, `ML-X-05`.

## Task
List which cases have API-level tests from the feature prompts, then add the missing integration tests: cross-feature flows above; direct-ID access by each role to every resource (call, task, assignment, event, export, history); error envelope shape and status codes for 401, 403, 404, 409, 422, 429; pagination caps on call and task lists; transaction atomicity (a failing audit write rolls back the move); export of a team with deleted and non-approved tasks. Use builders for fixtures that create only synthetic data.

## Process
1. **Explore (read-only):** read the existing integration tests, fixtures and the case table in `_state/PROGRESS.md`.
2. **Plan:** at most 6 bullets (missing flows, fixtures, risks).
3. **Tests first:** write each test; confirm it fails if the behaviour is deliberately broken locally, then revert. If it fails against the real code, stop and report.
4. **Implement:** tests and fixture builders only.
5. **Verify:** format, lint, typecheck, full test run twice to detect flakiness, `npm audit`.
6. **Self-review the diff:** confirm only tests and fixtures changed.

## Constraints
- Follow `01-AGENT-RULES.md`. Style recap: small builders, no shared mutable state between tests, names with case IDs.
- Standards for this stage: `02-STANDARDS.md §S7` (real PostgreSQL, fakes only at the boundary, deterministic clock and IDs, no order dependence), `§S6` (error envelope and status codes), `§S1` (denial on every protected route).
- Anti-cheating: no hard-coded expected values lifted from the implementation, no snapshot-everything, no `skip`/`only`/`xfail`, no mocking the unit under test, no swallowed exceptions to get green, no deleted tests or reduced assertion counts. Tests assert behaviour, not implementation details.
- Do not build: production changes, provider fakes, load tests, browser tests (prompt 52).
- No new dependencies beyond `PLAN.md`.
- Never edit, skip, delete or loosen an existing test.
- Use synthetic data only; the database must be disposable.
- Bugs found go to prompt `90`; do not fix them here.
- Do not change protected files other than adding tests.

## Acceptance (done means)
- [ ] Cross-feature flows and role-by-resource denial matrix pass
- [ ] Error envelope and status codes are asserted for each typed error
- [ ] Atomicity test shows a failed audit write rolls back the move
- [ ] Case IDs named in tests: `ML-F1-P` … `ML-F4-F`, `ML-X-01`, `ML-X-02`, `ML-X-04`, `ML-X-05`
- [ ] Format, lint, typecheck, tests (two runs) and audit pass
- [ ] No production file changed
- [ ] `_state/PROGRESS.md` updated (prompt 51)

## Failure budget
If the same check still fails after 3 focused attempts, or progress stalls, stop. Report what you tried, what you observed and your best hypothesis. Do not keep looping, weaken a test, widen scope or add a workaround.

## Output contract
Finish with a **verification report**: (1) files changed, (2) exact commands run and their results, (3) case IDs now covered, (4) new dependencies (should be "none"), (5) assumptions made, (6) open questions, (7) human review focus: tests added, the denial matrix, any bug found. Then propose a Conventional Commit message (`02-STANDARDS.md §S8`) such as `test: add integration coverage for core flows` and a PR description (summary, case IDs, test plan, security/privacy impact, AI-assistance record).

## Stop and ask if
A test exposes behaviour contradicting the docs, the test database cannot be made disposable, flakiness appears that needs a production change, or a dependency would be needed.
