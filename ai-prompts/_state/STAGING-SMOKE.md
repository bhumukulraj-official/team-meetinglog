# Staging Smoke Verification Results — MeetingLog (Prompt 70)

- **Timestamp (UTC):** `2026-12-06T16:21:57.221Z`
- **Evaluated commit:** `994d553` (plus `src/lib/db.ts` Turbopack clean-build annotation and `scripts/staging-smoke.ts`)
- **Applied migrations:** `["0001_initial", "0002_perf_indexes"]`
- **Environment distinction (`01-AGENT-RULES.md` truthfulness rule):**
  - **Local isolated production-build HTTP smoke (`NODE_ENV=production`, `next build` + `next start`, isolated `pglite://` + private `EXPORT_STORAGE_DIR`):** **`PASS` (`12 / 12` checks)**.
  - **Client-hosted external HTTPS staging deployment (`ML-X-07` external host portion):** **`NOT RUN`** — awaiting client-supplied staging HTTPS host, PostgreSQL connection string, and secret-store entries under `ML-06` (`docs/operations/DEPLOYMENT.md`).

---

## 1. Executed Production-Build Smoke Sequence & Output

Commands executed:
```bash
npm run build
npm run db:migrate
npm run db:seed
NODE_ENV=production ./node_modules/.bin/next start --hostname 127.0.0.1 --port 3106
SMOKE_BASE_URL=http://127.0.0.1:3106 npm run smoke:staging
```

Sanitized smoke report (`scripts/staging-smoke.ts` stdout):
```json
{
  "event": "staging.smoke.completed",
  "baseUrl": "http://127.0.0.1:3106",
  "timestamp": "2026-12-06T16:21:57.221Z",
  "checksCount": 12,
  "checks": [
    { "step": "health_probes", "status": "PASS", "detail": "live=200 ready=200" },
    { "step": "anonymous_denied", "status": "PASS", "detail": "5 endpoints returned 401" },
    { "step": "cross_team_denied", "status": "PASS", "detail": "call_beta_01=404 tsk_beta_01=404" },
    { "step": "f1_invalid_fields_rejected", "status": "PASS", "detail": "status=422" },
    { "step": "f1_create_call", "status": "PASS", "detail": "callId=call_rcjVUrHMHh_pBD0g v=1" },
    { "step": "f2_create_task", "status": "PASS", "detail": "taskId=tsk_p-A8xbiLgEGgUiGV status=task_open v=1" },
    { "step": "f2_unauthorized_assignment_denied", "status": "PASS", "detail": "rep=403 task_owner=403" },
    { "step": "f3_invalid_transition_rejected", "status": "PASS", "detail": "status=422" },
    { "step": "f3_move_and_approve", "status": "PASS", "detail": "status=approved_or_done v=3" },
    { "step": "f4_unauthorized_export_denied", "status": "PASS", "detail": "status=403" },
    { "step": "f4_export_replay_and_download", "status": "PASS", "detail": "batchId=exp_jdtBwC7NAfmPZkhr exportNumber=1 rowCount=2" },
    { "step": "soft_delete_and_restore", "status": "PASS", "detail": "callId=call_rcjVUrHMHh_pBD0g taskId=tsk_p-A8xbiLgEGgUiGV restored" }
  ]
}
```

---

## 2. Server Log Privacy Verification

Verified full stdout/stderr of `next start` during the 12-step smoke run:
- Emitted only content-free structured JSON events (`access.denied`, `request.rejected`) referencing opaque IDs (`call_rcjVUrHMHh_pBD0g`, `tsk_p-A8xbiLgEGgUiGV`).
- **Zero** occurrences of synthetic call notes, contact labels, participant names, task titles, or CSV cells in server logs or URLs.
