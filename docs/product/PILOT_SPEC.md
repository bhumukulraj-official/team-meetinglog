# Pilot specification — MeetingLog

Status: **Proposed for client confirmation**. Price: **₹30,500**. Buyer: small sales/service team. This file supplies the BRD, FRD-level behavior and open-decision register. `PRD.md` remains the feature source; `SCOPE.md` remains the commercial boundary.

## 1. Business requirements (BRD)

### Business need, payer and current workflow

Small teams lose call notes and follow-up tasks across notebooks and chat. The buyer is one sales/service team lead; the buyer pays the studio **₹30,500** and pays hosting directly. Today a rep types notes after a call, assigns follow-ups in chat and exports approved tasks manually. The job is to keep typed call records, create tasks with owner/due date, manage an internal board and export approved tasks as CSV. The buyer can show a call-to-task trail and an approved handoff without CRM sync or call recording. Success means F1–F4 pass, task ownership/permissions are clear, edits/deletes are audited and exports match the approved filter/columns.

Current cost baseline to confirm before M1: calls/tasks per week, rep admin minutes, missed follow-ups and current CRM/task-tool spend. No numeric productivity or sales improvement is claimed.

### Constraints and assumptions

One team, typed call records only, one internal board, one CSV template and one production environment. No CRM sync, call recording, transcription, telephony or external notifications. The client supplies call fields, task statuses/board columns, owner permissions, CSV columns, edit/delete audit and time zone. Task owners may be distinct users; if the client chooses one rep only, the owner role collapses to that rep.

## 2. FRD-level behavior

### Roles and permissions

- **Rep/operator:** creates/edits own call records, creates tasks, assigns owners under ML-03, manages the board and exports approved tasks.
- **Task owner:** views assigned tasks and updates status/notes if granted; cannot read unrelated calls, reassign or export unless granted.
- **Team lead/admin:** manages members, board columns and all team records/exports if included in ML-03.
- **Worker/service:** computes due/overdue projections and renders CSV; cannot approve tasks, change ownership or delete records.
- **Anonymous/public:** no access to calls, tasks, board or exports.

### F1 — Create typed call records

- **Actor:** Rep/operator.
- **Input:** call date/time/time zone, contact/company label, participants, typed notes and optional outcome.
- **Output:** `CallRecord` with author, timestamps and version.
- **Validation:** required call fields, bounded notes, valid time zone and safe text; no audio/recording/transcription.
- **Empty state:** no calls shows an empty list and a create-record action.
- **Error state:** invalid fields or stale version leaves the prior record unchanged and shows field errors.
- **Permission failure:** task owner/anonymous cannot create or read unrelated calls; cross-team access is denied.

### F2 — Create tasks with owner and due date

- **Actor:** Rep/operator or team lead under ML-03.
- **Input:** linked call, task title/notes, owner, due date/time zone and initial status.
- **Output:** `Task` with owner, due date, status and assignment history.
- **Validation:** required title/owner/due date, owner belongs to the team, valid status and bounded notes.
- **Empty state:** no tasks shows an empty board/list and an add-task action.
- **Error state:** invalid owner/date/status or stale call leaves the prior task unchanged and shows a retryable error.
- **Permission failure:** task owner cannot reassign or edit others' tasks; anonymous/cross-team task access is denied.

### F3 — Manage internal board

- **Actor:** Rep/team lead; task owner updates assigned status if granted.
- **Input:** board column/status, task ID, optional note and version.
- **Output:** task in the approved column with status/assignment/edit history.
- **Validation:** only configured columns/transitions, valid owner and version guard; board order/tie rule is ML-02.
- **Empty state:** no tasks in a column shows a true empty column.
- **Error state:** invalid transition or stale version leaves the task in its prior column and asks for refresh.
- **Permission failure:** task owner cannot move unassigned tasks or change columns; anonymous/cross-team board access is denied.

### F4 — Export approved tasks as CSV

- **Actor:** Rep/team lead with export permission.
- **Input:** approved filter/status/date range, columns and export action.
- **Output:** `ExportBatch` CSV with task/call reference, owner, due/status and approved fields.
- **Validation:** only approved tasks and the operator's team are included; columns are bounded and formula-escaped; export is idempotent by export ID.
- **Empty state:** no approved tasks produces a true empty export state.
- **Error state:** export failure is visible/retryable and does not alter tasks.
- **Permission failure:** task owner/anonymous cannot export unless granted; cross-team export is denied.

### State and action rules

`call_recorded → task_open → in_progress → approved_or_done`; task status columns are finalized in ML-02.

- Call creation: creates `call_recorded`; edits create a version and preserve audit under ML-05.
- Task creation from a call: creates `task_open` and links the call; assignment/reassignment is audited.
- Board movement: `task_open → in_progress → approved_or_done` under the configured columns; invalid/stale transitions are rejected.
- Approval/done: an authorized rep/lead marks the approved terminal state; reopening requires a reason and preserves prior history.
- Export includes only the approved filter/status and is idempotent by export ID; failed export leaves task state unchanged.
- Soft delete/restore under ML-05 preserves audit and excludes deleted records from active board/export unless explicitly included.

## 3. Open decisions

| ID | Decision | Owner | Status | Due gate / build impact |
|---|---|---|---|---|
| ML-01 | Call fields, required values, time zone and retention | Client team lead | **Open — blocker** | M1; blocks F1 |
| ML-02 | Task statuses, board columns, transitions, ordering/ties and done/approval semantics | Client team lead | **Open — blocker** | M1; blocks F2/F3 |
| ML-03 | Rep, task-owner and team-lead permissions, assignment/reassignment and export rights | Client team lead | **Open — blocker** | M1; blocks F2/F3/F4 |
| ML-04 | Approved-task filter, CSV columns, formula escaping and export retention | Client team lead | **Open — blocker** | M2; blocks F4 |
| ML-05 | Edit/delete/restore audit, soft-delete behavior and who can view history | Client team lead | **Open — blocker** | M2; blocks F1/F3/F4 |
| ML-06 | Representative calls/tasks/users, acceptance signatory and retention | Client owner | **Open — blocker** | M2/M3; blocks acceptance |
| ML-07 | Tax treatment, revisions, warranty/support/cancellation/IP | Studio lead + Client owner | **Open — commercial gate** | Blocks quote/contract |

Unresolved call, board, owner, export, audit and acceptance-owner items must be closed before a development prompt is treated as build-ready.
