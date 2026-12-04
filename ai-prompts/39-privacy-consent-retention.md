# 39 — Privacy hooks, data inventory and erasure · MeetingLog

**Stage:** Build
**Mode:** Plan then Agent  ·  **Fresh chat:** yes
**Run after:** `35-background-work` (or its recorded skip), `38-ui-states-and-a11y`
**Attach / @-reference:** `docs/architecture/ARCHITECTURE.md` (security and privacy model), `docs/operations/DEPLOYMENT.md` (retention, incident), `docs/handover/HANDOVER.md`, `docs/product/PILOT_SPEC.md` §3, `01-AGENT-RULES.md`, `02-STANDARDS.md` (§S3, §S1), `_state/SPEC-LOCK.md`, `_state/PLAN.md`
**Anchor:** the F1 golden example and the audit module from prompt 24
**Gate:** ML-01 (fields and retention), ML-05 (erasure versus soft delete), ML-06 (retention and signatory) closed or approved assumptions in `_state/SPEC-LOCK.md`. The owner must approve a hard-erase path before it is built.
**Human inputs needed:** counsel's view on notice and lawful basis for call contacts (not built here); the grievance contact if the owner supplies one
**Produces:** `_state/DATA-INVENTORY.md` draft, a correction and a hard-erase admin script (if approved), tests, log-redaction verification. No protected files.

## Role
You are a senior engineer adding the technical privacy hooks that MeetingLog's customer call data needs, without claiming compliance.

## Context
- Personal data held: contact or company label, participants, typed notes, outcome, task title and notes, rep/owner identities, audit entries, CSV exports (`ARCHITECTURE.md`). Contacts are third parties who never use the product.
- The docs build no contact-facing consent or notice flow, and "full legal/tax compliance certification" is excluded from the price (`SCOPE.md`). Do not invent a consent UI.
- Soft delete preserves audit and is not erasure (`ADR-002`); audit rows hold no content, so content can be erased and audit remain.
- Retention values `CALL_RETENTION_DAYS`, `EXPORT_RETENTION_DAYS`, `BACKUP_RETENTION_DAYS` are owner-decided (ML-01/04/06).
- Use synthetic data until production retention and access are approved (`ARCHITECTURE.md`).
- Processors: client-chosen hosting, PostgreSQL, export storage; no AI, SMS or payment processor.
- The baseline lists correction, erasure, retention, breach readiness and a grievance contact as technical hooks (`02-STANDARDS.md §S3`).

## Task
(1) Draft `_state/DATA-INVENTORY.md`: each personal field, its table and column, purpose, who can read it (by role), whether it appears in exports, logs (never), audit (never) and backups, plus the processors. (2) Verify log redaction end to end: a test creates a call and task, triggers errors and exports, and asserts no note, label, participant, title or CSV content appears in captured logs, error responses or URLs. (3) If the owner approves: a correction script (update a contact label across a team's calls) and a hard-erase script (remove content of calls and tasks for a named contact label or record ID, keep content-free audit, write one audit row) with dry-run default and team scope. (4) If the owner supplies a grievance contact, a single configured footer line; otherwise leave it out.

## Process
1. **Explore (read-only):** read attached docs, the schema, logger redaction list, audit module and retention script (if built).
2. **Plan:** at most 6 bullets (inventory, tests, scripts, risks). Stop on any open gate.
3. **Tests first:** failing tests. Integration (real PostgreSQL): log capture contains no sensitive text across create, edit, error, stale-version and export flows (`ML-X-06`); hard erase removes content for the targeted contact only, leaves audit rows with no content, is team-scoped, requires an explicit apply flag and is blocked for the service actor; correction updates only the targeted team. Show they fail for the right reason.
4. **Implement:** smallest scripts and docs that pass.
5. **Verify:** format, lint, typecheck, tests, `npm audit`.
6. **Self-review the diff:** remove anything not needed; list files outside Produces.

## Constraints
- Follow `01-AGENT-RULES.md`. Style recap: one-off scripts, plain functions, no hidden endpoints.
- Standards for this stage: `02-STANDARDS.md §S3` (minimal data, inventory, processors, retention, erasure not equal to soft delete, breach readiness via audit), `§S1` (no personal data in logs, audit trail for erasure runs).
- Do not build: a consent banner, contact notice pages, consent records, a data-subject portal, cookie banners, analytics, any claim of compliance. Notice and lawful basis are for counsel.
- No new dependencies beyond `PLAN.md`.
- Never edit, skip or delete an existing test.
- Never run erase in apply mode outside a disposable test database; never use real call data.
- Do not change protected files; do not edit `docs/`.
- Do not describe the inventory as a legal record; mark it as a technical draft for review.

## Acceptance (done means)
- [ ] `_state/DATA-INVENTORY.md` lists every personal field with purpose, role access and processors
- [ ] Log, error and URL capture tests show no call or task content (`ML-X-06`)
- [ ] If approved: hard erase and correction scripts are team-scoped, dry-run by default and audited without content
- [ ] No consent UI or compliance claim exists in the diff
- [ ] Format, lint, typecheck, tests and audit pass
- [ ] Standards checks pass: S3 inventory and retention hooks, S1 log hygiene
- [ ] Diff contains only this stage's work
- [ ] `_state/PROGRESS.md` updated (prompt 39, `ML-X-06`)

## Failure budget
If the same check still fails after 3 focused attempts, or progress stalls, stop. Report what you tried, what you observed and your best hypothesis. Do not keep looping, weaken a test, widen scope or add a workaround.

## Output contract
Finish with a **verification report**: (1) files changed, (2) exact commands run and their results, (3) case IDs now covered (`ML-X-06`), (4) new dependencies (should be "none"), (5) assumptions made, (6) open questions, (7) human review focus: the erase script selection, the redaction test, the inventory. List items for the client's counsel: notice and lawful basis for contacts, retention periods, erasure requests, grievance contact. Then propose a Conventional Commit message (`02-STANDARDS.md §S8`) such as `feat(privacy): add data inventory and erase script` and a PR description (summary, case IDs, test plan, security/privacy impact, AI-assistance record).

## Stop and ask if
ML-01, ML-05 or ML-06 is open without an approved assumption, the owner has not approved a hard-erase path, anyone asks for a consent flow, a note might contain a minor's data, or real data would be needed to test.
