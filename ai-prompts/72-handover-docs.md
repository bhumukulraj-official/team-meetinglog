# 72 — Handover documents · MeetingLog

**Stage:** Ship
**Mode:** Agent  ·  **Fresh chat:** yes
**Run after:** `70`, `71`; final code is merged
**Attach / @-reference:** `docs/handover/HANDOVER.md`, `docs/operations/DEPLOYMENT.md`, `docs/architecture/ARCHITECTURE.md`, ADR-001…004, `01-AGENT-RULES.md`, `02-STANDARDS.md` (§S3, §S8, §S13), `_state/PLAN.md`, `_state/DATA-INVENTORY.md`, `_state/DEPENDENCY-AUDIT.md`, `docs/engineering/TEST_EVIDENCE.md`
**Anchor:** none
**Gate:** ML-06 (retention owner, acceptance signatory) and ML-07 (IP and licence terms) are reported as open or closed exactly as recorded in `_state/SPEC-LOCK.md`
**Human inputs needed:** the client's named contacts and signatory; confirmation of IP/licence terms
**Produces:** new files under `docs/handover/`: `AS-BUILT.md`, `DATA-INVENTORY.md`, `SECRETS-AND-ROTATION.md`, `LIMITATIONS.md`, `DEPENDENCIES.md`; and `CHANGELOG.md` (Keep a Changelog 1.1.0) at the repo root. It must not edit `docs/handover/HANDOVER.md`; it proposes changes in the report.

## Role
You are a senior engineer writing MeetingLog's handover pack from the final code, facts only.

## Context
- `HANDOVER.md` is a checklist: no delivery, payment, source transfer or acceptance has happened until evidence exists. Its register lists approved agreement, source and licence terms, F1–F4 workflow, staging application, schema and migrations, private export, providers and credentials, operational transfer, final acceptance.
- Transfer procedure: source, lockfile, commands, redacted `.env.example`, migrations, call/task/board/export rule versions, synthetic fixtures, CSV samples and limitations; invite the client to its own hosting and storage; rotate temporary secrets; remove developer access only after the client verifies calls, tasks/board, export and restore.
- The truthful description: **proposed MeetingLog typed-call/task-board pilot for one team**, until real evidence and client acceptance exist. Never say built, CRM-synced or delivered beyond what the evidence shows.
- Processors: client-chosen hosting, PostgreSQL, export storage. No AI, SMS, telephony or CRM provider.
- Known limits likely true: one team, typed notes only, one CSV template, no notifications, no realtime, no SLA.
- Versioning: `0.x` until the named signatory accepts; `1.0.0` is a human decision (`02-STANDARDS.md §S8`).

## Task
Document what exists, by reading the code, config, tests and evidence: `AS-BUILT.md` (modules, data model as migrated, roles and permission matrix as implemented, state machine, board columns as configured, export behaviour, audit, env variables, health endpoints, commands); `DATA-INVENTORY.md` (from `_state/DATA-INVENTORY.md`, verified against the schema; processors); `SECRETS-AND-ROTATION.md` (each secret, where stored, how to rotate, what breaks; names only, never values); `LIMITATIONS.md` (accepted limitations, open decisions, items needing counsel); `DEPENDENCIES.md` (from the audit); `CHANGELOG.md`. Where code differs from the docs, state the as-built fact and list the deviation with a link to the ADR if one exists, or propose one.

## Process
1. **Explore (read-only):** read the code, migrations, config and the evidence files; run `README.md` commands to confirm they work.
2. **Plan:** at most 6 bullets (documents, sources, deviations, risks).
3. **Tests first:** not applicable; verify every command you document by running it.
4. **Implement:** write the files; every fact traces to a path.
5. **Verify:** re-read each document against the code; confirm no secrets and no call text appear.
6. **Self-review the diff:** confirm only Produces files changed.

## Constraints
- Follow `01-AGENT-RULES.md`. Style recap: short factual sentences, real commands, no marketing language.
- Standards for this stage: `02-STANDARDS.md §S13` (as-built docs, ADRs for deviations, handover pack contents), `§S3` (data inventory and processors, counsel items), `§S8` (SemVer, changelog format).
- Do not build: code changes, new features, claims of compliance, delivery, payment or acceptance, edits to `HANDOVER.md`, `internal-files/` or other existing docs.
- No new dependencies.
- Never edit, skip or delete a test.
- Never include secret values, personal data or call text; use names and synthetic IDs only.
- Do not describe intended behaviour as built.
- Do not change protected files.

## Acceptance (done means)
- [ ] The five handover documents and `CHANGELOG.md` exist and match the code
- [ ] Every command documented has been run successfully
- [ ] Deviations from the docs are listed with ADR links or proposals
- [ ] No secret value, personal data or call text in any file
- [ ] Open items (ML-06, ML-07, counsel items) are listed as open, not hidden
- [ ] Only Produces files changed; `HANDOVER.md` unchanged
- [ ] `_state/PROGRESS.md` updated (prompt 72)

## Failure budget
If the same check still fails after 3 focused attempts, or progress stalls, stop. Report what you tried, what you observed and your best hypothesis. Do not keep looping, weaken a test, widen scope or add a workaround.

## Output contract
Finish with a **verification report**: (1) files changed, (2) exact commands run and their results, (3) case IDs now covered (none), (4) new dependencies (none), (5) assumptions made, (6) open questions, (7) human review focus: the permission matrix as documented, the secrets list, the limitations. Propose, but do not apply, edits to `docs/handover/HANDOVER.md`. Then propose a Conventional Commit message (`02-STANDARDS.md §S8`) such as `docs(handover): add as-built handover pack` and a PR description (summary, case IDs, test plan, security/privacy impact, AI-assistance record).

## Stop and ask if
Code and docs disagree in a way that changes a role's rights, a command fails, a secret value appears in any source file, or someone asks to mark delivery, payment or acceptance as done.
