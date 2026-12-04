# 50 — Unit test gap pass · MeetingLog

**Stage:** Test
**Mode:** Agent  ·  **Fresh chat:** yes
**Run after:** `20`–`24`, `33`, `35`, `38`, `39` merged; coverage tooling configured in `12`
**Attach / @-reference:** `docs/engineering/TESTING_STRATEGY.md`, `docs/product/PILOT_SPEC.md` §2 (state rules), `01-AGENT-RULES.md`, `02-STANDARDS.md` (§S7), `_state/PLAN.md`, `_state/PROGRESS.md`
**Anchor:** the F1 golden example tests
**Gate:** none beyond decisions already used by the features
**Human inputs needed:** none
**Produces:** new unit tests and small test helpers only. No production code changes. No protected files except adding tests.

## Role
You are a senior test engineer finding untested domain logic in MeetingLog and covering it honestly.

## Context
- Pure domain code to cover: call and task validators, time-zone handling, version guard, the task transition table and ordering/tie rule, reopen-needs-reason rule, soft delete and restore rules, the permission policy `can()`, overdue projection, CSV escaping and column allow-list, export idempotency key logic, log redaction, retention cutoff maths (if built).
- Cases that unit tests prove: validator branches of `ML-F1-F`, `ML-F2-F`, `ML-F3-F`, `ML-F4-F`; escaping and ordering of `ML-X-04`; transitions of `ML-X-01`; role matrix of `ML-X-02`.
- Clock and ID source are injected; no test may sleep or touch the network.
- CSV leading characters to test: `=`, `+`, `-`, `@`, tab, carriage return; plus quotes, commas, newlines, empty strings and very long strings.
- Terminal and reopen transitions must be tested for each configured column set.
- Coverage numbers are a map, not a goal.

## Task
Run the coverage report, list the domain modules and branches with no meaningful test, then add unit tests for them: every legal and illegal task transition (table-driven and property-based where the stack supports it), every role/action pair in `can()`, every validator rejection path, CSV escaping edge cases, ordering ties, due-date and overdue boundaries around midnight in `Asia/Kolkata` and UTC, version guard equality and off-by-one cases. Report remaining gaps you did not cover and why.

## Process
1. **Explore (read-only):** run the coverage command from `README.md` and read the modules with low coverage.
2. **Plan:** at most 6 bullets (modules, gaps, test files, risks).
3. **Tests first:** write the tests; if one fails, the code or the test is wrong. Stop and report; do not edit production code here. Show each new test fails when the behaviour is broken (mutate locally, then revert).
4. **Implement:** tests and tiny fixture helpers only.
5. **Verify:** format, lint, typecheck, full test run, coverage rerun.
6. **Self-review the diff:** confirm only test files changed.

## Constraints
- Follow `01-AGENT-RULES.md`. Style recap: arrange-act-assert, one idea per test, names state behaviour and embed case IDs such as `ML-F3-F rejects a skipped transition`.
- Standards for this stage: `02-STANDARDS.md §S7` (determinism, state machine tests, coverage as a map, names with case IDs).
- Anti-cheating: no hard-coded expected values lifted from the implementation, no snapshot-everything, no `skip`/`only`/`xfail`, no mocking the unit under test, no swallowed exceptions to get green, no deleted tests or reduced assertion counts. Assert behaviour, not implementation details; failure messages must be readable.
- Do not build: production features, refactors, new test frameworks, mutation tooling unless `PLAN.md` names it.
- No new dependencies beyond `PLAN.md`.
- Never edit, skip, delete or loosen an existing test.
- If a test reveals a bug, record it and hand it to prompt `90`; do not fix it here.
- Use synthetic fixtures only.
- Do not change protected files other than adding test files.

## Acceptance (done means)
- [ ] Every branch of the transition table, `can()`, validators and CSV escaping has a test
- [ ] New tests name their case IDs (`ML-F1-F`…`ML-F4-F`, `ML-X-01`, `ML-X-02`, `ML-X-04`)
- [ ] Format, lint, typecheck, tests and audit pass; coverage report before and after is attached
- [ ] No production file changed; no skip or only added
- [ ] Bugs found are listed, not fixed
- [ ] `_state/PROGRESS.md` updated (prompt 50)

## Failure budget
If the same check still fails after 3 focused attempts, or progress stalls, stop. Report what you tried, what you observed and your best hypothesis. Do not keep looping, weaken a test, widen scope or add a workaround.

## Output contract
Finish with a **verification report**: (1) files changed, (2) exact commands run and their results, (3) case IDs now covered, (4) new dependencies (should be "none"), (5) assumptions made, (6) open questions, (7) human review focus: tests added, the bugs found, any branch left uncovered. Then propose a Conventional Commit message (`02-STANDARDS.md §S8`) such as `test: cover domain logic gaps` and a PR description (summary, case IDs, test plan, security/privacy impact, AI-assistance record).

## Stop and ask if
A test shows production behaviour that contradicts the docs, a coverage tool is missing, a gap needs a refactor to be testable, or a dependency would be needed.
