# 00 — Playbook · MeetingLog (human guide)

This folder is a self-contained prompt suite for building MeetingLog with a coding agent. It needs only this repo (`docs/`, `internal-files/`, `ai-prompts/`). Nothing in it builds the product by itself: you feed the prompts to an agent one at a time and review each result.

## 1. Product, stack, gates

- **Product:** a small sales/service team records typed call notes, creates follow-up tasks with owner and due date, moves them on an internal board and exports approved tasks as a formula-safe CSV. No recording, transcript, CRM sync, telephony or notifications (`docs/product/SCOPE.md`). Budget ₹30,500, bounded pilot.
- **Stack (from the docs):** one Next.js full-stack app with server-side domain modules, PostgreSQL, npm. Prisma, TypeScript, the auth library, hosting and test tools are **not decided** in the docs; `10` records them as assumptions for owner approval.
- **Gates:** **M1** scope feasibility (F1 inputs, sample data, permissions; the "provider sandbox" wording does not apply because there is no provider). **M2** reviewable pilot (F1–F4 and failure handling on staging). **M3** handover (acceptance tests, repository, deployment instructions, restore evidence, named signatory acceptance).

## 2. Run order

Order is numeric with one exception: **`16` runs before any `20+` prompt** (it is already lower, but do not start a feature before `16` is merged). Start a fresh chat for each prompt unless the table says otherwise. Commit after each green stage.

| Prompt | Mode | Fresh chat | Attach | Expected artifact | Checkpoint question for you |
|---|---|---|---|---|---|
| `10-discovery-spec-lock` | Plan, read-only | yes | all `docs/`, `internal-files/request.md` | `_state/SPEC-LOCK.md` | Have the owners answered the 7 questions and approved or replaced each assumption? |
| `11-plan` | Plan | yes | SPEC-LOCK | `_state/PLAN.md` | Approve PLAN.md before running `12`? |
| `12-scaffold` | Agent | yes | PLAN | app skeleton, tooling, first commit | Do the real commands run on your machine? |
| `13-ci-guardrails` | Agent | yes | PLAN | CI workflow, PR template, CODEOWNERS | Are branch protection and reviewers set (human)? |
| `14-data-model` | Agent | yes | SPEC-LOCK, PLAN | schema, migrations, synthetic seed | Do constraints match ML-01, ML-02, ML-05 answers? |
| `15-auth-permissions` | Agent | yes | SPEC-LOCK (ML-03) | auth, sessions, role guards | Is the role matrix the one the team lead signed? |
| `16-cross-cutting-foundations` | Agent | yes | PLAN | logger, error envelope, health, helpers | Are logs free of call/task content? |
| `20-feature-F1` | Plan then Agent | yes | PILOT_SPEC §F1 | calls + tests (**golden example**) | Is this the style you want copied everywhere? |
| `21-feature-F2` | Plan then Agent | yes | §F2, F1 as anchor | tasks + assignment history | Are owner and due-date rules right? |
| `22-feature-F3` | Plan then Agent | yes | §F3 | board + transitions | Do columns and ties match ML-02? |
| `23-feature-F4` | Plan then Agent | yes | §F4 | CSV export | Do columns and filter match ML-04? |
| `24-audit-history-soft-delete` | Plan then Agent | yes | ML-05 | delete/restore, history view | Is who-sees-history right? |
| `33-files-and-storage` | Agent | yes | ML-04 | private export storage | Is the export store client-owned? |
| `35-background-work` | Agent | yes | ML-01/04/06 | retention purge script (only if approved) | Is scheduled deletion approved? |
| `38-ui-states-and-a11y` | Agent | yes | all screens | state and a11y sweep | |
| `39-privacy-consent-retention` | Plan then Agent | yes | ML-01/05/06 | data inventory, erase/correct hooks | Counsel review items noted? |
| `50`–`52` | Agent | yes each | PROGRESS | unit gap, integration, e2e tests | |
| `53-negative-security-privacy-tests` | Agent | **yes, mandatory** | docs only, not source | denial/redaction tests | Did a human read every test? |
| `54`, `55`, `56`, `57` | Agent | yes each | evidence doc | races, evidence, a11y, perf | |
| `60`–`63` | Review | `62` **yes, mandatory** | diff | fixes, findings, dependency audit | |
| `70`–`73` | Agent / docs | yes each | DEPLOYMENT, HANDOVER | staging, runbook, as-built pack, gate audit | Human does production, sign-off. |
| `90`–`93` | Utility | yes | as needed | bugfix, change request, resume, dependency | |

## 3. Traceability (acceptance case → prompt → level)

Case IDs `ML-F1-P` … `ML-F4-F` are from `docs/engineering/TESTING_STRATEGY.md`. `ML-X-01` … `ML-X-07` are derived IDs for the bullet checks under "State, permission and audit checks" and "Security and operational checks" in that file.

| Case | Primary prompt | Level | Also proven in |
|---|---|---|---|
| ML-F1-P | 20 | unit + integration | 52 (journey J1) |
| ML-F1-F | 20 | unit + integration | 53 |
| ML-F2-P | 21 | unit + integration | 52 (J1) |
| ML-F2-F | 21 | unit + integration | 53 |
| ML-F3-P | 22 | unit + integration | 52 (J1) |
| ML-F3-F | 22 | unit + integration | 53, 54 |
| ML-F4-P | 23 | unit + integration | 52 (J1) |
| ML-F4-F | 23 | unit + integration | 33, 53 |
| ML-X-01 transitions incl. reopen, delete/restore, export failure | 22, 24, 23 | unit + integration | 50, 51 |
| ML-X-02 rep vs owner vs lead on direct IDs, assignment, columns, export | 15 | unit (matrix) + integration | 53, 52 (J2) |
| ML-X-03 concurrent board moves and edits | 54 | integration | 22 |
| ML-X-04 CSV filter/columns/order/escaping/idempotent re-export | 23 | unit + integration | 54 |
| ML-X-05 anonymous/cross-team denied; worker cannot approve/reassign/delete | 15 | integration | 53 |
| ML-X-06 no call/task data in logs or URLs; audit and retention | 16, 24 | unit + integration | 39, 53 |
| ML-X-07 staging smoke, restore, one representative verification | 70, 71 | manual/ops | 55 |

E2E is limited to J1 (rep records a call, creates a task, moves it, approves it, exports) and J2 (task owner sees only assigned work and has no export), both in `52`.

## 4. Open-decision register

Run `10` first. The owner must answer before the gated prompts run. Nothing silently guesses an ID.

| ID | Decision | Owner | Blocks prompts |
|---|---|---|---|
| ML-01 | Call fields, required values, time zone, retention | Client team lead | 14, 20, 35, 39 |
| ML-02 | Statuses, columns, transitions, ordering/ties, done/approval | Client team lead | 14, 21, 22, 38 |
| ML-03 | Role permissions, assignment, export rights | Client team lead | 15, 20, 21, 22, 23, 24 |
| ML-04 | Approved filter, CSV columns, escaping, export retention | Client team lead | 14, 23, 33, 35 |
| ML-05 | Audit, soft delete/restore, history visibility | Client team lead | 14, 15, 20, 22, 23, 24, 35, 39, 71 |
| ML-06 | Fixtures, acceptance signatory, retention | Client owner | 33, 35, 39, 55, 57, 70, 71, 73 |
| ML-07 | Tax, revisions, warranty, support, IP | Studio lead + client owner | 73 (reported, not built) |

## 5. Human-only tasks

Client hosting, PostgreSQL and private export storage accounts (client pays directly); inviting the client rather than sharing passwords; production deployment and DNS; production secrets and their rotation; supplying synthetic fixtures; naming the acceptance signatory; ML-07 commercial terms; tax treatment; branch protection and reviewer assignment; CODEOWNERS names; approving any real call data in production; legal review (section 10); client sign-off and payment recording.

## 6. Operating the agent safely

Use a sandbox or dev container. Never auto-accept destructive commands. No production credentials or real call notes in any session. Keep `.env*` out of agent context with `.cursorignore` (created in `12`). Read every changed file before committing. Record the tool and model in each PR description, never in code.

## 7. Working rules

One long stage per chat. Use Plan Mode for `10`, `11`, `91` and the review prompts. Run `53` and `62` in fresh chats. If the agent drifts, revert and refine the prompt instead of patching with follow-ups. Update `_state/PROGRESS.md` after each stage.

## 8. Skipped prompts

- `30-integration-<provider>` — Skipped: no `INTEGRATION_CONTRACT*.md`; ADR-001 excludes CRM, telephony and notification connectors.
- `32-payments` — Skipped: the product takes no payments.
- `34-llm-features` — Skipped: no model calls; typed notes only.
- `36-realtime-or-live-updates` — Skipped: ADR-004 excludes real-time collaboration; stale boards are handled by version guards and refresh.

Kept but narrowed: `33` covers private CSV export storage only (no uploads exist); `35` covers only a retention purge and the restricted service identity, and only if ML-01/ML-04/ML-06 require scheduled deletion.

## 9. Known doc gaps and standards conflicts

1. `PILOT_SPEC.md` §F1 and `request.md` list participants/attendees, but the `CallRecord` model in `ARCHITECTURE.md` has no participants field. `10` asks; default is a bounded text field.
2. Docs say "single-team scope" yet require cross-team denial and carry `businessId`. Treat `businessId` as the team scope key and build isolation; one team in production.
3. `ML-F1-P` says a rep "sees it in the team list"; `ARCHITECTURE.md` says reps read own calls. Gated by ML-03.
4. `approved_or_done` merges two meanings; which status counts as "approved" for export is ML-02/ML-04.
5. "Worker/service" is a role, but all work is synchronous with no worker process. It is built as a restricted in-process capability set, not a queue.
6. Board columns appear both as a `BoardColumn` table and an env var `BOARD_COLUMNS`; same for call fields and the role matrix. Default: DB for columns, validated config for the rest; owner confirms.
7. `ADR-002` says soft delete never erases history; the privacy baseline requires erasure on request. Default: soft delete plus a separate, owner-approved hard-erase script that leaves audit rows content-free (`02-STANDARDS.md §S3`).
8. Evidence is to be kept in `TESTING_STRATEGY.md` per `HANDOVER.md`; `55` writes `docs/engineering/TEST_EVIDENCE.md` and proposes a link, without editing the existing file.
9. The M1 text mentions "provider sandbox success"; there is no provider. `73` reports it as not applicable and asks the owner.
10. Language (TypeScript), ORM (Prisma), auth mechanism, hosting and health-check paths are unstated or only "proposed".
11. Baseline S3 asks for notice and consent; the docs build no contact-facing consent flow and the contacts are third parties. No consent UI is built. Listed for counsel (section 10).
12. Audit-log retention versus the security-log retention in `02-STANDARDS.md §S3` and ML-05/ML-06 retention is undefined.

## 10. For the client's counsel / compliance review

Call notes about named customer contacts as personal data; notice and lawful basis for those contacts; retention periods and erasure requests; audit-log retention; processors (hosting, storage); breach-intimation steps; grievance contact; whether any call content is sensitive. The suite builds technical measures only and claims no compliance.
