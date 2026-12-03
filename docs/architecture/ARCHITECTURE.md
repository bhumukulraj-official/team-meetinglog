# Architecture — MeetingLog

Status: proposed minimal design for the ₹30,500 bounded pilot. No source code, migrations or runtime behavior is claimed to exist. Decision records are in `adr/`.

## Deployment shape and modules

**One Next.js full-stack application with server-side domain modules.** Modules: team identity/roles → typed call records/versioning → tasks/owner/due dates → internal board/status history → approved CSV export → audit/soft delete. Every mutation passes server-side validation and team/ownership authorization. No CRM, telephony, recording, transcription or external notification module exists.

Data flow: typed call → linked task/owner/due date → board transition/approval → approved CSV. Due/overdue projections are computed from saved dates. Board and export are synchronous; export does not mutate tasks. Edits/deletes are versioned/audited.

## Conceptual data model and access

- `CallRecord(id,businessId,authorId,contactLabel,calledAt,timeZone,notes,outcome,version,deletedAt)` — Rep read/write own; Team lead read/write all if enabled; Task owner read only linked/permitted; Worker read.
- `Task(id,businessId,callId,title,notes,ownerId,dueAt,timeZone,status,version,deletedAt)` — Rep/Team lead read/write under ML-03; Task owner read/update assigned status; Worker read.
- `TaskAssignment(id,taskId,fromOwnerId,toOwnerId,actor,reason,createdAt)` — Rep/Team lead read; service append; Task owner read own.
- `BoardColumn(id,businessId,name,order,status,allowedTransitions)` — Team lead/Rep read/configure under ML-02; Task owner read.
- `TaskEvent(id,taskId,actor,action,fromState,toState,reason,createdAt)` — Rep/Team lead/Task owner read within scope; service append.
- `ExportBatch(id,businessId,filterVersion,exportNumber,status,fileKey,createdBy,createdAt)` — Rep/Team lead read/create under ML-04; Worker render. Unique export ID/number.
- `AuditEntry(actor,action,resource,timestamp,outcome)` — Team lead/Rep read within scope; service append.

All entities carry stable IDs, business scope and created/updated timestamps. Calls/tasks have versions and soft-delete fields. Assignment/status history is append-only. Exact constraints/retention are implemented after ML-01 to ML-06 close.

## State flow and invariants

`call_recorded → task_open → in_progress → approved_or_done`; exact task columns are finalized in ML-02.

- Call creation creates `call_recorded`; edits create a version and preserve audit under ML-05.
- Task creation from a call creates `task_open` and links the call; assignment/reassignment is audited.
- Board movement: `task_open → in_progress → approved_or_done` under configured columns; invalid/stale transitions are rejected.
- Approval/done: authorized rep/lead marks the approved terminal state; reopening requires a reason and preserves history.
- Export includes only the approved filter/status and is idempotent by export ID; failed export leaves task state unchanged.
- Soft delete/restore under ML-05 preserves audit and excludes deleted records from active board/export unless explicitly included.

Reject invalid transitions and stale versions. A failed save/export leaves the prior state unchanged and visible for retry.

## Security and privacy model

- Single-team scope. Every call, task, board and export query checks team and ownership/role; anonymous access is denied.
- Use one maintained auth mechanism with secure sessions. Reps manage own calls/permitted tasks; task owners update assigned work only; team lead manages team if enabled; worker cannot approve/reassign/delete.
- Validate call fields, owners, due dates/time zones, statuses and export columns; parameterize database access. Escape spreadsheet formulas.
- Record audit for call/task edits, assignments, board transitions, deletes/restores, exports and denied attempts.
- Use synthetic calls/tasks until production approval. Agree retention/backup and offboarding before real customer notes.

## Product-specific safety / design decisions

- Typed call records only; no recording, transcription or telephony.
- Task ownership and board permissions are explicit; task owners cannot reassign or access unrelated calls.
- Edits/deletes are versioned and audited; soft delete does not erase history.
- CSV contains only the approved task set and does not change task state.

These decisions are recorded with Status, Context, Decision and Consequences in `adr/`.
