# Performance Smoke & Query-Plan Verification Results — MeetingLog (Prompt 57)

- **Timestamp (UTC):** `2026-12-06T16:01:55Z`
- **Hardware / Environment:** Sandboxed Linux x86_64 container (`Node v22+`, in-process Next.js App Router Route Handlers backed by PostgreSQL 16 engine via `@electric-sql/pglite@0.6.1`, `VACUUM ANALYZE` statistics populated).
- **Default pilot volume dataset (`02-STANDARDS.md §S12`, `scripts/seed-volume.ts`):**
  - `1` business (`biz_vol`)
  - `8` active users (`1 team_lead`, `4 rep`, `3 task_owner`)
  - `2,000` call records (`1,980` active, `20` soft-deleted)
  - `6,000` follow-up tasks (`2,000` `task_open`, `2,000` `in_progress`, `2,000` `approved_or_done`, including formula-prefixed rows)
  - `6,000` `task_events` + `6,000` `task_assignments` + `1,000` `audit_entries`
  - `200` `export_batches`
- **Automated runner:** `npm run test:perf` (`npx vitest run tests/integration/perf-smoke-57.test.ts`)

---

## 1. Latency & O(1) Query-Count (N+1 Guard) Results

| Operation | Role / Scope | p50 (ms) | p95 (ms) | Max SQL Queries | Budget (`02-STANDARDS.md §S4`) | Result |
|---|---|---:|---:|---:|---|---|
| `GET /api/calls?limit=50` | `team_lead` over 2,000 calls | `3.58` | `7.96` | `2` | Read `p95 ≤ 1500 ms`, `O(1)` queries | `PASS` |
| `GET /api/board` | `team_lead` over 6,000 tasks | `18.06` | `27.44` | `3` | Read `p95 ≤ 1500 ms`, `O(1)` queries | `PASS` |
| `GET /api/board` | `task_owner` scoped over 6,000 tasks | `15.39` | `20.64` | `3` | Read `p95 ≤ 1500 ms`, `O(1)` queries | `PASS` |
| 4-step write chain (`POST /api/calls` + `POST /api/calls/:id/tasks` + `move` + `approve`) | `rep` → `task_owner` → `team_lead` | `24.18` | `30.50` | `27` (across 4 HTTP calls) | Write `p95 ≤ 800 ms` per call | `PASS` |
| `POST /api/exports` (`1,985` approved rows CSV) | `team_lead` | `42.26` | `51.27` | `6` | Export `p95 ≤ 5000 ms`, `O(1)` queries | `PASS` |
| `GET /api/exports` (`205` batches) | `team_lead` | `3.90` | `12.08` | `2` | Read `p95 ≤ 1500 ms`, `O(1)` queries | `PASS` |
| `GET /api/history` | `team_lead` over 2,000 calls / 6,000 tasks / 6,000 events | `10.75` | `17.28` | `6` | Read `p95 ≤ 1500 ms`, `O(1)` queries | `PASS` |

---

## 2. Bottlenecks Identified & Fixed (Before vs After)

1. **Board hot-path sort without `status` filter (`db/migrations/0002_perf_indexes.up.sql`):**
   - **Before:** `idx_tasks_board_hot` was keyed on `(business_id, status, due_at, created_at, id) WHERE deleted_at IS NULL`. Because `getBoardReadModel` loads all 3 columns in one query (`WHERE business_id = $1 AND deleted_at IS NULL ORDER BY due_at ASC, created_at ASC, id ASC LIMIT 500`), PostgreSQL performed a **`Seq Scan on tasks t` + `top-N heapsort`** (`cost=548.05..549.30`, `Execution Time: 7.552 ms`, `Buffers: shared hit=177`).
   - **After:** Added `idx_tasks_board_due ON tasks (business_id, due_at ASC, created_at ASC, id ASC) WHERE deleted_at IS NULL` in reversible migration `0002_perf_indexes.{up,down}.sql`. Query plan switched to **`Index Scan using idx_tasks_board_due`** (`cost=0.28..65.80`, `Execution Time: 1.042 ms`).
2. **History summary `team_lead` ID materialization (`src/domain/history/service.ts` + `0002_perf_indexes.up.sql`):**
   - **Before:** `getScopedHistorySummary` fetched all `2,000` `call_records.id`, `6,000` `tasks.id`, and `200` `export_batches.id` for `team_lead` and passed a `6,000`-element `ANY($2::text[])` array into `task_events` and `task_assignments`.
   - **After:** Scoped `team_lead` `task_events` and `task_assignments` directly by `business_id = $1` (with optional `AND task_id = $2`), backed by `idx_task_events_business_created`, `idx_task_assignments_business_created`, `idx_calls_deleted`, and `idx_tasks_deleted`. `task_events` plan switched to **`Index Only Scan using idx_task_events_business_created`** (`Execution Time: 0.124 ms`, `Buffers: shared hit=4`), cutting `GET /api/history` from 9 queries + 8,200-ID array scan down to `6` bounded queries (`p95 = 17.28 ms`).

---

## 3. Verified `EXPLAIN (ANALYZE, BUFFERS)` Plans

- **Calls list (`call_records`):**
  `Index Scan using idx_calls_business_called_at on call_records c (cost=0.28..293.15 rows=1980 width=21) (actual time=0.031..0.091 rows=100.00 loops=1) — Execution Time: 0.339 ms, Buffers: shared hit=9`
- **Board read model (`tasks`):**
  `Index Scan using idx_tasks_board_due on tasks t (cost=0.28..778.67 rows=5940 width=41) (actual time=0.017..0.393 rows=500.00 loops=1) — Execution Time: 1.042 ms, Buffers: shared hit=507`
- **Date-bounded approved export (`tasks`):**
  `Index Only Scan using idx_tasks_board_hot on tasks t (cost=0.28..28.68 rows=336 width=28) (actual time=0.032..0.244 rows=330.00 loops=1) — Heap Fetches: 0, Execution Time: 0.391 ms, Buffers: shared hit=6`
- **History events (`task_events`):**
  `Index Only Scan using idx_task_events_business_created on task_events e (cost=0.28..374.51 rows=6070 width=20) (actual time=0.018..0.048 rows=100.00 loops=1) — Execution Time: 0.124 ms, Buffers: shared hit=4`
