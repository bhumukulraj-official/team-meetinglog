import { wireDenialAudit } from '../src/domain/audit/record-audit';
import { PrivateFilesystemExportStorage } from '../src/domain/exports/private-fs-storage';
import { hardEraseCustomerContent } from '../src/domain/privacy/admin-privacy';
import { createDatabase } from '../src/lib/db';
import { getEnv } from '../src/lib/env';

function readArg(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  return idx >= 0 ? args[idx + 1] : undefined;
}

// One-off team-scoped hard-erase CLI (dry-run by default; requires explicit owner approval).
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const businessId = readArg(args, '--business');
  const actorUserId = readArg(args, '--actor');
  const contactLabel = readArg(args, '--contact-label');
  const callId = readArg(args, '--call-id');

  if (!businessId || !actorUserId || (!contactLabel && !callId)) {
    throw new Error(
      'Usage: npx tsx scripts/privacy-hard-erase.ts --business <id> --actor <teamLeadUserId> (--contact-label <label> | --call-id <callId>) [--apply --confirm-owner-approved-erasure]',
    );
  }

  const apply = args.includes('--apply');
  const ownerApproved = args.includes('--confirm-owner-approved-erasure');
  const env = getEnv();
  const db = await createDatabase(env.DATABASE_URL);
  const storage = new PrivateFilesystemExportStorage(env.EXPORT_STORAGE_DIR);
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

    const report = await hardEraseCustomerContent(
      db,
      storage,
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
        contactLabel,
        callId,
        apply,
        ownerApproved,
      },
    );
    console.log(JSON.stringify({ action: 'privacy.content.hard_erase', ...report }));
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
