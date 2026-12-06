# Operations, Backup/Restore & Incident Runbook — MeetingLog

- **Scope:** Operational recovery, retention, secret rotation, and incident response for the single-team MeetingLog pilot (`docs/operations/DEPLOYMENT.md`, `02-STANDARDS.md §S3, §S5`).
- **No-SLA & legal disclaimer:** Recovery point objective (RPO) and recovery time objective (RTO) are **not** sold as an SLA (`docs/operations/DEPLOYMENT.md`). Statutory privacy and breach-notification obligations (including DPDP Act / CERT-In applicability) must be confirmed by the client and its legal counsel.

---

## 1. Ownership & Contacts (Human-Supplied Before M3)

| Role | Name / Channel | Responsibility |
|---|---|---|
| Client Team Lead / Acceptance Signatory | `[HUMAN-SUPPLIED — ML-06]` | Approves retention windows, privacy erasures, and state corrections |
| Client Technical / Backup Owner | `[HUMAN-SUPPLIED — ML-06]` | Owns hosting account, daily encrypted backups, and secret store |
| Client Legal / Privacy Contact | `[HUMAN-SUPPLIED]` | Confirms lawful basis, retention, and breach-intimation duties |
| Alerting Destination (payload-free) | `[HUMAN-SUPPLIED]` | Receives sanitized operational alerts without call/task content |

---

## 2. Encrypted Backup & Isolated Restore Procedure (`ASSUMPTION ML-06`: 7 Daily Copies)

### 2.1 Daily Encrypted Backup (`AES-256-GCM` + `gzip`)
Store encrypted archives in a separate client-owned bucket/volume whose credentials are isolated from the application runtime (`BACKUP_RETENTION_DAYS=7` baseline until `ML-06` closes).

```bash
BACKUP_ENCRYPTION_KEY="<FROM-SECRET-STORE-MIN-32-CHARS>" \
BACKUP_OUTPUT_PATH="/var/backups/meetinglog/ml-$(date -u +%Y%m%dT%H%M%SZ).mlbak" \
npm run db:backup
```
*(For managed PostgreSQL hosts, pair with `pg_dump --format=custom "$DATABASE_URL"` encrypted with GPG/KMS alongside the private `EXPORT_STORAGE_DIR` archive.)*

### 2.2 Isolated Restore Drill / Recovery
**Safety rule:** Never run `npm run db:restore` against a non-empty database or a live production URL; `scripts/restore.ts` enforces `BACKUP_RESTORE_CONFIRM=isolated-restore`, rejects URLs matching `prod`, and refuses non-empty target schemas.

```bash
RESTORE_DATABASE_URL="postgresql://ml_restore:<FROM-SECRET-STORE>@db.internal:5432/meetinglog_restore_drill?sslmode=require" \
RESTORE_EXPORT_STORAGE_DIR="/var/lib/meetinglog-restore/exports" \
BACKUP_INPUT_PATH="/var/backups/meetinglog/ml-20261206T000000Z.mlbak" \
BACKUP_ENCRYPTION_KEY="<FROM-SECRET-STORE-MIN-32-CHARS>" \
BACKUP_RESTORE_CONFIRM="isolated-restore" \
npm run db:restore
```
After restoring into the isolated database, verify record counts, representative call/task versions, CSV download integrity, and audit count before cutting traffic over.

---

## 3. Retention & Privacy Administration Scripts

1. **Retention purge (dry-run by default):**
   ```bash
   npx tsx scripts/retention-purge.ts --business-id <BUSINESS_ID>
   # Apply only after written client approval:
   npx tsx scripts/retention-purge.ts --business-id <BUSINESS_ID> --apply --owner-approved
   ```
   *(Content-free `audit_entries` are retained for at least 365 days per `02-STANDARDS.md §S3` and are never deleted by call/export retention purges.)*
2. **Contact-label correction / hard-erase (dry-run by default):**
   ```bash
   npx tsx scripts/privacy-correct-contact.ts --business-id <BUSINESS_ID> --old-label "<OLD>" --new-label "<NEW>"
   npx tsx scripts/privacy-hard-erase.ts --business-id <BUSINESS_ID> --call-id <CALL_ID>
   ```

---

## 4. Incident Playbooks & Concrete Audit Queries

### Class 1 — Incorrect Call, Task, or Board State
1. Pause affected mutations or exports if bulk corruption is suspected; never claim any external CRM/telephony sync occurred (`SCOPE.md`).
2. Inspect version and transition history using opaque IDs (never paste customer notes into tickets/logs):
   ```sql
   -- Who changed a task, when, from which status to which status:
   SELECT id, task_id, actor_id, action, from_state, to_state, created_at
   FROM task_events
   WHERE business_id = $1 AND task_id = $2
   ORDER BY created_at ASC, id ASC;

   -- Ownership assignment trail:
   SELECT id, task_id, from_owner_id, to_owner_id, actor_id, created_at
   FROM task_assignments
   WHERE business_id = $1 AND task_id = $2
   ORDER BY created_at ASC, id ASC;
   ```
3. Obtain team-lead approval and apply a normal version-checked edit/reopen/restore through the UI.

### Class 2 — Suspected Call, Task, or CSV Exposure
1. Immediately revoke active sessions (`DELETE FROM sessions WHERE business_id = $1;`), rotate `SESSION_SECRET`, and restrict access to `EXPORT_STORAGE_DIR`.
2. Preserve sanitized forensic evidence and run the **what / when / how many / which records** queries on `audit_entries`:
   ```sql
   -- What actions occurred, when, and by which actor in the incident window:
   SELECT actor, action, outcome, MIN(timestamp) AS first_seen, MAX(timestamp) AS last_seen, COUNT(*) AS event_count
   FROM audit_entries
   WHERE business_id = $1
     AND timestamp BETWEEN $2 AND $3
   GROUP BY actor, action, outcome
   ORDER BY first_seen ASC;

   -- Which distinct call, task, or export resource IDs were accessed/exported or denied:
   SELECT resource, action, outcome, actor, timestamp
   FROM audit_entries
   WHERE business_id = $1
     AND timestamp BETWEEN $2 AND $3
   ORDER BY timestamp ASC, id ASC;

   -- How many distinct records by resource prefix ('call:', 'task:', 'export:'):
   SELECT split_part(resource, ':', 1) AS resource_type,
          COUNT(DISTINCT resource) AS distinct_records,
          COUNT(*) AS total_events
   FROM audit_entries
   WHERE business_id = $1
     AND timestamp BETWEEN $2 AND $3
   GROUP BY resource_type;
   ```
3. Escalate immediately to the Client Team Lead and Client Legal Contact (`Section 5` checklist).

### Class 3 — Bad Deploy or Migration Failure
1. Stop incoming writes at the reverse proxy.
2. Check current schema version:
   ```sql
   SELECT version, applied_at FROM schema_migrations ORDER BY applied_at DESC;
   ```
3. If schema-compatible, roll back the application binary (`STAGING-RUNBOOK.md §3`). If a migration failed or altered schema incompatibly, either apply a tested forward-fix migration or restore the pre-migration backup into an isolated database and switch `DATABASE_URL` after team-lead approval.

### Class 4 — Database or Private Export Storage Outage
1. Readiness probe `GET /api/health/ready` returns `503` automatically when PostgreSQL is unreachable.
2. Failed CSV writes record `status = 'failed'` (`STORAGE_FAILED`) in `export_batches` without altering any task status; once `EXPORT_STORAGE_DIR` recovers, operators retry with the same or new export action cleanly.
3. Reconcile any `failed` export batches after recovery:
   ```sql
   SELECT id, export_number, status, error_code, created_by, updated_at
   FROM export_batches
   WHERE business_id = $1 AND status IN ('pending', 'failed')
   ORDER BY updated_at DESC;
   ```

---

## 5. Personal Data Breach Intimation Checklist (Client & Counsel to Confirm)

> Legal counsel must confirm statutory applicability, timelines, and templates (including India DPDP Act personal data breach rules — intimation without delay and detailed report within 72 hours where applicable — and CERT-In reporting windows).

- [ ] **Contain (`T+0`):** Revoke `sessions`, rotate `SESSION_SECRET` and DB/storage credentials, isolate affected export files, and preserve `audit_entries` + reverse-proxy access logs (retain security logs ≥ 1 year without personal content).
- [ ] **Scope (`what, when, how many, which records`):** Run the Class 2 SQL queries above to enumerate affected `call:*`, `task:*`, and `export:*` IDs, time window, actor IDs, and affected individuals/contacts.
- [ ] **Notify internal owner & legal counsel immediately:** Deliver the content-free scope summary to `[HUMAN-SUPPLIED Client Team Lead]` and `[HUMAN-SUPPLIED Legal Counsel]`.
- [ ] **Regulatory & affected-person intimation (counsel-led):** Counsel determines whether notice to affected data principals and the Data Protection Board of India (without delay + detailed filing within 72 hours) and/or CERT-In is required, and issues approved communications.
- [ ] **Post-incident remediation:** Document root cause, rotate remaining keys, verify fix in staging, and record closure timestamp.

---

## 6. Secret Rotation Summary

- **`SESSION_SECRET`:** Generate a new ≥32-char CSPRNG value in the host secret store, restart the app, and run `DELETE FROM sessions;` (all users re-authenticate cleanly).
- **`DATABASE_URL` password:** Create a new DB role password in PostgreSQL, update `DATABASE_URL` in the secret store, restart the app, verify `/api/health/ready`, then revoke the old DB user password.
- **`BACKUP_ENCRYPTION_KEY`:** Generate a new ≥32-char passphrase for future backups while retaining the prior key in cold vault until the 7-day rolling window of older `.mlbak` archives expires.
