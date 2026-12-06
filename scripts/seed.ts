import { hash } from '@node-rs/argon2';
import { createDatabase, type Database } from '../src/lib/db';
import { getEnv } from '../src/lib/env';

export const SYNTHETIC_SEED_PASSWORD = 'SyntheticPilotPassword!2026';

let cachedSeedPasswordHash: string | null = null;

async function getSeedPasswordHash(): Promise<string> {
  if (!cachedSeedPasswordHash) {
    cachedSeedPasswordHash = await hash(SYNTHETIC_SEED_PASSWORD, {
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
  }
  return cachedSeedPasswordHash;
}

export async function seedDatabase(db: Database): Promise<void> {
  const passwordHash = await getSeedPasswordHash();

  await db.withTransaction(async (tx) => {
    await tx.query(
      `INSERT INTO businesses (id, slug, name, created_at, updated_at)
       VALUES
         ('biz_alpha', 'alpha-sales-synthetic', 'Northstar Synthetic B2B Team', '2026-11-01T09:00:00Z', '2026-11-01T09:00:00Z'),
         ('biz_beta', 'beta-service-synthetic', 'Horizon Synthetic Service Team', '2026-11-01T09:00:00Z', '2026-11-01T09:00:00Z')
       ON CONFLICT (id) DO NOTHING`,
    );

    const users = [
      [
        'usr_alpha_lead_01',
        'biz_alpha',
        'lead.alpha@example.test',
        'Asha Lead (Synthetic)',
        'team_lead',
      ],
      ['usr_alpha_rep_01', 'biz_alpha', 'rep1.alpha@example.test', 'Rohan Rep (Synthetic)', 'rep'],
      ['usr_alpha_rep_02', 'biz_alpha', 'rep2.alpha@example.test', 'Meera Rep (Synthetic)', 'rep'],
      [
        'usr_alpha_owner_01',
        'biz_alpha',
        'owner1.alpha@example.test',
        'Kiran Owner (Synthetic)',
        'task_owner',
      ],
      [
        'usr_alpha_owner_02',
        'biz_alpha',
        'owner2.alpha@example.test',
        'Dev Owner (Synthetic)',
        'task_owner',
      ],
      [
        'usr_beta_lead_01',
        'biz_beta',
        'lead.beta@example.test',
        'Tara Lead Beta (Synthetic)',
        'team_lead',
      ],
      [
        'usr_beta_rep_01',
        'biz_beta',
        'rep1.beta@example.test',
        'Vikram Rep Beta (Synthetic)',
        'rep',
      ],
      [
        'usr_beta_owner_01',
        'biz_beta',
        'owner1.beta@example.test',
        'Sana Owner Beta (Synthetic)',
        'task_owner',
      ],
    ] as const;

    for (const [id, bizId, email, name, role] of users) {
      await tx.query(
        `INSERT INTO users (id, business_id, email, display_name, password_hash, role, active)
         VALUES ($1, $2, $3, $4, $5, $6, TRUE)
         ON CONFLICT (id) DO NOTHING`,
        [id, bizId, email, name, passwordHash, role],
      );
    }

    for (const [prefix, bizId] of [
      ['col_alpha', 'biz_alpha'],
      ['col_beta', 'biz_beta'],
    ] as const) {
      await tx.query(
        `INSERT INTO board_columns (id, business_id, name, position, status, allowed_transitions)
         VALUES
           ($1, $4, 'Open', 1, 'task_open', ARRAY['in_progress']),
           ($2, $4, 'In Progress', 2, 'in_progress', ARRAY['approved_or_done']),
           ($3, $4, 'Approved / Done', 3, 'approved_or_done', ARRAY['in_progress'])
         ON CONFLICT (business_id, status) DO NOTHING`,
        [`${prefix}_open`, `${prefix}_prog`, `${prefix}_done`, bizId],
      );
    }

    await tx.query(
      `INSERT INTO call_records (
        id, business_id, author_id, contact_label, participants, called_at, time_zone, notes, outcome, version, created_at, updated_at
      ) VALUES
        ('call_alpha_01', 'biz_alpha', 'usr_alpha_rep_01', 'Acme Logistics Synthetic', 'Rohan, Priya Demo', '2026-12-01T05:30:00Z', 'Asia/Kolkata', 'Reviewed Q1 renewal milestones and onboarding checklist.', 'Follow-up proposal requested', 1, '2026-12-01T05:35:00Z', '2026-12-01T05:35:00Z'),
        ('call_alpha_02', 'biz_alpha', 'usr_alpha_rep_01', 'BluePeak Supply Synthetic', 'Rohan, Arjun Demo', '2026-12-02T07:00:00Z', 'Asia/Kolkata', 'Discussed warehouse pilot roll-out schedule for January.', 'Schedule technical check', 1, '2026-12-02T07:10:00Z', '2026-12-02T07:10:00Z'),
        ('call_alpha_03', 'biz_alpha', 'usr_alpha_rep_02', 'Cedar Industrial Synthetic', 'Meera, Neha Demo', '2026-12-03T09:15:00Z', 'Asia/Kolkata', 'Confirmed pilot scope and invoicing contact.', 'Awaiting PO draft', 1, '2026-12-03T09:20:00Z', '2026-12-03T09:20:00Z'),
        ('call_beta_01', 'biz_beta', 'usr_beta_rep_01', 'Zenith Beta Synthetic', 'Vikram, Kunal Demo', '2026-12-02T08:00:00Z', 'Asia/Kolkata', 'Separate synthetic team record for isolation verification.', 'Discovery complete', 1, '2026-12-02T08:10:00Z', '2026-12-02T08:10:00Z')
       ON CONFLICT (id) DO NOTHING`,
    );

    await tx.query(
      `INSERT INTO tasks (
        id, business_id, call_id, title, notes, owner_id, created_by_id, due_at, time_zone, status, approved_at, approved_by_id, version, created_at, updated_at
      ) VALUES
        ('tsk_alpha_01', 'biz_alpha', 'call_alpha_01', 'Send synthetic pilot scope summary', 'Include bounded CSV column list.', 'usr_alpha_owner_01', 'usr_alpha_rep_01', '2026-12-10T12:00:00Z', 'Asia/Kolkata', 'task_open', NULL, NULL, 1, '2026-12-01T06:00:00Z', '2026-12-01T06:00:00Z'),
        ('tsk_alpha_02', 'biz_alpha', 'call_alpha_02', 'Prepare January pilot checklist', 'Coordinate synthetic staging dates.', 'usr_alpha_owner_01', 'usr_alpha_rep_01', '2026-12-04T12:00:00Z', 'Asia/Kolkata', 'in_progress', NULL, NULL, 2, '2026-12-02T07:15:00Z', '2026-12-02T09:00:00Z'),
        ('tsk_alpha_03', 'biz_alpha', 'call_alpha_01', '=SUM(10,20) Approved pricing sheet review', 'Synthetic formula-prefix task for CSV escaping check.', 'usr_alpha_owner_02', 'usr_alpha_rep_01', '2026-12-08T12:00:00Z', 'Asia/Kolkata', 'approved_or_done', '2026-12-03T10:00:00Z', 'usr_alpha_lead_01', 3, '2026-12-01T06:10:00Z', '2026-12-03T10:00:00Z'),
        ('tsk_alpha_04', 'biz_alpha', 'call_alpha_03', 'Confirm Cedar PO contact details', 'Assigned to second synthetic owner.', 'usr_alpha_owner_02', 'usr_alpha_rep_02', '2026-12-12T12:00:00Z', 'Asia/Kolkata', 'task_open', NULL, NULL, 1, '2026-12-03T09:30:00Z', '2026-12-03T09:30:00Z'),
        ('tsk_beta_01', 'biz_beta', 'call_beta_01', 'Beta synthetic follow-up task', 'Cross-team isolation fixture.', 'usr_beta_owner_01', 'usr_beta_rep_01', '2026-12-11T12:00:00Z', 'Asia/Kolkata', 'approved_or_done', '2026-12-03T11:00:00Z', 'usr_beta_lead_01', 2, '2026-12-02T08:30:00Z', '2026-12-03T11:00:00Z')
       ON CONFLICT (id) DO NOTHING`,
    );

    await tx.query(
      `INSERT INTO task_assignments (
        id, business_id, task_id, from_owner_id, to_owner_id, actor_id, reason, created_at
      ) VALUES
        ('asg_alpha_01', 'biz_alpha', 'tsk_alpha_01', NULL, 'usr_alpha_owner_01', 'usr_alpha_rep_01', 'Initial owner assignment', '2026-12-01T06:00:00Z'),
        ('asg_alpha_02', 'biz_alpha', 'tsk_alpha_02', NULL, 'usr_alpha_owner_01', 'usr_alpha_rep_01', 'Initial owner assignment', '2026-12-02T07:15:00Z'),
        ('asg_alpha_03', 'biz_alpha', 'tsk_alpha_03', NULL, 'usr_alpha_owner_02', 'usr_alpha_rep_01', 'Initial owner assignment', '2026-12-01T06:10:00Z'),
        ('asg_alpha_04', 'biz_alpha', 'tsk_alpha_04', NULL, 'usr_alpha_owner_02', 'usr_alpha_rep_02', 'Initial owner assignment', '2026-12-03T09:30:00Z'),
        ('asg_beta_01', 'biz_beta', 'tsk_beta_01', NULL, 'usr_beta_owner_01', 'usr_beta_rep_01', 'Initial owner assignment', '2026-12-02T08:30:00Z')
       ON CONFLICT (id) DO NOTHING`,
    );

    await tx.query(
      `INSERT INTO task_events (
        id, business_id, task_id, actor_id, action, from_state, to_state, reason, created_at
      ) VALUES
        ('evt_alpha_01', 'biz_alpha', 'tsk_alpha_01', 'usr_alpha_rep_01', 'created', NULL, 'task_open', NULL, '2026-12-01T06:00:00Z'),
        ('evt_alpha_02', 'biz_alpha', 'tsk_alpha_02', 'usr_alpha_rep_01', 'created', NULL, 'task_open', NULL, '2026-12-02T07:15:00Z'),
        ('evt_alpha_03', 'biz_alpha', 'tsk_alpha_02', 'usr_alpha_owner_01', 'moved', 'task_open', 'in_progress', NULL, '2026-12-02T09:00:00Z'),
        ('evt_alpha_04', 'biz_alpha', 'tsk_alpha_03', 'usr_alpha_rep_01', 'created', NULL, 'task_open', NULL, '2026-12-01T06:10:00Z'),
        ('evt_alpha_05', 'biz_alpha', 'tsk_alpha_03', 'usr_alpha_rep_01', 'moved', 'task_open', 'in_progress', NULL, '2026-12-02T10:00:00Z'),
        ('evt_alpha_06', 'biz_alpha', 'tsk_alpha_03', 'usr_alpha_lead_01', 'approved', 'in_progress', 'approved_or_done', NULL, '2026-12-03T10:00:00Z'),
        ('evt_alpha_07', 'biz_alpha', 'tsk_alpha_04', 'usr_alpha_rep_02', 'created', NULL, 'task_open', NULL, '2026-12-03T09:30:00Z'),
        ('evt_beta_01', 'biz_beta', 'tsk_beta_01', 'usr_beta_rep_01', 'created', NULL, 'task_open', NULL, '2026-12-02T08:30:00Z')
       ON CONFLICT (id) DO NOTHING`,
    );

    await tx.query(
      `INSERT INTO audit_entries (id, business_id, actor, action, resource, outcome, timestamp)
       VALUES
         ('aud_seed_01', 'biz_alpha', 'usr_alpha_lead_01', 'seed.init', 'business:biz_alpha', 'succeeded', '2026-12-01T05:00:00Z'),
         ('aud_seed_02', 'biz_beta', 'usr_beta_lead_01', 'seed.init', 'business:biz_beta', 'succeeded', '2026-12-01T05:00:00Z')
       ON CONFLICT (id) DO NOTHING`,
    );
  });
}

async function main(): Promise<void> {
  const env = getEnv();
  const db = await createDatabase(env.DATABASE_URL);
  try {
    await seedDatabase(db);
    console.log(JSON.stringify({ action: 'seed', status: 'succeeded' }));
  } finally {
    await db.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
