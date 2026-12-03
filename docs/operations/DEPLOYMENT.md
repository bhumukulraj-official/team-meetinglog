# Deployment, integrations and operations — MeetingLog

Status: approved instructions, not a record of an existing deployment. Runtime: Next.js web interface with a single FastAPI backend/worker. Repository, build commands, provider account IDs and production URLs will be filled from the actual implementation; none are fabricated.

## Client-owned prerequisites
Confirm domain/hosting owner, least-privileged database/storage accounts, budget cap, billing owner, integration permissions, test contact/data and one escalation contact. Preview stack: `Next.js, PostgreSQL`. These are not evidence that credentials, credits or production access already exist.

## Provider-specific readiness
- Notes are typed by the rep. Nothing is transcribed.
- CSV export is the only output in the preview.
- Do not add a recording upload to this preview.

Use provider sandboxes until account review is complete. Write down approved scopes, callback/webhook URL, secret rotation procedure, rate/usage limits, account recovery owner and recurring fee in the actual handover. A provider failure must not be converted into fake successful output. If unsupported, agree a manual/import fallback and revised scope.

## Environment separation
Separate development, staging and production credentials and databases. Minimum configuration categories (exact variable names are implementation-defined): app origin, database connection, auth/session secret if web app, private object storage where used, provider credentials/webhook secret, job schedule and usage cap. Never commit real secrets, customer files or live tokens. Provide a redacted .env.example in the eventual source handover.

## Deployment sequence
1. Pin supported dependencies/lockfile and test on the selected runtime. Use the simplest hosting arrangement that supports the actual worker duration, cron, WebSockets and storage needs; serverless is not automatically suitable for long backup or telephony jobs.
2. Provision scoped database/storage, restrict network access, configure HTTPS/domain and secret management. Back up before migrations; run forward-compatible migrations using a controlled account.
3. Deploy staging, run F1–F4 smoke and failure tests, and verify provider sandbox callbacks. Confirm raw-body handling for signed callbacks when required.
4. Configure job scheduling/retries, alert recipient, retention and spending limits. Client explicitly approves third-party charges before activation.
5. Deploy production only after approval. Run authorized smoke check and capture version, migration and result. Keep a previous working release for rollback; schema rollback may require a forward fix or restore, not a blind downgrade.

## Backups and recovery
Daily encrypted DB/configuration backup for persistent data; private object retention/versioning where files are used. Confirm retention and restore ownership before launch; proposed baseline is seven daily copies, not an agreed SLA. Restore at least one isolated sample before acceptance and after material schema changes. Recovery targets and acceptable data loss require client agreement. Never test restore over production first.

## Monitoring and cost control
Observe application failures, failed/old jobs, provider error/rate-limit count, latency, storage growth and service usage/spend; alert through one client-approved channel without personal payloads or secrets. Worker tools report last successful run. Set bounded retries with exponential backoff and stop after repeated permanent failures for operator review. Pause expensive features at the approved budget cap.

## Minimal incident runbook
- Provider outage/expired token: pause external writes, preserve queued work, notify owner, rotate/re-authorize and replay idempotently after recovery.
- Incorrect generated/calculated output: disable publication, retain version/audit evidence, obtain human correction and identify affected records.
- Data exposure: revoke affected access/keys, stop public shares, preserve sanitized evidence and notify the responsible client contact; follow client-approved legal response process.
- Bad deploy/data issue: stop jobs, compare version/migration, roll application back only if schema-compatible; otherwise forward fix or isolated restore with approval.

Support contact, production URLs, actual commands, health path, observability destination and recovery test results are required at handover and currently **not supplied**.
