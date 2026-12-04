# PROGRESS · MeetingLog

Build agents update this file at the end of every stage. Statuses: `NOT STARTED`, `IN PROGRESS`, `DONE`, `BLOCKED`. Case status: `NOT RUN`, `PASS`, `FAIL` (only with a recorded run in `docs/engineering/TEST_EVIDENCE.md`).

## Prompts

| Prompt | Status | Commit / PR | Notes |
|---|---|---|---|
| 10-discovery-spec-lock | NOT STARTED | | |
| 11-plan | NOT STARTED | | |
| 12-scaffold | NOT STARTED | | |
| 13-ci-guardrails | NOT STARTED | | |
| 14-data-model | NOT STARTED | | |
| 15-auth-permissions | NOT STARTED | | |
| 16-cross-cutting-foundations | NOT STARTED | | |
| 20-feature-F1 | NOT STARTED | | |
| 21-feature-F2 | NOT STARTED | | |
| 22-feature-F3 | NOT STARTED | | |
| 23-feature-F4 | NOT STARTED | | |
| 24-audit-history-soft-delete | NOT STARTED | | |
| 33-files-and-storage | NOT STARTED | | |
| 35-background-work | NOT STARTED | | |
| 38-ui-states-and-a11y | NOT STARTED | | |
| 39-privacy-consent-retention | NOT STARTED | | |
| 50-unit-test-gap-pass | NOT STARTED | | |
| 51-integration-tests | NOT STARTED | | |
| 52-e2e-acceptance | NOT STARTED | | |
| 53-negative-security-privacy-tests | NOT STARTED | | |
| 54-concurrency-idempotency-resilience | NOT STARTED | | |
| 55-test-evidence-register | NOT STARTED | | |
| 56-accessibility-and-responsive-checks | NOT STARTED | | |
| 57-performance-smoke | NOT STARTED | | |
| 60-self-review-and-human-pass | NOT STARTED | | |
| 61-security-review | NOT STARTED | | |
| 62-independent-review | NOT STARTED | | |
| 63-supply-chain-and-license-audit | NOT STARTED | | |
| 70-deployment-staging | NOT STARTED | | |
| 71-backup-restore-runbook | NOT STARTED | | |
| 72-handover-docs | NOT STARTED | | |
| 73-release-gate-audit | NOT STARTED | | |
| 90-bugfix, 91-change-request, 92-resume-context, 93-dependency-update | NOT STARTED | | utilities, run when needed |

Skipped by design: 30 (no integration contract), 32 (no payments), 34 (no LLM), 36 (no realtime).

## Acceptance cases

`ML-F*` IDs come from `docs/engineering/TESTING_STRATEGY.md`. `ML-X-*` are derived IDs for its "State, permission and audit checks" and "Security and operational checks" bullets.

| Case | Owning prompt | Level | Also proven in | Status |
|---|---|---|---|---|
| ML-F1-P | 20 | unit + integration | 52 | NOT RUN |
| ML-F1-F | 20 | unit + integration | 53 | NOT RUN |
| ML-F2-P | 21 | unit + integration | 52 | NOT RUN |
| ML-F2-F | 21 | unit + integration | 53 | NOT RUN |
| ML-F3-P | 22 | unit + integration | 52 | NOT RUN |
| ML-F3-F | 22 | unit + integration | 53, 54 | NOT RUN |
| ML-F4-P | 23 | unit + integration | 52 | NOT RUN |
| ML-F4-F | 23 | unit + integration | 33, 53 | NOT RUN |
| ML-X-01 transitions, reopen, delete/restore, export failure | 22, 23, 24 | unit + integration | 50, 51 | NOT RUN |
| ML-X-02 rep vs owner vs lead on direct IDs, assignment, columns, export | 15 | unit + integration | 52, 53 | NOT RUN |
| ML-X-03 concurrent board moves and edits | 54 | integration | 22 | NOT RUN |
| ML-X-04 CSV filter, columns, order, escaping, idempotent re-export | 23 | unit + integration | 54 | NOT RUN |
| ML-X-05 anonymous/cross-team denied; worker cannot approve/reassign/delete | 15 | integration | 53 | NOT RUN |
| ML-X-06 no call/task data in logs or URLs; audit and retention | 16, 24 | unit + integration | 39, 53 | NOT RUN |
| ML-X-07 staging smoke, restore, representative verification | 70, 71 | manual | 55 | NOT RUN |

E2E journeys (prompt 52): J1 rep records call, creates task, moves, approves, exports. J2 task owner sees only assigned work and cannot export.

## Decisions and deviations

(empty — add ADR links and dated notes here)
