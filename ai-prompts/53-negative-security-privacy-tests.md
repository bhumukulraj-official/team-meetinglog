# 53 — Negative, security and privacy tests · MeetingLog

**Stage:** Test
**Mode:** Agent  ·  **Fresh chat:** **yes, mandatory** (do not carry over any chat that wrote the implementation)
**Run after:** `51-integration-tests`; the app runs and the seed exists
**Attach / @-reference:** `docs/architecture/ARCHITECTURE.md` (security and privacy model), `docs/architecture/adr/ADR-003-auth.md`, `docs/product/PILOT_SPEC.md` §2 (roles, permission failure lines), `docs/engineering/TESTING_STRATEGY.md` (security and operational checks), `01-AGENT-RULES.md`, `02-STANDARDS.md` (§S1, §S2, §S3, §S7), `_state/SPEC-LOCK.md`. **Do not read the implementation before writing the tests**; read only the route list and seed.
**Anchor:** none; write from the docs
**Gate:** none beyond approved ML-03 matrix in `_state/SPEC-LOCK.md`
**Human inputs needed:** a human reads every test in this stage before merge
**Produces:** a security test folder with negative tests. No production changes.

## Role
You are an independent application-security tester who writes tests from MeetingLog's documents, not from the code.

## Context
- Roles: rep/operator, task owner, team lead/admin, worker/service, anonymous, plus a user from another team (`PILOT_SPEC.md`, `ADR-003`).
- Forbidden by docs: task owner cannot read unrelated calls, reassign, move unassigned tasks, change columns or export unless granted; anonymous reads nothing; cross-team access is denied everywhere; worker cannot approve, reassign or delete (`PILOT_SPEC.md`, `ARCHITECTURE.md`).
- Privacy checks: call and task data is absent from logs and public URLs; audit exists for edits, deletes, assignments, transitions, exports and denied attempts (`TESTING_STRATEGY.md`).
- CSV must be formula-safe; only allow-listed columns are exportable (`ADR-004`).
- Not applicable here: webhook forgery (no inbound webhooks), SSRF (the app fetches no URLs), file upload attacks (no uploads exist). Include one test proving no upload or fetch route exists.
- Cases: `ML-F1-F`…`ML-F4-F` permission portions, `ML-X-02`, `ML-X-05`, `ML-X-06`.

## Task
Write tests for: each role against each forbidden action on every endpoint, using direct IDs; cross-team reads and writes (calls, tasks, assignments, events, exports, history, download route); IDOR with guessed and sequential-looking IDs; mass assignment (client sends `businessId`, `authorId`, `version`, `status` or `ownerId` it should not control); stale-version overwrite attempts; malformed input (huge notes, invalid time zone, null bytes, HTML and script text rendered escaped, SQL metacharacters stored literally); CSV injection payloads in call and task text; unknown or extra export columns; replayed export ID with a changed filter; login rate limit and missing CSRF token; session fixation (session rotates on login) and logout invalidation; response headers; log capture proving no notes, labels, participants or CSV content leak; error responses without stack traces. Mark each test with the doc line it comes from.

## Process
1. **Explore (read-only):** read the attached docs, the route list and the seed only. Do not read implementation code yet.
2. **Plan:** at most 6 bullets (test groups, doc sources, risks).
3. **Tests first:** write the tests from the docs. Run them. A failing test is a finding, not a mistake to hide: report it and stop; do not edit production code.
4. **Implement:** tests only.
5. **Verify:** format, lint, typecheck, full run twice, `npm audit`.
6. **Self-review the diff:** every test cites a doc line; no production file changed.

## Constraints
- Follow `01-AGENT-RULES.md`. Style recap: table-driven tests, names with case IDs and the forbidden action, readable failure messages.
- Standards for this stage: `02-STANDARDS.md §S1` (deny by default, input validation, CSV injection, headers, logging), `§S2` (security tests written from the docs, independent of the implementation, human-reviewed), `§S3` (no personal data in logs), `§S7` (determinism).
- Anti-cheating: no hard-coded expected values lifted from the implementation, no snapshot-everything, no `skip`/`only`/`xfail`, no mocking the unit under test, no swallowed exceptions to get green, no deleted tests or reduced assertion counts. Assert behaviour, not implementation details.
- Do not build: production fixes, penetration scanners, fuzzers, anything against a non-local target. Do not claim the product is secure.
- No new dependencies beyond `PLAN.md`.
- Never edit, skip, delete or loosen an existing test.
- Use synthetic users and data only; run only against a disposable local environment.
- Do not change protected files other than adding tests.

## Acceptance (done means)
- [ ] Every role-versus-forbidden-action pair is tested on every protected endpoint (`ML-X-02`, `ML-X-05`)
- [ ] Cross-team, IDOR, mass-assignment and stale-overwrite tests exist (`ML-F1-F`…`ML-F4-F`)
- [ ] CSV injection and extra-column tests pass or are reported as findings (`ML-X-04`)
- [ ] Log, URL and error captures show no call or task content (`ML-X-06`)
- [ ] Each test cites its doc source; no production file changed
- [ ] Failures are listed as findings with severity, not patched
- [ ] `_state/PROGRESS.md` updated (prompt 53)

## Failure budget
If the same check still fails after 3 focused attempts, or progress stalls, stop. Report what you tried, what you observed and your best hypothesis. Do not keep looping, weaken a test, widen scope or add a workaround.

## Output contract
Finish with a **verification report**: (1) files changed, (2) exact commands run and their results, (3) case IDs now covered, (4) new dependencies (should be "none"), (5) assumptions made, (6) open questions, (7) **human review focus**: read every test, every finding, any test you were unsure about. Then propose a Conventional Commit message (`02-STANDARDS.md §S8`) such as `test(security): add negative and privacy tests` and a PR description (summary, case IDs, test plan, security/privacy impact, AI-assistance record).

## Stop and ask if
The role matrix is not approved, a doc line is ambiguous about what a role may do, a finding is critical and needs a production change, or a test would need real data or a non-local target.
