# Architecture — MeetingLog

Status: approved minimal design. No source code, migrations or runtime behavior is claimed to exist.

## Deployment shape and modules
**Next.js full-stack application with server-side domain modules.** Prefer one deployable business backend to keep the ₹18,000 envelope realistic. Preview stack: `Next.js, PostgreSQL`. Select maintained supported versions during implementation. Build the client preview without a language, speech, vision, or image model. Seeded data must be enough to click through F1–F4 without a provider account.

Modules: identity/configuration → call note, task. UI requests pass through server-side validation and domain permissions before database writes or provider calls. For a worker-only tool, configuration uses an operator-only file/environment, not unnecessary registration screens.

Data flow: authorized input → validation/limits → persist minimal record → apply domain logic → human review where required → authorized external action/export → persisted outcome. Slow external operations use a bounded job table/worker where necessary. Start with cron or Postgres-backed job records; add Redis/BullMQ only if workflow concurrency/retry demands justify the extra service (the workflow-builder idea may warrant it after measurement).

## Conceptual data model
- `CallNote(company,attendees,notes,at)`
- `TaskItem(callId,title,owner,dueAt,status)`
- Add stable IDs, created/updated timestamps and owner/business scope to persisted entities; keep personal fields only when required.
- Job/Event when asynchronous: id, sourceEventId (unique per provider), entityId, state, attempts, nextAttemptAt and sanitized lastError. Replaying the same event must not duplicate an external effect.
- AuditEntry: actor, action, resource, timestamp, outcome; redact tokens and sensitive bodies.

Storage proposal: **PostgreSQL for business records and job/event state**. Objects are private by default and referenced by key; downloads require authorized expiring links. DB foreign keys and indexes are to be implemented after entity/volume approval, not presumed present. Enforce relationship ownership and unique provider IDs. Store financial values as integer paise with currency; choose exact decimal arithmetic for rates/quantities, and define rounding before invoice/royalty/calorie-independent calculations.

## State flow and invariants
`draft → noted → tasks_added → exported`

Reject actions that do not apply to the current state; use a version/transaction guard on competing mutations. A failed provider action preserves retryable state and visible failure evidence. Finished/approved financial or contractual outputs are versioned rather than silently overwritten. No public publication or irreversible write is triggered merely by displaying a preview.

## Security and privacy model
- Default single-business scope. Every resource query checks ownership/membership; role checking alone is insufficient. Explicitly public pages expose only publishable fields.
- Operator authentication: use one maintained auth mechanism with secure sessions/CSRF protection as applicable. If worker-only, restrict OS/service account and configuration access instead. No phone OTP requirement without a real user need.
- Store secrets on the server/environment; encrypt long-lived provider tokens and rotate on handover. HTTPS; never ship a service key to browser JavaScript.
- Validate file type/size and identifiers; sanitize rendered rich text; parameterize DB access; rate-limit public entry points; avoid private-network URL fetching and revalidate redirects/DNS for any URL ingestion.
- Validate provider webhook signature over the required raw payload; reject stale/replayed events when supported; persist before acknowledging when reliable processing requires it.
- Use test data before production. Agree retention/deletion, access logs, backup retention and third-party processing consent with the client. Do not put original client screenshots/data in public portfolios.

## Product-specific safety / design decisions
- Notes are typed by the rep. Nothing is transcribed.
- CSV export is the only output in the preview.
- Do not add a recording upload to this preview.

These are proposed guardrails, not signed ADRs. Full OpenAPI, database DDL, exhaustive state diagrams and vendor-specific code contracts are intentionally deferred until approved scope/provider access.
