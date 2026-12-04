# 52 — End-to-end acceptance journeys · MeetingLog

**Stage:** Test
**Mode:** Agent  ·  **Fresh chat:** yes
**Run after:** `51-integration-tests`; the app runs locally with the seed
**Attach / @-reference:** `docs/engineering/TESTING_STRATEGY.md`, `docs/product/PRD.md` (main user journey), `docs/product/PILOT_SPEC.md` §2, `01-AGENT-RULES.md`, `02-STANDARDS.md` (§S7, §S4), `_state/PLAN.md`, `_state/PROGRESS.md`
**Anchor:** none (first E2E suite)
**Gate:** none beyond decisions already used by the features
**Human inputs needed:** none
**Produces:** a small browser E2E suite with two journeys and fixtures; the E2E runner config named in `PLAN.md` (a protected file only if it already exists). No production changes.

## Role
You are a senior test engineer writing only MeetingLog's critical browser journeys.

## Context
- The pyramid keeps E2E small; lower levels already prove most cases (`02-STANDARDS.md §S7`).
- **J1 (rep journey):** a rep signs in, records a typed call, creates a task with a team owner and due date, moves it through the board columns, approves it, and exports approved tasks to CSV (`PRD.md` main journey). Cases: `ML-F1-P`, `ML-F2-P`, `ML-F3-P`, `ML-F4-P`.
- **J2 (task owner journey):** a task owner signs in, sees only assigned tasks, cannot open unrelated calls by direct URL, has no export action, and cannot reassign. Cases: the permission-failure lines of `ML-F1-F`…`ML-F4-F`, and `ML-X-02`.
- Cases like stale versions, escaping edge cases, cross-team and worker denial stay at unit and integration level.
- Seed has two synthetic teams, a lead, two reps and two task owners; use only synthetic users.
- Check outcomes through the UI and the downloaded CSV, not through direct database reads.

## Task
Create two browser tests, J1 and J2, with names that embed the case IDs they carry, using the runner named in `PLAN.md`. Seed the database with synthetic data for each run (fresh schema or reset). Use a deterministic clock where the app accepts one. Verify J1 by reading the downloaded CSV and checking approved columns and formula escaping for one seeded task whose title begins with `=`. Verify J2 by asserting what the owner can and cannot see or do. Keep tests independent and free of fixed sleeps; wait on visible conditions.

## Process
1. **Explore (read-only):** read the attached docs, the seed and the screens. Check whether a runner already exists.
2. **Plan:** at most 6 bullets (journeys, fixtures, waiting strategy, risks). Ask if no runner is chosen in the plan.
3. **Tests first:** write the journeys; run them red against a deliberately broken step to prove they catch it, then restore.
4. **Implement:** minimal config and fixtures only.
5. **Verify:** run the suite three times to detect flakiness; run format, lint, typecheck, unit and integration tests, `npm audit`.
6. **Self-review the diff:** remove anything not needed; list files outside Produces.

## Constraints
- Follow `01-AGENT-RULES.md`. Style recap: page helpers kept tiny, names with case IDs, no custom DSLs.
- Standards for this stage: `02-STANDARDS.md §S7` (small E2E set, deterministic, no sleeps), `§S4` (use accessible roles and labels to find elements, which also checks labelling), `§S1` (J2 proves task-owner denial through the real UI).
- Anti-cheating: no hard-coded values lifted from the implementation, no snapshot-everything, no `skip`/`only`/`xfail`, no mocking the app under test, no swallowed exceptions to get green, no deleted tests or reduced assertion counts. Tests assert behaviour, not implementation details.
- Do not build: more journeys, visual regression, cross-browser matrices, load tests, tests against staging or production.
- No new dependencies beyond `PLAN.md`; a browser automation tool only if the plan names it.
- Never edit, skip or delete an existing test.
- Never use real accounts or call text; run only against a local disposable environment.
- Do not change protected files except the runner config if it must be created and `PLAN.md` allows it.

## Acceptance (done means)
- [ ] J1 passes: record call, create task, move, approve, export CSV with escaped cell (`ML-F1-P`, `ML-F2-P`, `ML-F3-P`, `ML-F4-P`)
- [ ] J2 passes: task owner sees only assigned work, cannot reach unrelated calls, has no export, cannot reassign (`ML-X-02`)
- [ ] Three consecutive runs pass without retries
- [ ] No fixed sleeps; elements found by role or label
- [ ] Format, lint, typecheck, all test levels and audit pass
- [ ] Diff contains only test work
- [ ] `_state/PROGRESS.md` updated (prompt 52)

## Failure budget
If the same check still fails after 3 focused attempts, or progress stalls, stop. Report what you tried, what you observed and your best hypothesis. Do not keep looping, weaken a test, widen scope or add a workaround.

## Output contract
Finish with a **verification report**: (1) files changed, (2) exact commands run and their results, (3) case IDs now covered, (4) new dependencies (should be "none"), (5) assumptions made, (6) open questions, (7) human review focus: the two journeys, the CSV assertion, the runner config. Then propose a Conventional Commit message (`02-STANDARDS.md §S8`) such as `test(e2e): add rep and task-owner journeys` and a PR description (summary, case IDs, test plan, security/privacy impact, AI-assistance record).

## Stop and ask if
No E2E runner is approved in `PLAN.md`, a journey needs a feature that does not exist, flakiness needs a production change, or tests would run against anything but a local disposable environment.
