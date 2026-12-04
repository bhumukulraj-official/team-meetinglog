# 55 — Test evidence register · MeetingLog

**Stage:** Test
**Mode:** Agent  ·  **Fresh chat:** yes
**Run after:** `50`–`54`; `56` and `57` may run before or after, rerun this prompt after them
**Attach / @-reference:** `docs/engineering/TESTING_STRATEGY.md` (evidence table, release gate), `docs/handover/HANDOVER.md`, `01-AGENT-RULES.md`, `02-STANDARDS.md` (§S7, §S9), `_state/PROGRESS.md`
**Anchor:** none
**Gate:** ML-06 (representative fixtures, acceptance signatory) for the final fixture IDs; synthetic fixtures are acceptable until then
**Human inputs needed:** a named reviewer for the reviewer column
**Produces:** `docs/engineering/TEST_EVIDENCE.md` (new file). It must not edit `docs/engineering/TESTING_STRATEGY.md`; it proposes in the report a one-line link to add there (a human edit).

## Role
You are a senior engineer recording honest test evidence for MeetingLog's acceptance.

## Context
- The docs require every case to record fixture, environment, result, timestamp, reviewer and sanitised evidence; all results start as **NOT RUN** (`TESTING_STRATEGY.md`).
- Evidence rows required: test execution (test ID, fixture ID, environment, result, timestamp, reviewer); call/task evidence (version, owner/assignment, board transition, audit); export evidence (export ID, approved filter and columns, formula escaping, retry result); handover (accepted limitations, retention owner, client signatory).
- Cases to register: `ML-F1-P`, `ML-F1-F`, `ML-F2-P`, `ML-F2-F`, `ML-F3-P`, `ML-F3-F`, `ML-F4-P`, `ML-F4-F`, `ML-X-01` … `ML-X-07`.
- The release gate: no unresolved critical or high security, cross-team access, task-integrity, audit-loss or data-loss defect is accepted.
- `ML-X-07` (staging smoke, restore drill) is run later in `70` and `71`; keep it `NOT RUN` until then.
- Provider mode is always `none` for this product.

## Task
Run the full suites (unit, integration, E2E, security) and the accessibility and performance outputs that exist, then create or update `docs/engineering/TEST_EVIDENCE.md` with one row per case: ID, level, test names that prove it, fixture ID, environment (local or CI, commit hash), provider mode `none`, result (`PASS`, `FAIL` or `NOT RUN`), timestamp from the actual run, reviewer (blank until a human signs), and a link to sanitised output (no call text). Add the call/task, export and handover tables. Add a defects list with severity for any failures. Mark any case with no test or no run as `NOT RUN`.

## Process
1. **Explore (read-only):** read the case table and find the tests whose names embed each case ID.
2. **Plan:** at most 6 bullets (runs, mapping, risks).
3. **Tests first:** not applicable (no new code); first list the cases that currently have no test and send them back to the owning prompt.
4. **Implement:** run the commands from `README.md`; record the results exactly.
5. **Verify:** cross-check that every `PASS` row matches a green run recorded now. Never infer a pass.
6. **Self-review the diff:** only `TEST_EVIDENCE.md` changed; no call text or secrets in it.

## Constraints
- Follow `01-AGENT-RULES.md`. Style recap: facts only, one row per case, exact commands and timestamps.
- Standards for this stage: `02-STANDARDS.md §S7` (naming and evidence, unrun means `NOT RUN`), `§S9` (definition of done), `§S3` (sanitised evidence, no personal data).
- Do not build: tests, production changes, edits to `TESTING_STRATEGY.md`, `HANDOVER.md` or `internal-files/`; do not mark anything accepted, signed or paid.
- No new dependencies.
- Never edit, skip, delete or loosen an existing test to get a pass.
- Never claim a pass without a recorded run; never fabricate a timestamp, reviewer or fixture ID.
- Use only synthetic fixtures; put fixture IDs in the table, not content.
- Do not change protected files.

## Acceptance (done means)
- [ ] `docs/engineering/TEST_EVIDENCE.md` has all 15 case rows plus the three evidence tables
- [ ] Every `PASS` has a matching run with commit hash and timestamp from this session
- [ ] Cases with no run or test are `NOT RUN`, and the owning prompt is named
- [ ] Defects list includes severity; any open critical or high is stated plainly against the release gate
- [ ] No call text, secrets or real data in the file
- [ ] Only `TEST_EVIDENCE.md` changed
- [ ] `_state/PROGRESS.md` updated (prompt 55, case statuses)

## Failure budget
If the same check still fails after 3 focused attempts, or progress stalls, stop. Report what you tried, what you observed and your best hypothesis. Do not keep looping, weaken a test, widen scope or add a workaround.

## Output contract
Finish with a **verification report**: (1) files changed, (2) exact commands run and their results, (3) case IDs now covered with their result status, (4) new dependencies (none), (5) assumptions made, (6) open questions, (7) human review focus: every `PASS` row against its run, the defects list. Propose, but do not apply, a one-line link to add in `docs/engineering/TESTING_STRATEGY.md`. Then propose a Conventional Commit message (`02-STANDARDS.md §S8`) such as `docs(test): record test evidence` and a PR description (summary, case IDs, test plan, security/privacy impact, AI-assistance record).

## Stop and ask if
A case has no test, a run is flaky, a critical defect appears, or someone asks you to record a pass you did not run.
