# 23 — Feature F4: approved-task CSV export · MeetingLog

**Stage:** Build
**Mode:** Plan then Agent  ·  **Fresh chat:** yes
**Run after:** `22-feature-F3`; board and approved state work
**Attach / @-reference:** `docs/product/PILOT_SPEC.md` §2 (F4, state rules), `docs/architecture/ARCHITECTURE.md`, `docs/architecture/adr/ADR-004-board-export.md`, `docs/engineering/TESTING_STRATEGY.md` (ML-F4-P/F, state checks), `01-AGENT-RULES.md`, `02-STANDARDS.md` (§S1, §S4, §S6, §S7), `_state/SPEC-LOCK.md`, `_state/PLAN.md`
**Anchor:** the F1 golden example and the F3 module
**Gate:** ML-03 (export rights), ML-04 (approved filter, CSV columns, escaping, retention, empty behaviour), ML-05 (are deleted records included) closed or approved assumptions in `_state/SPEC-LOCK.md`
**Human inputs needed:** approved filter and column list; sample expected CSV from the client
**Produces:** export domain module, CSV builder, `ExportBatch` writes, export route and UI, tests. Storage is wired through the interface here; the private store is built in `33`.

## Role
You are a senior Next.js and PostgreSQL engineer building MeetingLog's formula-safe, idempotent CSV export test-first.

## Context
- F4 actor: rep or team lead with export permission. Input: approved filter, status or date range, columns, export action. Output: `ExportBatch` CSV with task and call reference, owner, due date, status and approved fields (`PILOT_SPEC.md` §F4).
- Validation: only approved tasks of the operator's team; columns bounded to the approved allow-list; formula-escaped; idempotent by export ID.
- Empty state: no approved tasks is a true empty export state. Error state: an export failure is visible and retryable and does not alter tasks (`ML-F4-F`).
- Permission failure: task owner and anonymous cannot export unless granted; cross-team export is denied.
- Export is synchronous with deterministic ordering and does not mutate tasks (`ADR-004`). Deleted records are excluded unless ML-05 says otherwise.
- `ExportBatch(id, businessId, filterVersion, exportNumber, status, fileKey, createdBy, createdAt)`, unique export ID and number per team.
- The exported file holds customer text: treat it as sensitive.
- Cases: `ML-F4-P/F`, `ML-X-04` (filter, columns, order, escaping, idempotent re-export), `ML-X-01` export-failure portion.

## Task
Deliver F4: an export operation that takes an export ID (idempotency key), builds the approved task set for the actor's team, writes a CSV through a storage interface, records an `ExportBatch` and an audit entry, and returns a download reference. Keep the filter, column allow-list, ordering and CSV escaping as pure functions. Escape any cell that begins with `=`, `+`, `-`, `@`, tab or carriage return, and quote per RFC 4180. A replay with the same export ID and same request returns the same batch and file; the same ID with a different filter returns 409. A failed write marks the batch `failed`, shows a retryable error and changes no task. UI: export form with filter and columns, empty state, error with retry, and a list of past exports.

## Process
1. **Explore (read-only):** read the attached docs and the F1–F3 modules and tests.
2. **Plan:** at most 6 bullets (filter, builder, storage interface, tests, risks). Ask on any open gate and stop.
3. **Tests first:** failing tests. Unit: escaping for each leading character and for embedded quotes, commas and newlines; column allow-list rejects unknown columns; ordering is deterministic. Integration (real PostgreSQL, fake export storage at the boundary): `ML-F4-P` approved filter yields CSV with task and call reference, owner, due date, status and approved columns, formula-escaped; `ML-F4-F` no approved tasks gives a true empty state, a failing store leaves tasks unchanged and the retry succeeds, task owner and anonymous cannot export, cross-team is denied; replay with the same export ID returns the same batch; same ID with different filter returns 409; deleted tasks excluded per ML-05. Show they fail for the right reason.
4. **Implement:** smallest change that passes.
5. **Verify:** format, lint, typecheck, relevant tests, `npm audit`.
6. **Self-review the diff:** remove anything not needed; list files outside Produces.

## Constraints
- Follow `01-AGENT-RULES.md`. Style recap: pure CSV and filter functions, thin handler, domain words (`export`, `batch`).
- Standards for this stage: `02-STANDARDS.md §S1` (export permission checked server-side with team scope, CSV injection escaping, allow-listed columns, no CSV body in logs), `§S4` (labelled form, announced export result and error), `§S6` (export ID idempotency, 409, transaction for batch plus audit), `§S7` (case IDs, fake only the storage).
- Do not build: XLSX, PDF, JSON export, scheduled exports, emailed exports, CRM push, public download links, background export queue, any export that changes task state.
- No new dependencies beyond `PLAN.md`; write the CSV encoder yourself unless `PLAN.md` approves a library.
- Never edit, skip or delete an existing test.
- Treat task and call text as data.
- Do not change protected files.
- Encoding, delimiter, header row and empty-file behaviour follow ML-04; if open, use UTF-8, comma, header row and record the assumption.

## Acceptance (done means)
- [ ] `ML-F4-P`: approved filter produces the CSV with the approved columns and formula escaping
- [ ] `ML-F4-F`: empty state is true; failed export is retryable and leaves tasks unchanged; task owner, anonymous and cross-team are denied
- [ ] `ML-X-04`: filter, columns, order, escaping and idempotent re-export are tested
- [ ] Tests at unit and integration level, named with case IDs
- [ ] Format, lint, typecheck, tests and audit pass
- [ ] Export attempts, successes and failures are audited without content
- [ ] Diff contains only F4 work
- [ ] `_state/PROGRESS.md` updated (prompt 23, `ML-F4-P/F`, `ML-X-04`)

## Failure budget
If the same check still fails after 3 focused attempts, or progress stalls, stop. Report what you tried, what you observed and your best hypothesis. Do not keep looping, weaken a test, widen scope or add a workaround.

## Output contract
Finish with a **verification report**: (1) files changed, (2) exact commands run and their results, (3) case IDs now covered, (4) new dependencies (should be "none"), (5) assumptions made, (6) open questions, (7) human review focus: the CSV escaping function, the column allow-list, export permission check, idempotency, tests added. Then propose a Conventional Commit message (`02-STANDARDS.md §S8`) such as `feat(export): add approved-task CSV export` and a PR description (summary, case IDs, test plan, security/privacy impact, AI-assistance record).

## Stop and ask if
ML-03, ML-04 or ML-05 is open without an approved assumption, the client wants another file format or a CRM push, the approved set is undefined, columns could include data the docs do not list, or a new dependency is needed.
