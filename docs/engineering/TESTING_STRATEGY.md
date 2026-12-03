# Testing and acceptance — MeetingLog

Status: **cases defined; execution not yet recorded**. Use synthetic team users, calls and tasks. Every case needs fixture, environment, result, timestamp, reviewer and sanitized evidence.

## Feature acceptance cases

| ID | Feature | Pass case | Fail case |
|---|---|---|---|
| ML-F1-P / ML-F1-F | Typed call records | **Pass:** a rep creates a valid typed call with author/time zone/version and sees it in the team list. | **Fail:** invalid fields or stale version leaves the prior record unchanged; task owner/anonymous cannot create/read unrelated calls; cross-team access is denied; no recording/transcription occurs. |
| ML-F2-P / ML-F2-F | Tasks/owner/due | **Pass:** an authorized user creates a task linked to a call with a valid team owner, due date and initial status. | **Fail:** invalid owner/date/status or stale call leaves the task unchanged; task owner cannot reassign/edit others; anonymous/cross-team access is denied. |
| ML-F3-P / ML-F3-F | Internal board | **Pass:** authorized users move tasks through configured columns with version/audit and deterministic ordering. | **Fail:** invalid transition or stale version leaves the prior column unchanged; task owner cannot move unassigned tasks/change columns; anonymous/cross-team access is denied. |
| ML-F4-P / ML-F4-F | Approved CSV export | **Pass:** the approved filter produces CSV with task/call reference, owner, due/status and approved columns with formula escaping. | **Fail:** no approved tasks is a true empty state; export failure is retryable and leaves tasks unchanged; task owner/anonymous cannot export unless granted; cross-team export is denied. |

## State, permission and audit checks

- Verify every transition in `PILOT_SPEC.md` §"State and action rules", including reopen, soft delete/restore and export failure.
- Test rep versus task owner versus team lead on direct IDs, assignment/reassignment, board columns and export rights.
- Test concurrent board moves and call/task edits; stale versions cannot overwrite silently.
- Verify CSV filter/columns/order/formula escaping and idempotent re-export; deleted records follow ML-05.

## Security and operational checks

- Anonymous/cross-team users cannot read calls, tasks, board or exports; worker cannot approve/reassign/delete.
- Call/task data is absent from logs/public URLs; edit/delete audit and retention are verified.
- Staging smoke, backup restore and one representative call/task/board/export verification are recorded before M3.

## Release gate / evidence register

No unresolved critical/high security, cross-team access, task-integrity, audit-loss or data-loss defect is accepted. The team lead approves F1–F4, fields/columns/permissions/export/audit rules and exclusions. All current results are **NOT RUN**.

| Evidence item | Required record |
|---|---|
| Test execution | Test ID, fixture ID, environment, result, timestamp and reviewer |
| Call/task evidence | Call/task version, owner/assignment, board transition and audit |
| Export evidence | Export ID, approved filter/columns, formula escaping and retry result |
| Handover | Accepted limitations, retention owner and client signatory |
