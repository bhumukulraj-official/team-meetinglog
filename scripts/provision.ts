import { hash } from '@node-rs/argon2';
import { z } from 'zod';
import { getClock } from '../src/lib/clock';
import { createDatabase, type Database } from '../src/lib/db';
import { getEnv } from '../src/lib/env';
import type { Role } from '../src/domain/access/types';

const provisionSchema = z.object({
  businessId: z.string().min(3).max(100),
  businessSlug: z.string().min(2).max(100),
  businessName: z.string().min(1).max(200),
  userId: z.string().min(3).max(100),
  email: z.string().email().max(320),
  displayName: z.string().min(1).max(200),
  password: z.string().min(12).max(256),
  role: z.enum(['team_lead', 'rep', 'task_owner', 'worker']),
});

export interface ProvisionUserInput {
  businessId: string;
  businessSlug: string;
  businessName: string;
  userId: string;
  email: string;
  displayName: string;
  password: string;
  role: Exclude<Role, 'anonymous'>;
}

export async function provisionTeamAndUser(
  db: Database,
  rawInput: ProvisionUserInput,
): Promise<void> {
  const input = provisionSchema.parse(rawInput);
  const passwordHash = await hash(input.password, {
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });

  await db.withTransaction(async (tx) => {
    await tx.query(
      `INSERT INTO businesses (id, slug, name)
       VALUES ($1, $2, $3)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, updated_at = NOW()`,
      [input.businessId, input.businessSlug, input.businessName],
    );

    await tx.query(
      `INSERT INTO users (id, business_id, email, display_name, password_hash, role, active)
       VALUES ($1, $2, $3, $4, $5, $6, TRUE)
       ON CONFLICT (id) DO UPDATE SET
         email = EXCLUDED.email,
         display_name = EXCLUDED.display_name,
         password_hash = EXCLUDED.password_hash,
         role = EXCLUDED.role,
         active = TRUE,
         updated_at = NOW()`,
      [
        input.userId,
        input.businessId,
        input.email.toLowerCase(),
        input.displayName,
        passwordHash,
        input.role,
      ],
    );
  });
}

export async function deactivateUser(
  db: Database,
  businessId: string,
  userId: string,
): Promise<void> {
  const nowIso = getClock().now().toISOString();
  await db.withTransaction(async (tx) => {
    await tx.query(
      `UPDATE users SET active = FALSE, updated_at = $1 WHERE business_id = $2 AND id = $3`,
      [nowIso, businessId, userId],
    );
    await tx.query(
      `UPDATE sessions SET revoked_at = $1 WHERE business_id = $2 AND user_id = $3 AND revoked_at IS NULL`,
      [nowIso, businessId, userId],
    );
  });
}

async function main(): Promise<void> {
  const command = process.argv[2];
  const env = getEnv();
  const db = await createDatabase(env.DATABASE_URL);
  try {
    if (command === 'deactivate') {
      const businessId = process.argv[3];
      const userId = process.argv[4];
      if (!businessId || !userId) {
        throw new Error('Usage: tsx scripts/provision.ts deactivate <businessId> <userId>');
      }
      await deactivateUser(db, businessId, userId);
      console.log(JSON.stringify({ action: 'deactivate_user', businessId, userId }));
      return;
    }

    if (command === 'add-user') {
      const password = process.env.PROVISION_USER_PASSWORD;
      if (!password) {
        throw new Error('PROVISION_USER_PASSWORD env variable is required for add-user');
      }
      const [, , , businessId, businessSlug, businessName, userId, email, displayName, role] =
        process.argv;
      await provisionTeamAndUser(db, {
        businessId: businessId ?? '',
        businessSlug: businessSlug ?? '',
        businessName: businessName ?? '',
        userId: userId ?? '',
        email: email ?? '',
        displayName: displayName ?? '',
        password,
        role: (role as Exclude<Role, 'anonymous'>) ?? 'rep',
      });
      console.log(JSON.stringify({ action: 'provision_user', businessId, userId, role }));
      return;
    }

    throw new Error('Usage: tsx scripts/provision.ts <add-user|deactivate> ...');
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
