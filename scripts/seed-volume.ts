import { hash } from '@node-rs/argon2';
import { createDatabase, type Database } from '../src/lib/db';
import { getEnv } from '../src/lib/env';
import { sha256Hex } from '../src/lib/id';

export const VOLUME_SEED_PASSWORD = 'SyntheticPilotPassword!2026';

let cachedHash: string | null = null;

async function getVolumePasswordHash(): Promise<string> {
  if (!cachedHash) {
    cachedHash = await hash(VOLUME_SEED_PASSWORD, {
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
  }
  return cachedHash;
}

export interface VolumeSeedCounts {
  users: number;
  calls: number;
  tasks: number;
  exports: number;
}

/**
 * Seeds the default pilot volume dataset (02-STANDARDS.md §S12):
 * 1 business ('biz_vol'), 8 active users (1 team_lead, 4 reps, 3 task_owners),
 * 2,000 calls, 6,000 tasks (2,000 open, 2,000 in_progress, 2,000 approved_or_done),
 * 6,000 task_events, 6,000 task_assignments, 200 export_batches, and 1,000 audit_entries.
 */
export async function seedVolumeDatabase(db: Database): Promise<VolumeSeedCounts> {
  const passwordHash = await getVolumePasswordHash();
  const dummyFingerprint = sha256Hex('volume-seed-export-fingerprint');

  await db.withTransaction(async (tx) => {
    await tx.query(
      `INSERT INTO businesses (id, slug, name, created_at, updated_at)
       VALUES ('biz_vol', 'volume-pilot-synthetic', 'Volume Synthetic B2B Team', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')
       ON CONFLICT (id) DO NOTHING`,
    );

    const volumeUsers = [
      ['usr_vol_lead_01', 'lead.vol@example.test', 'Vol Lead 01 (Synthetic)', 'team_lead'],
      ['usr_vol_rep_01', 'rep1.vol@example.test', 'Vol Rep 01 (Synthetic)', 'rep'],
      ['usr_vol_rep_02', 'rep2.vol@example.test', 'Vol Rep 02 (Synthetic)', 'rep'],
      ['usr_vol_rep_03', 'rep3.vol@example.test', 'Vol Rep 03 (Synthetic)', 'rep'],
      ['usr_vol_rep_04', 'rep4.vol@example.test', 'Vol Rep 04 (Synthetic)', 'rep'],
      ['usr_vol_owner_01', 'owner1.vol@example.test', 'Vol Owner 01 (Synthetic)', 'task_owner'],
      ['usr_vol_owner_02', 'owner2.vol@example.test', 'Vol Owner 02 (Synthetic)', 'task_owner'],
      ['usr_vol_owner_03', 'owner3.vol@example.test', 'Vol Owner 03 (Synthetic)', 'task_owner'],
    ] as const;

    for (const [id, email, name, role] of volumeUsers) {
      await tx.query(
        `INSERT INTO users (id, business_id, email, display_name, password_hash, role, active)
         VALUES ($1, 'biz_vol', $2, $3, $4, $5, TRUE)
         ON CONFLICT (id) DO NOTHING`,
        [id, email, name, passwordHash, role],
      );
    }

    await tx.query(
      `INSERT INTO board_columns (id, business_id, name, position, status, allowed_transitions)
       VALUES
         ('col_vol_open', 'biz_vol', 'Open', 1, 'task_open', ARRAY['in_progress']),
         ('col_vol_prog', 'biz_vol', 'In Progress', 2, 'in_progress', ARRAY['approved_or_done']),
         ('col_vol_done', 'biz_vol', 'Approved / Done', 3, 'approved_or_done', ARRAY['in_progress'])
       ON CONFLICT (business_id, status) DO NOTHING`,
    );

    await tx.query(
      `INSERT INTO call_records (
        id, business_id, author_id, contact_label, participants, called_at, time_zone, notes, outcome, state, version, deleted_at, created_at, updated_at
      )
      SELECT
        'call_vol_' || lpad(g::text, 4, '0'),
        'biz_vol',
        'usr_vol_rep_0' || (((g - 1) % 4) + 1)::text,
        'Synthetic Account ' || lpad(g::text, 4, '0'),
        'Rep, Synthetic Contact ' || g::text,
        TIMESTAMPTZ '2026-06-01T08:00:00Z' + (g || ' hours')::interval,
        'Asia/Kolkata',
        'Synthetic call summary note #' || g::text || ' covering pilot onboarding milestones.',
        'Next step scheduled #' || g::text,
        'call_recorded',
        1,
        CASE WHEN g > 1980 THEN TIMESTAMPTZ '2026-12-01T00:00:00Z' ELSE NULL END,
        TIMESTAMPTZ '2026-06-01T08:05:00Z' + (g || ' hours')::interval,
        TIMESTAMPTZ '2026-06-01T08:05:00Z' + (g || ' hours')::interval
      FROM generate_series(1, 2000) AS g
      ON CONFLICT (id) DO NOTHING`,
    );

    await tx.query(
      `INSERT INTO tasks (
        id, business_id, call_id, title, notes, owner_id, created_by_id, due_at, time_zone, status, approved_at, approved_by_id, version, deleted_at, created_at, updated_at
      )
      SELECT
        'tsk_vol_' || lpad(g::text, 4, '0'),
        'biz_vol',
        'call_vol_' || lpad((((g - 1) % 2000) + 1)::text, 4, '0'),
        CASE
          WHEN g % 50 = 0 THEN '=SUM(1,2) Synthetic Task ' || lpad(g::text, 4, '0')
          ELSE 'Synthetic Follow-up Task ' || lpad(g::text, 4, '0')
        END,
        'Synthetic action item detail #' || g::text,
        'usr_vol_owner_0' || (((g - 1) % 3) + 1)::text,
        'usr_vol_rep_0' || (((g - 1) % 4) + 1)::text,
        TIMESTAMPTZ '2026-09-01T12:00:00Z' + ((g % 180) || ' days')::interval,
        'Asia/Kolkata',
        CASE (g % 3)
          WHEN 0 THEN 'approved_or_done'
          WHEN 1 THEN 'task_open'
          ELSE 'in_progress'
        END,
        CASE WHEN (g % 3) = 0 THEN TIMESTAMPTZ '2026-11-15T10:00:00Z' + (g || ' minutes')::interval ELSE NULL END,
        CASE WHEN (g % 3) = 0 THEN 'usr_vol_lead_01' ELSE NULL END,
        CASE WHEN (g % 3) = 0 THEN 3 WHEN (g % 3) = 2 THEN 2 ELSE 1 END,
        CASE WHEN (((g - 1) % 2000) + 1) > 1980 THEN TIMESTAMPTZ '2026-12-01T00:00:00Z' ELSE NULL END,
        TIMESTAMPTZ '2026-06-01T08:10:00Z' + (g || ' minutes')::interval,
        TIMESTAMPTZ '2026-06-01T08:10:00Z' + (g || ' minutes')::interval
      FROM generate_series(1, 6000) AS g
      ON CONFLICT (id) DO NOTHING`,
    );

    await tx.query(
      `INSERT INTO task_events (id, business_id, task_id, actor_id, action, from_state, to_state, reason, created_at)
       SELECT
         'tev_vol_' || lpad(g::text, 4, '0'),
         'biz_vol',
         'tsk_vol_' || lpad(g::text, 4, '0'),
         'usr_vol_rep_0' || (((g - 1) % 4) + 1)::text,
         'created',
         NULL,
         'task_open',
         NULL,
         TIMESTAMPTZ '2026-06-01T08:10:00Z' + (g || ' minutes')::interval
       FROM generate_series(1, 6000) AS g
       ON CONFLICT (id) DO NOTHING`,
    );

    await tx.query(
      `INSERT INTO task_assignments (id, business_id, task_id, from_owner_id, to_owner_id, actor_id, reason, created_at)
       SELECT
         'tas_vol_' || lpad(g::text, 4, '0'),
         'biz_vol',
         'tsk_vol_' || lpad(g::text, 4, '0'),
         NULL,
         'usr_vol_owner_0' || (((g - 1) % 3) + 1)::text,
         'usr_vol_rep_0' || (((g - 1) % 4) + 1)::text,
         'Initial owner assignment',
         TIMESTAMPTZ '2026-06-01T08:10:00Z' + (g || ' minutes')::interval
       FROM generate_series(1, 6000) AS g
       ON CONFLICT (id) DO NOTHING`,
    );

    await tx.query(
      `INSERT INTO export_batches (
        id, business_id, idempotency_key, request_fingerprint, filter_version,
        selected_columns, due_from, due_to, export_number, status, row_count,
        file_key, error_code, created_by, created_at, updated_at
      )
      SELECT
        'exp_vol_' || lpad(g::text, 4, '0'),
        'biz_vol',
        'idem_vol_' || lpad(g::text, 4, '0'),
        $1,
        'approved_only_v1',
        ARRAY['taskId', 'taskTitle', 'ownerName', 'dueAt', 'status'],
        NULL,
        NULL,
        g,
        'completed',
        25,
        'biz_vol/exp_vol_' || lpad(g::text, 4, '0') || '.csv',
        NULL,
        'usr_vol_lead_01',
        TIMESTAMPTZ '2026-10-01T09:00:00Z' + (g || ' hours')::interval,
        TIMESTAMPTZ '2026-10-01T09:00:00Z' + (g || ' hours')::interval
      FROM generate_series(1, 200) AS g
      ON CONFLICT (id) DO NOTHING`,
      [dummyFingerprint],
    );

    await tx.query(
      `INSERT INTO audit_entries (id, business_id, actor, action, resource, outcome, timestamp)
       SELECT
         'aud_vol_' || lpad(g::text, 4, '0'),
         'biz_vol',
         'usr_vol_lead_01',
         'task.approve',
         'task:tsk_vol_' || lpad(((g * 3) % 6000 + 1)::text, 4, '0'),
         'succeeded',
         TIMESTAMPTZ '2026-11-01T09:00:00Z' + (g || ' minutes')::interval
       FROM generate_series(1, 1000) AS g
       ON CONFLICT (id) DO NOTHING`,
    );
  });

  await db.query('VACUUM ANALYZE');

  const countsRes = await db.query<{
    users: number;
    calls: number;
    tasks: number;
    exports: number;
  }>(
    `SELECT
       (SELECT COUNT(*)::int FROM users WHERE business_id = 'biz_vol') AS users,
       (SELECT COUNT(*)::int FROM call_records WHERE business_id = 'biz_vol') AS calls,
       (SELECT COUNT(*)::int FROM tasks WHERE business_id = 'biz_vol') AS tasks,
       (SELECT COUNT(*)::int FROM export_batches WHERE business_id = 'biz_vol') AS exports`,
  );

  return (
    countsRes.rows[0] ?? {
      users: 0,
      calls: 0,
      tasks: 0,
      exports: 0,
    }
  );
}

async function main(): Promise<void> {
  const env = getEnv();
  const db = await createDatabase(env.DATABASE_URL);
  try {
    const counts = await seedVolumeDatabase(db);
    process.stdout.write(`Seeded volume dataset (biz_vol): ${JSON.stringify(counts)}\n`);
  } finally {
    await db.close();
  }
}

const isEntrypoint = process.argv[1]?.endsWith('seed-volume.ts');
if (isEntrypoint) {
  main().catch((err: unknown) => {
    process.stderr.write(`Volume seed failed: ${String(err)}\n`);
    process.exit(1);
  });
}
