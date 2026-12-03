# Product requirements — MeetingLog

Status: proposed for client confirmation. Budget envelope: ₹30,500. BRD, per-feature behavior and open decisions: `PILOT_SPEC.md`.

## Business need and payer

Small teams lose call notes and follow-up tasks across notebooks and chat. The buyer is one sales/service team lead; the buyer pays the studio **₹30,500** and pays hosting directly. Today a rep types notes after a call, assigns follow-ups in chat and exports approved tasks manually. The job is to keep typed call records, create tasks with owner/due date, manage an internal board and export approved tasks as CSV. The buyer can show a call-to-task trail and an approved handoff without CRM sync or call recording.

## Users and intended result

- **Rep/operator:** creates/edits own call records, creates tasks, assigns owners under the approved rule, manages the board and exports.
- **Task owner:** views assigned tasks and updates status/notes if granted; cannot read unrelated calls, reassign or export unless granted.
- **Team lead/admin:** manages members, board columns and all team records/exports if included in the role matrix.
- **Worker/service:** computes due/overdue projections and renders CSV; cannot approve, reassign or delete.
- **Anonymous/public:** no access. See `PILOT_SPEC.md` for the permission matrix.

## Pilot functional requirements

1. **F1:** Create typed call records with author, time zone, notes, outcome and version history.
2. **F2:** Create tasks linked to calls with owner, due date, status and assignment history.
3. **F3:** Manage an internal board with configured columns, valid transitions and concurrency guards.
4. **F4:** Export approved tasks as a formula-safe CSV with approved filter/columns and idempotent export IDs.

## Main user journey

A rep records a typed call and creates tasks with owners/due dates. The team moves tasks across the internal board and approves/completes them. An authorized user exports the approved task set. Edits, assignments, deletes and restores are audited. No CRM sync, recording, transcription or external notification occurs.

Domain lifecycle proposal: `call_recorded → task_open → in_progress → approved_or_done`.

## Acceptance and success evidence

- Demonstrate F1–F4 using the pass/fail cases in `../engineering/TESTING_STRATEGY.md`; retain sanitized evidence in the handover checklist.
- Prove role/ownership permissions, concurrent board moves, edit/delete/restore audit, approved export filters and formula escaping.
- Prove a task owner cannot reassign/access unrelated calls and a failed export leaves tasks unchanged.
- No CRM sync, call recording, transcription, telephony or external notification claim. Agree numeric targets using representative calls/tasks before acceptance.

## Dependencies and launch constraints

- The client supplies call fields, task statuses/board columns, owner permissions, CSV columns, edit/delete audit and time zone (`PILOT_SPEC.md` §3).
- One team, typed call records only, one internal board, one CSV template and one production environment.
- No CRM sync, call recording, transcription, telephony or external notifications.

## Non-functional baseline

Use HTTPS, server-side secrets, least-privileged team/owner access, version guards, input limits and audit trails for important writes. UI must expose empty/loading/error states, keyboard-accessible controls and mobile-readable board/task screens. Baseline workload is one team, not an enterprise CRM. Availability, response-time and recovery SLAs are not sold at this price.

## Decisions required before build

See `PILOT_SPEC.md` §3. ML-01 through ML-06 are unresolved build/acceptance blockers; ML-07 is a commercial gate.
