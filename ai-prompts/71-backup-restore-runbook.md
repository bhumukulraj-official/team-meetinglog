# 71 — Backup, restore drill and incident runbook · MeetingLog

**Stage:** Ship
**Mode:** Agent (staging only)  ·  **Fresh chat:** yes
**Run after:** `70-deployment-staging`
**Attach / @-reference:** `docs/operations/DEPLOYMENT.md` (backups, retention, monitoring, incident runbook), `docs/handover/HANDOVER.md`, `docs/engineering/TESTING_STRATEGY.md` (operational checks), `01-AGENT-RULES.md`, `02-STANDARDS.md` (§S3, §S5), `_state/SPEC-LOCK.md`, `_state/DATA-INVENTORY.md`
**Anchor:** none
**Gate:** ML-06 (retention, `BACKUP_RETENTION_DAYS`, acceptance signatory) and ML-05 (audit retention) closed or approved assumptions
**Human inputs needed:** the client's backup storage and owner; approval of the retention periods; the client's incident contact and escalation route
**Produces:** `docs/operations/RUNBOOK.md` (new file), a backup script and restore script in `scripts/` (one-off scripts, not endpoints), `_state/RESTORE-DRILL.md`.

## Role
You are a senior engineer who makes MeetingLog recoverable and gives the client a usable incident runbook.

## Context
- Proposed baseline until ML-06 closes: daily encrypted PostgreSQL and private-export backups, seven daily copies, stored separately from production credentials (`DEPLOYMENT.md`). Mark it `ASSUMPTION` if still open.
- A restore of at least one isolated sample must be done before M3 and after material schema changes. No recovery point or time is sold as an SLA.
- The client team lead or technical contact owns backups and call/task/audit retention.
- Incident classes in `DEPLOYMENT.md`: incorrect call/task/board state; call/task exposure; bad deploy or migration; database or storage outage.
- Breach readiness (`02-STANDARDS.md §S3`): the client must be able to inform affected persons and the Data Protection Board without delay, with a detailed report within 72 hours; audit logs must answer what, when, how many, which data. Security logs retained one year where Rule 6 applies, without personal data.
- Monitoring watches call/task save errors, board conflicts, export failures, audit growth, database health and backup age, alerting through one client-approved channel without payloads.
- Case `ML-X-07` (restore portion) is proven here.

## Task
(1) Write a backup script and a restore script that run as one-off commands, take the connection from environment variables, never print secrets, and work on staging only unless a human runs them elsewhere. (2) Run a restore drill: back up staging, restore into an isolated database, verify a representative call, its tasks, board position, an export batch and the audit trail match (counts and a version check; report with IDs, not content), and record the commands, timings and result in `_state/RESTORE-DRILL.md`. (3) Write `docs/operations/RUNBOOK.md` covering backup ownership, restore steps, the four incident classes with concrete queries on `AuditEntry` and `TaskEvent` for "what, when, how many, which records", a breach-intimation checklist for the client (counsel to confirm obligations), key rotation, and who to contact (placeholders marked as human-supplied).

## Process
1. **Explore (read-only):** read the docs, the schema and the staging runbook.
2. **Plan:** at most 6 bullets (scripts, drill, runbook sections, risks). Stop if staging or a backup target is missing.
3. **Tests first:** write a test that creates synthetic data, backs up, wipes a disposable database, restores and compares record counts and versions; show it fails before the scripts exist.
4. **Implement:** the smallest scripts that pass; encrypt at rest as the plan states.
5. **Verify:** run the drill on staging data; run format, lint, typecheck, tests, `npm audit`.
6. **Self-review the diff:** no secrets, no content in logs or evidence.

## Constraints
- Follow `01-AGENT-RULES.md`. Style recap: small scripts, explicit failure messages, no hidden endpoints.
- Standards for this stage: `02-STANDARDS.md §S5` (backups exist and a restore is drilled and recorded, admin tasks are scripts), `§S3` (breach readiness, retention, no personal data in logs), `§S1` (secrets from environment only).
- Do not build: a backup service, cloud-specific provisioning beyond what the client's host needs, a monitoring stack, SLAs, legal notices, any claim of compliance.
- No new dependencies beyond `PLAN.md`.
- Never edit, skip or delete a test.
- Never run restore over a non-disposable database; restore only into an isolated database. Never use real call data or production credentials.
- Do not change protected files.
- State clearly in the runbook that legal obligations are for the client and its counsel to confirm.

## Acceptance (done means)
- [ ] Backup and restore scripts exist, read config from the environment and print no secrets
- [ ] Restore drill into an isolated database is recorded with commands, timings, counts and a version check (`ML-X-07` restore portion)
- [ ] `RUNBOOK.md` covers the four incident classes, audit queries, breach checklist and rotation, with human-supplied contacts marked
- [ ] A test proves backup then restore preserves counts and versions on synthetic data
- [ ] Format, lint, typecheck, tests and audit pass
- [ ] No secrets or call text in the diff or evidence
- [ ] `_state/PROGRESS.md` updated (prompt 71)

## Failure budget
If the same check still fails after 3 focused attempts, or progress stalls, stop. Report what you tried, what you observed and your best hypothesis. Do not keep looping, weaken a test, widen scope or add a workaround.

## Output contract
Finish with a **verification report**: (1) files changed, (2) exact commands run and their results, (3) case IDs now covered (`ML-X-07`), (4) new dependencies (none), (5) assumptions made, (6) open questions, (7) human review focus: the scripts, the drill evidence, the breach checklist. List items for the client's counsel: breach-intimation duties, retention periods, processor terms. Then propose a Conventional Commit message (`02-STANDARDS.md §S8`) such as `docs(ops): add backup scripts, runbook and restore drill` and a PR description (summary, case IDs, test plan, security/privacy impact, AI-assistance record).

## Stop and ask if
No backup target exists, ML-06 retention is open and the client has not accepted the baseline, a restore would overwrite a non-disposable database, or real data or credentials would be required.
