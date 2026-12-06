# Isolated Backup & Restore Drill Evidence — MeetingLog (Prompt 71)

- **Drill timestamp (UTC):** `2026-12-06T16:27:42Z` – `2026-12-06T16:27:45Z`
- **Evaluated commit:** `e43e62b` (plus `scripts/backup.ts`, `scripts/restore.ts`, and `tests/integration/backup-restore-71.test.ts`)
- **Encryption format:** `MLBAK01` header + `scrypt` salt (`16 B`) + `AES-256-GCM` IV (`12 B`) + auth tag (`16 B`) + `gzip`-compressed payload (`mode 0600`), zero plaintext call/task content on disk.
- **Automated integration suite:** `npx vitest run tests/integration/backup-restore-71.test.ts` (`PASS` — verifies ciphertext opacity, wrong-key rejection, non-empty target refusal, `prod` URL refusal, full table + CSV restore, version equality, and append-only trigger survival).

---

## 1. Executed CLI Drill Commands (Sanitized)

```bash
# 1. Encrypted snapshot of migrated + seeded + exported staging dataset
DATABASE_URL=pglite:///tmp/ml-drill-src \
EXPORT_STORAGE_DIR=/tmp/ml-drill-src-exp \
BACKUP_ENCRYPTION_KEY=<REDACTED-32+-CHARS> \
BACKUP_OUTPUT_PATH=/tmp/ml-drill.mlbak \
npm run db:backup

# 2. Restore into a separate empty isolated database & private export directory
RESTORE_DATABASE_URL=pglite:///tmp/ml-drill-dst \
RESTORE_EXPORT_STORAGE_DIR=/tmp/ml-drill-dst-exp \
BACKUP_INPUT_PATH=/tmp/ml-drill.mlbak \
BACKUP_ENCRYPTION_KEY=<REDACTED-32+-CHARS> \
BACKUP_RESTORE_CONFIRM=isolated-restore \
npm run db:restore
```

---

## 2. Recorded Timings & Table-Count Parity

| Metric / Entity | Source (`backup`) | Isolated Target (`restore`) | Match |
|---|---:|---:|---|
| Execution duration | `181.89 ms` | `201.64 ms` | — |
| Encrypted archive size | `2,365 bytes` | `2,365 bytes` | `PASS` |
| Private `.csv` files | `1` | `1` | `PASS` |
| `businesses` | `2` | `2` | `PASS` |
| `users` | `8` | `8` | `PASS` |
| `board_columns` | `6` | `6` | `PASS` |
| `call_records` | `4` | `4` | `PASS` |
| `tasks` | `5` | `5` | `PASS` |
| `task_assignments` | `5` | `5` | `PASS` |
| `task_events` | `8` | `8` | `PASS` |
| `export_batches` | `1` | `1` | `PASS` |
| `audit_entries` | `3` | `3` | `PASS` |

---

## 3. Representative Record & Version Verification (IDs Only — Zero Content)

- **Call record:** `id = "call_alpha_01"`, `state = "call_recorded"`, `version = 1` (`MATCH`)
- **Linked tasks on `call_alpha_01`:**
  - `id = "tsk_alpha_01"`, `status = "task_open"`, `version = 1`, `owner_id = "usr_alpha_owner_01"` (`MATCH`)
  - `id = "tsk_alpha_03"`, `status = "approved_or_done"`, `version = 3`, `owner_id = "usr_alpha_owner_02"` (`MATCH`)
- **Export batch:** `id = "exp_vk1LeaKmxJ_HKXD2"`, `export_number = 1`, `status = "completed"`, `row_count = 1` (`MATCH`)
- **Audit trail (`biz_alpha`):** `cnt = 2` (`MATCH`), append-only trigger `trg_audit_entries_append_only` active after restore (`VERIFIED`).

> **Environment note (`ML-X-07`):** Local production-build HTTP smoke (`Prompt 70`) and isolated encrypted backup/restore drill (`Prompt 71`) are `PASS`. Execution on the client's external HTTPS staging host and managed PostgreSQL instance remains `NOT RUN` pending client-supplied credentials under `ML-06`.
