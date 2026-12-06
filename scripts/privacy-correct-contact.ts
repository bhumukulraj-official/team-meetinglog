import { wireDenialAudit } from '../src/domain/audit/record-audit';
import { correctContactLabel } from '../src/domain/privacy/admin-privacy';
import { createDatabase } from '../src/lib/db';
import { getEnv } from '../src/lib/env';

function readArg(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  return idx >= 0 ? args[idx + 1] : undefined;
}

// One-off team-scoped contact correction CLI (dry-run by default).
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const businessId = readArg(args, '--business');
  const actorUserId = readArg(args, '--actor');
  const fromContactLabel = readArg(args, '--from');
  const toContactLabel = readArg(args, '--to');

  if (!businessId || !actorUserId || !fromContactLabel || !toContactLabel) {
    throw new Error(
      'Usage: npx tsx scripts/privacy-correct-contact.ts --business <id> --actor <teamLeadUserId> --from <oldLabel> --to <newLabel> [--apply --confirm-owner-approved-correction]',
    );
  }

  const apply = args.includes('--apply');
  const ownerApproved = args.includes('--confirm-owner-approved-correction');
  const env = getEnv();
  const db = await createDatabase(env.DATABASE_URL);
  wireDenialAudit();

  try {
    const userRes = await db.query<{
      id: string;
      business_id: string;
      email: string;
      display_name: string;
      role: 'team_lead' | 'rep' | 'task_owner';
      active: boolean;
    }>(`SELECT id, business_id, email, display_name, role, active FROM users WHERE id = $1`, [
      actorUserId,
    ]);
    const row = userRes.rows[0];
    if (!row || !row.active) {
      throw new Error('Active team_lead actor not found');
    }

    const report = await correctContactLabel(
      db,
      {
        userId: row.id,
        businessId: row.business_id,
        email: row.email,
        displayName: row.display_name,
        role: row.role,
        active: row.active,
      },
      {
        businessId,
        fromContactLabel,
        toContactLabel,
        apply,
        ownerApproved,
      },
    );
    console.log(JSON.stringify({ action: 'privacy.contact.correct', ...report }));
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
