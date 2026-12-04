# 70 — Deployment to staging · MeetingLog

**Stage:** Ship
**Mode:** Agent (staging only)  ·  **Fresh chat:** yes
**Run after:** `55-test-evidence-register`, `61`, `62`, `63`; all F1–F4 tests green on `main`
**Attach / @-reference:** `docs/operations/DEPLOYMENT.md`, `docs/engineering/TESTING_STRATEGY.md` (security and operational checks), `docs/handover/HANDOVER.md`, `README.md` (Development commands), `01-AGENT-RULES.md`, `02-STANDARDS.md` (§S5, §S9), `_state/SPEC-LOCK.md`, `_state/PLAN.md`
**Anchor:** none
**Gate:** ML-06 (hosting choice, synthetic fixtures, retention, signatory) closed or approved; ML-01 to ML-05 values approved for the staging configuration
**Human inputs needed:** the client's staging host, HTTPS, PostgreSQL and private export storage accounts (client pays); secrets entered by a human into the host's secret store; approval to deploy. **Production is human-only.**
**Produces:** a deploy and rollback procedure in `docs/operations/STAGING-RUNBOOK.md` (new file), staging smoke script, `.env.example` updates if variables changed, a recorded smoke result in `_state/STAGING-SMOKE.md`. Protected files only with approval: Docker or host configuration if the plan uses it.

## Role
You are a senior engineer deploying MeetingLog to a staging environment exactly as `DEPLOYMENT.md` describes, with synthetic data only.

## Context
- Runtime: one Next.js full-stack app with server-side modules and PostgreSQL (`DEPLOYMENT.md`). Staging mirrors production but uses separate synthetic teams, a separate database and a separate export prefix.
- Proposed sequence: pin Node and dependencies; `npm ci`; `npm test`; `npm run build`; provision PostgreSQL and private export storage; back up before migration; controlled migration (docs propose `npx prisma migrate deploy`; use what the repo really has); deploy staging with `npm run start` behind HTTPS; run F1–F4 smoke and failure cases; verify typed call record/version/audit, task owner and due date, board columns/transitions/ties, approved-task CSV filter/columns/escaping and edit/delete/restore history; confirm no recording, CRM or telephony call happens and cross-team and owner access is denied; record version, migration and smoke result.
- Rollback: keep the previous release; schema rollback may need a forward fix or restore.
- There is no external provider, so there is no sandbox-onboarding step; the "provider-specific readiness" in the docs is the F1–F4 verification above.
- Case `ML-X-07` (staging smoke) is proven here; restore evidence comes from `71`.

## Task
Write `docs/operations/STAGING-RUNBOOK.md` with the real commands, then deploy to staging if the human supplies access: run the migration step separately from the app start, seed only synthetic users, run readiness and liveness checks, run a smoke script covering F1–F4 happy paths and these failures: invalid call fields, invalid task transition, unauthorised assignment, unauthorised export, failed export then retry, soft delete and restore. Record outputs, commit hash, migration version and timestamp in `_state/STAGING-SMOKE.md`. Write the rollback steps and the forward-fix note.

## Process
1. **Explore (read-only):** read the docs and the repo's real commands; list every variable the app needs from `.env.example`.
2. **Plan:** at most 6 bullets (steps, secrets handling, smoke, rollback, risks). Stop if access is not supplied.
3. **Tests first:** write the smoke script and run it against local; show the failure cases fail correctly before deploying.
4. **Implement:** follow the sequence; stop at the first failure.
5. **Verify:** run the smoke on staging; confirm anonymous and cross-team requests are denied there; confirm logs have no call text.
6. **Self-review the diff:** list files outside Produces.

## Constraints
- Follow `01-AGENT-RULES.md`. Style recap: runbook steps are real commands, not proposals.
- Standards for this stage: `02-STANDARDS.md §S5` (env separation, migration as its own step, back up first, rollback written, graceful failure, no false success), `§S1` (secrets from environment only, HTTPS, headers), `§S9` (definition of done).
- Do not build: production deployment, DNS changes, monitoring stacks, new features, anything not in `DEPLOYMENT.md`.
- No new dependencies.
- Never edit, skip or delete a test.
- Never paste secrets into a chat or a file; the human enters them in the host's secret store. Never use real call notes or real users; staging is synthetic only.
- Never run a migration without a fresh backup of the staging database. Never touch a production database.
- Do not change protected files except where the plan and the human approve.

## Acceptance (done means)
- [ ] `STAGING-RUNBOOK.md` lists the real install, migrate, start, smoke and rollback commands
- [ ] Staging runs behind HTTPS with migration applied as a separate step
- [ ] Smoke passes for F1–F4 happy paths and the failure cases above; results recorded with commit hash and timestamp (`ML-X-07` smoke portion)
- [ ] Anonymous and cross-team access denied on staging; logs and URLs hold no call text
- [ ] Rollback and forward-fix steps are written
- [ ] No secrets or real data in the diff or the smoke file
- [ ] `_state/PROGRESS.md` updated (prompt 70)

## Failure budget
If the same check still fails after 3 focused attempts, or progress stalls, stop. Report what you tried, what you observed and your best hypothesis. Do not keep looping, weaken a test, widen scope or add a workaround.

## Output contract
Finish with a **verification report**: (1) files changed, (2) exact commands run and their results, (3) case IDs now covered (`ML-X-07` smoke part), (4) new dependencies (none), (5) assumptions made, (6) open questions, (7) human review focus: the runbook, the migration step, secret handling, the smoke results. List human-only steps: production deployment, DNS, production secrets, client approval. Then propose a Conventional Commit message (`02-STANDARDS.md §S8`) such as `docs(ops): add staging runbook and smoke results` and a PR description (summary, case IDs, test plan, security/privacy impact, AI-assistance record).

## Stop and ask if
Staging access or HTTPS is missing, ML-06 is open, a secret would need to be pasted into a session, the database has no backup, a migration would run on anything but staging, or someone asks for production deployment.
