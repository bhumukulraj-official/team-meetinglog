# Staging Deployment, Smoke Verification & Rollback Runbook — MeetingLog

- **Scope:** Single Next.js 16 full-stack application (`src/app/**`, `src/domain/**`) + PostgreSQL 16 (`db/migrations/*.sql`) + private filesystem approved-task CSV storage (`EXPORT_STORAGE_DIR`), using **synthetic users, calls, and tasks only** (`02-STANDARDS.md §S5`, `docs/operations/DEPLOYMENT.md`).
- **Production guardrail:** Production deployment, DNS cutover, and production secrets are **human-only** after client sign-off on `ML-01`..`ML-07`.

---

## 1. Environment Variables Required on Staging Host

Populate in the staging host's secret manager (never commit `.env` files or paste live secrets into chat):

| Variable | Staging Example (Redacted) | Notes |
|---|---|---|
| `NODE_ENV` | `production` | Enables production cookie `Secure` flag and Next.js runtime optimisations |
| `NEXT_TELEMETRY_DISABLED` | `1` | Disables Next.js CLI/build telemetry |
| `APP_ORIGIN` | `https://staging-meetinglog.client.example` | Exact HTTPS origin enforced by CSRF `Origin` guard |
| `DATABASE_URL` | `postgresql://ml_staging:<REDACTED>@db.internal:5432/meetinglog_staging?sslmode=require` | Dedicated staging database (separate from dev and prod) |
| `SESSION_SECRET` | `<REDACTED-MIN-32-CSPRNG-CHARS>` | Distinct per environment (`openssl rand -base64 48`) |
| `CALL_TIME_ZONE` | `Asia/Kolkata` | Default IANA time zone (`ML-01` conservative default) |
| `CALL_RETENTION_DAYS` | `365` | Call retention window (`ML-01` conservative default) |
| `CSV_FORMULA_ESCAPE` | `true` | Prefixes leading `=+-@\t\r` cells with `'` (`ML-04`) |
| `EXPORT_STORAGE_DIR` | `/var/lib/meetinglog-staging/exports` | Private mode `0700` directory outside web root |
| `EXPORT_ENV_PREFIX` | `staging` | Environment isolation prefix |
| `EXPORT_RETENTION_DAYS` | `30` | Export batch/file retention window (`ML-04`) |
| `BACKUP_RETENTION_DAYS` | `7` | Daily encrypted backup retention (`ML-06`) |
| `LOG_LEVEL` | `info` | Structured JSON logs with automatic content redaction |
| `CSP_FRAME_ANCESTORS` | `'none'` | Clickjacking protection (`X-Frame-Options: DENY` + CSP) |
| `ALLOW_PREVIEW_ORIGIN` | `false` | Must remain `false` on staging and production |

---

## 2. Step-by-Step Staging Deployment Sequence

### Step 1 — Clean Install, Verification & Production Build
```bash
node --version   # Verify Node.js >= 22.0.0
npm ci
npm test
npm run audit
npm run build
```

### Step 2 — Pre-Migration Staging Database Backup (Mandatory)
Never run a schema migration without taking a fresh backup first (`02-STANDARDS.md §S5`):
```bash
npm run db:backup
```
*(Or via `pg_dump --format=custom "$DATABASE_URL"` encrypted to the staging backup target; see `docs/operations/RUNBOOK.md`.)*

### Step 3 — Controlled Database Migration (Separate Step Before App Start)
```bash
npm run db:migrate
```
Expected stdout JSON:
```json
{"action":"migrate_up","applied":["0001_initial","0002_perf_indexes"]}
```

### Step 4 — Seed Synthetic Staging Fixtures Only
```bash
npm run db:seed
```
*(Never load real customer call notes or real personal email addresses into staging.)*

### Step 5 — Start Application Process Behind HTTPS Reverse Proxy
Ensure the reverse proxy terminates TLS 1.2+, overwrites `X-Forwarded-For` and `X-Forwarded-Proto: https`, and forwards to port `3000`:
```bash
npm run start
```

### Step 6 — Liveness, Readiness & End-to-End Staging Smoke (`ML-X-07` Smoke)
```bash
curl -fsS https://staging-meetinglog.client.example/api/health/live
curl -fsS https://staging-meetinglog.client.example/api/health/ready
SMOKE_BASE_URL=https://staging-meetinglog.client.example npm run smoke:staging
```
Inspect structured application logs after the smoke run and confirm zero call notes, contact labels, participant names, task titles, or CSV payloads appear in stdout/stderr.

---

## 3. Rollback & Forward-Fix Procedure

1. **Application-only rollback (schema-compatible release):**
   - Stop incoming writes at the reverse proxy or process manager.
   - Redeploy the previous release artifact/commit SHA and run `npm run start`.
   - Re-run `curl -fsS "$APP_ORIGIN/api/health/ready"` and `SMOKE_BASE_URL="$APP_ORIGIN" npm run smoke:staging`.
2. **Schema migration rollback (`0002_perf_indexes` — non-destructive index migration):**
   - `0002_perf_indexes` creates indexes only and can be rolled back cleanly via:
     ```bash
     npm run db:migrate:down
     ```
3. **Destructive or data-coupled migration failure (forward-fix or backup restore):**
   - **Never** run `0001_initial.down.sql` on a database whose rows must be kept (`DROP TABLE` is for disposable/empty teardown only).
   - Either ship a numbered forward-fix migration (`0003_*.up.sql`) tested on an isolated copy first, **or** restore the pre-migration backup created in Step 2 into a clean staging database (`npm run db:restore`) with team-lead approval.
