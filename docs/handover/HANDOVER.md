# Handover — MeetingLog

**Handover checklist. No delivery, payment, source transfer or client acceptance has occurred.** Budget: ₹30,500 provisional, not proof of paid work.

## Deliverable register

| Item | Current status | Evidence required |
|---|---|---|
| Approved request/quote/agreement | Not supplied | Signed scope, price/tax, revisions, support and schedule |
| Source repository and license/IP terms | Not built / not agreed | Real repository/archive, version/commit, dependency notices |
| F1–F4 workflow | Not implemented | Sanitized demonstration and pass/fail evidence for typed calls, tasks, internal board and approved CSV export |
| Live/staging application | Not deployed | HTTPS URL, rep/task-owner/team-lead access and smoke result |
| Database/schema and migrations | Proposed only | Migration files, export and tested isolated restore |
| Private approved-task export | Not configured | CSV sample, approved filter, access policy and retention |
| Providers and credentials | Not configured | Client-owned hosting/storage billing and rotated secrets; no CRM/telephony/recording provider |
| Operational transfer | Not performed | Commands, backup owner, monitoring and incident runbook |
| Final client acceptance | Not recorded | Named team lead signatory and approval date |

## Product-specific artifacts to verify

- Typed call records with approved fields/required values/time zone and retention; no recording/transcription.
- Tasks with owner/due date and internal board statuses/columns/transitions/ordering/ties/done/approval semantics.
- Rep/task-owner/team-lead permissions, assignment/reassignment and export rights evidence.
- Approved-task CSV export with filter, columns, formula escaping and retention.
- Edit/delete/restore audit, soft-delete behavior and history visibility; cross-team/owner access is denied.

## Open integration/compliance gates

- ML-01: call fields, required values, time zone and retention — Client team lead — **Open — blocker**.
- ML-02: task statuses, board columns, transitions, ordering/ties and done/approval semantics — Client team lead — **Open — blocker**.
- ML-03: rep, task-owner and team-lead permissions, assignment/reassignment and export rights — Client team lead — **Open — blocker**.
- ML-04: approved-task filter, CSV columns, formula escaping and export retention — Client team lead — **Open — blocker**.
- ML-05: edit/delete/restore audit, soft-delete behavior and history visibility — Client team lead — **Open — blocker**.
- ML-06: representative calls/tasks/users, acceptance signatory and retention — Client owner — **Open — blocker**.
- ML-07: tax, revisions, warranty/support/cancellation and IP terms — Studio lead + Client owner — **Open — commercial gate**.

## Source and access transfer procedure

Transfer the actual source, lockfile, proposed commands, redacted `.env.example`, migrations, call/task/board/export rule versions, synthetic fixtures, CSV samples and known limitations. Invite the client to its own hosting/storage rather than emailing passwords. Rotate temporary secrets and remove developer access only after the client verifies calls, tasks/board, export and restore. Confirm call/task/board/export/audit retention and deletion obligations.

## Acceptance evidence and publication

Retain sanitized F1–F4 pass/fail records, fixture IDs, call/task/board/export versions, hand-check results, environment and reviewer/timestamp in `../engineering/TESTING_STRATEGY.md`. Current truthful description: **proposed MeetingLog typed-call/task-board pilot for one team**. Do not call it built, CRM-synced or delivered until real evidence and client acceptance exist. A public case study needs explicit consent, scrubbed call/task data, licensed assets and real links; publish a curated draft, not this private handover bundle.

## Required decisions before contract

Name the acceptance owner; confirm call/task/board/permissions/export/audit rules, retention, supported environment, exclusions and tax; agree warranty/support/revision count, final IP/license terms and payment release criteria. Document unresolved limitations before acceptance instead of treating unchecked tasks as delivered.
