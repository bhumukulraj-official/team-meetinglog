import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type Database } from '@/lib/db';
import { migrateDown, migrateUp } from '../../scripts/migrate';
import { seedDatabase } from '../../scripts/seed';
import { createTestDatabase, resetTestDatabase } from '../helpers/test-db';

const FP_64 = 'a'.repeat(64);

describe('PostgreSQL schema invariants, triggers, migrations, and synthetic seed', () => {
  let db: Database;

  beforeAll(async () => {
    db = await createTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase(db);
  });

  afterAll(async () => {
    await db.close();
  });

  it('ML-X-05 rejects a task whose owner belongs to a different team via composite FK', async () => {
    await expect(
      db.query(
        `INSERT INTO tasks (
          id, business_id, call_id, title, notes, owner_id, created_by_id, due_at, time_zone, status, version
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), 'Asia/Kolkata', 'task_open', 1)`,
        [
          'tsk_cross_owner',
          'biz_alpha',
          'call_alpha_01',
          'Synthetic task',
          '',
          'usr_beta_rep_01',
          'usr_alpha_rep_01',
        ],
      ),
    ).rejects.toThrow(/foreign key/i);
  });

  it('ML-X-05 rejects a task linked to a call from a different team via composite FK', async () => {
    await expect(
      db.query(
        `INSERT INTO tasks (
          id, business_id, call_id, title, notes, owner_id, created_by_id, due_at, time_zone, status, version
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), 'Asia/Kolkata', 'task_open', 1)`,
        [
          'tsk_cross_call',
          'biz_alpha',
          'call_beta_01',
          'Synthetic task',
          '',
          'usr_alpha_owner_01',
          'usr_alpha_rep_01',
        ],
      ),
    ).rejects.toThrow(/foreign key/i);
  });

  it('ML-X-04 rejects duplicate export idempotency keys and duplicate export numbers per team', async () => {
    await db.query(
      `INSERT INTO export_batches (
        id, business_id, idempotency_key, request_fingerprint, filter_version,
        selected_columns, export_number, status, row_count, created_by
      ) VALUES ($1, $2, $3, $4, 'v1', $5, 1, 'completed', 1, $6)`,
      ['exp_test_01', 'biz_alpha', 'idem_01', FP_64, ['taskId'], 'usr_alpha_rep_01'],
    );

    await expect(
      db.query(
        `INSERT INTO export_batches (
          id, business_id, idempotency_key, request_fingerprint, filter_version,
          selected_columns, export_number, status, row_count, created_by
        ) VALUES ($1, $2, $3, $4, 'v1', $5, 2, 'completed', 1, $6)`,
        ['exp_test_02', 'biz_alpha', 'idem_01', FP_64, ['taskId'], 'usr_alpha_rep_01'],
      ),
    ).rejects.toThrow(/unique/i);

    await expect(
      db.query(
        `INSERT INTO export_batches (
          id, business_id, idempotency_key, request_fingerprint, filter_version,
          selected_columns, export_number, status, row_count, created_by
        ) VALUES ($1, $2, $3, $4, 'v1', $5, 1, 'completed', 1, $6)`,
        ['exp_test_03', 'biz_alpha', 'idem_02', FP_64, ['taskId'], 'usr_alpha_rep_01'],
      ),
    ).rejects.toThrow(/unique/i);
  });

  it('ML-X-06 enforces append-only triggers on task_events, task_assignments, and audit_entries', async () => {
    await expect(
      db.query(`UPDATE task_events SET reason = 'tampered' WHERE id = 'evt_alpha_01'`),
    ).rejects.toThrow(/append-only/i);

    await expect(db.query(`DELETE FROM task_events WHERE id = 'evt_alpha_01'`)).rejects.toThrow(
      /append-only/i,
    );

    await expect(
      db.query(`UPDATE task_assignments SET reason = 'tampered' WHERE id = 'asg_alpha_01'`),
    ).rejects.toThrow(/append-only/i);

    await expect(
      db.query(`DELETE FROM task_assignments WHERE id = 'asg_alpha_01'`),
    ).rejects.toThrow(/append-only/i);

    await expect(
      db.query(`UPDATE audit_entries SET outcome = 'failed' WHERE id = 'aud_seed_01'`),
    ).rejects.toThrow(/append-only/i);

    await expect(db.query(`DELETE FROM audit_entries WHERE id = 'aud_seed_01'`)).rejects.toThrow(
      /append-only/i,
    );
  });

  it('rejects invalid task status and version = 0 via CHECK constraints', async () => {
    await expect(
      db.query(
        `INSERT INTO tasks (
          id, business_id, call_id, title, notes, owner_id, created_by_id, due_at, time_zone, status, version
        ) VALUES ($1, 'biz_alpha', 'call_alpha_01', 'Bad status', '', 'usr_alpha_owner_01', 'usr_alpha_rep_01', NOW(), 'Asia/Kolkata', 'unknown_status', 1)`,
        ['tsk_bad_status'],
      ),
    ).rejects.toThrow(/check/i);

    await expect(
      db.query(
        `INSERT INTO call_records (
          id, business_id, author_id, contact_label, called_at, time_zone, notes, version
        ) VALUES ('call_v0', 'biz_alpha', 'usr_alpha_rep_01', 'Synthetic Co', NOW(), 'Asia/Kolkata', 'Notes', 0)`,
      ),
    ).rejects.toThrow(/check/i);
  });

  it('seeds two synthetic teams and supports reversible down/up migrations', async () => {
    const teams = await db.query<{ id: string }>(`SELECT id FROM businesses ORDER BY id`);
    expect(teams.rows.map((r) => r.id)).toEqual(['biz_alpha', 'biz_beta']);

    const alphaRoles = await db.query<{ role: string; cnt: string }>(
      `SELECT role, COUNT(*)::text AS cnt FROM users WHERE business_id = 'biz_alpha' GROUP BY role ORDER BY role`,
    );
    expect(alphaRoles.rows).toEqual([
      { role: 'rep', cnt: '2' },
      { role: 'task_owner', cnt: '2' },
      { role: 'team_lead', cnt: '1' },
    ]);

    expect(await migrateDown(db)).toBe('0002_perf_indexes');
    expect(await migrateDown(db)).toBe('0001_initial');
    const tablesAfterDown = await db.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename = 'call_records'`,
    );
    expect(tablesAfterDown.rows).toEqual([]);

    await migrateUp(db);
    await seedDatabase(db);
    const callsAfterReUp = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM call_records`,
    );
    expect(Number(callsAfterReUp.rows[0]?.cnt)).toBeGreaterThanOrEqual(4);
  });
});
