# 57 — Performance smoke · MeetingLog

**Stage:** Test
**Mode:** Agent  ·  **Fresh chat:** yes
**Run after:** `51-integration-tests`, `38-ui-states-and-a11y`
**Attach / @-reference:** `docs/product/PRD.md` (non-functional baseline), `docs/operations/DEPLOYMENT.md` (monitoring), `docs/architecture/ARCHITECTURE.md`, `01-AGENT-RULES.md`, `02-STANDARDS.md` (§S6, §S12), `_state/PLAN.md`, `_state/SPEC-LOCK.md` (ML-06 volumes)
**Anchor:** none
**Gate:** ML-06 (representative volumes) closed or approved assumption; defaults below apply otherwise
**Human inputs needed:** confirm the volumes (users, calls, tasks) or accept the defaults
**Produces:** `_state/PERF-RESULTS.md`, a seed-volume script, any missing index migrations (new migration files only), small query fixes. No protected files other than new migrations.

## Role
You are a senior engineer checking that MeetingLog stays fast for one team's data without over-engineering.

## Context
- Baseline workload is one team, not an enterprise CRM; no availability or response-time SLA is sold (`PRD.md`). The numbers below are smoke targets.
- Default volumes if ML-06 is open (mark `ASSUMPTION`): 8 users, 2,000 calls, 6,000 tasks, 200 exports; two synthetic teams.
- Hot queries: call list by team and `calledAt` with pagination; board grouped by column with deterministic order; tasks by owner and due date; approved-task export selection; history for one call or task; audit by actor and time.
- Export is synchronous: it must finish within the host's request limit for the largest approved set on the default volume.
- `02-STANDARDS.md §S12`: LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1 on a throttled mid-range phone profile; API p95 under 500 ms on staging data.
- Indexes already created in `14`: foreign keys, board lookup, owner and due date, calls by time.

## Task
Create a script that seeds the default volumes of synthetic data in a disposable database. Run `EXPLAIN (ANALYZE, BUFFERS)` on each hot query and record plans; add a missing index through a new migration only if a plan shows a sequential scan on a large table that an index would fix. Check for N+1 patterns by counting queries on the call list, board and history endpoints. Run a small load smoke (a handful of concurrent users for about a minute, using a tool already approved in `PLAN.md` or a short script) against the board, list and export endpoints and record p50 and p95. Measure web vitals on the call list, board and export screens with a throttled mobile profile. Record every command and number in `_state/PERF-RESULTS.md`.

## Process
1. **Explore (read-only):** read the queries and indexes; list the hot paths.
2. **Plan:** at most 6 bullets (seeding, queries, load, vitals, risks).
3. **Tests first:** add a failing test for any N+1 you find (query-count assertion), then fix.
4. **Implement:** the smallest index or query change that fixes a measured problem; never optimise without a number.
5. **Verify:** rerun the measurement; run format, lint, typecheck, tests, `npm audit`.
6. **Self-review the diff:** list files outside Produces.

## Constraints
- Follow `01-AGENT-RULES.md`. Style recap: change only what a measurement justifies, short comments with the measured reason.
- Standards for this stage: `02-STANDARDS.md §S12` (vitals, p95, EXPLAIN, small load sized to one team), `§S6` (indexes on foreign keys and hot lookups, pagination caps, no N+1), `§S5` (no false success on timeouts).
- Do not build: caching layers, queues, read replicas, background export, CDN, performance dashboards, scale beyond one team.
- No new dependencies beyond `PLAN.md`; a load tool only if the plan names it.
- Never edit, skip, delete or loosen an existing test; never edit an applied migration.
- Run only against a disposable database and local or staging with synthetic data; never against production.
- Do not change protected files other than adding migrations.
- Report results honestly: write `NOT RUN` for anything not measured.

## Acceptance (done means)
- [ ] Plans for every hot query are recorded; no unexplained sequential scan on a large table
- [ ] No N+1 on call list, board or history (query-count tests)
- [ ] Load smoke p50 and p95 recorded; p95 under 500 ms on default volume, or the shortfall is reported
- [ ] Web vitals on three screens recorded on a throttled mobile profile
- [ ] Largest approved export completes within the host limit
- [ ] Format, lint, typecheck, tests and audit pass
- [ ] `_state/PERF-RESULTS.md` has commands and numbers; `_state/PROGRESS.md` updated (prompt 57)

## Failure budget
If the same check still fails after 3 focused attempts, or progress stalls, stop. Report what you tried, what you observed and your best hypothesis. Do not keep looping, weaken a test, widen scope or add a workaround.

## Output contract
Finish with a **verification report**: (1) files changed, (2) exact commands run and their results, (3) case IDs now covered (none; supports the release gate), (4) new dependencies (should be "none"), (5) assumptions made, (6) open questions, (7) human review focus: any new migration, the plans, the load numbers. Then propose a Conventional Commit message (`02-STANDARDS.md §S8`) such as `perf: add indexes and record smoke results` and a PR description (summary, case IDs, test plan, security/privacy impact, AI-assistance record).

## Stop and ask if
A target cannot be met without a design change, volumes are not agreed and the defaults look wrong, the only available database is not disposable, or a load tool is not in `PLAN.md`.
