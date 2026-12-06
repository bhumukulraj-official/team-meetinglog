# Secrets Inventory & Rotation Procedure — MeetingLog (`v0.1.0`)

- **Security rule (`01-AGENT-RULES.md`, `02-STANDARDS.md §S1/§S5`):** This document lists **variable names and rotation procedures only** — never secret values. Live secrets are entered directly into the client's host secret store by a human operator and are never committed to Git or pasted into chat.

---

## 1. Secret & Credential Register

| Secret Name | Consumed By | Purpose & Minimum Strength | Where Stored in Production | What Breaks If Invalid / Missing |
|---|---|---|---|---|
| `SESSION_SECRET` | `src/lib/env.ts` (`>= 32` chars) | Application-level secret validated at startup; environment-unique session/deployment guard | Host environment secret store | Application refuses to start (`Invalid environment configuration`) |
| `DATABASE_URL` | `src/lib/db.ts`, `scripts/{migrate,seed,provision,backup}.ts` | PostgreSQL TLS connection string (`postgresql://...`) containing DB role credentials | Host environment secret store | Application startup / readiness probe `/api/health/ready` fails (`503`); CLI DB scripts fail |
| `BACKUP_ENCRYPTION_KEY` | `scripts/backup.ts`, `scripts/restore.ts` (`>= 32` chars) | Passphrase derived via `scrypt` to encrypt/decrypt `AES-256-GCM` `.mlbak` archives | Backup runner secret store + offline client cold vault (separate from runtime app secrets) | `npm run db:backup` refuses to run; `npm run db:restore` fails GCM authentication if mismatched |
| `RESTORE_DATABASE_URL` | `scripts/restore.ts` (one-off drill/recovery only) | Isolated empty PostgreSQL target connection string for restore drills or disaster recovery | Supplied ephemeral env var during operator-run restore only | `npm run db:restore` refuses to run |
| User passwords (`users.password_hash`) | `scripts/provision.ts` -> `src/domain/access/session.ts` | Individual operator login credentials hashed at rest with Argon2id (`m=19456, t=2, p=1`) | `users.password_hash` column in PostgreSQL (plaintext never stored) | Affected user cannot sign in (`401 UNAUTHENTICATED`) |

*(Note: MeetingLog uses no third-party API keys, webhook signing secrets, SMTP/SMS tokens, or OAuth client secrets.)*

---

## 2. Handover & Routine Rotation Procedures

### 2.1 Mandatory Handover Cutover Rotation (`docs/handover/HANDOVER.md`)
Before loading any real customer call notes and before revoking studio/developer staging access:
1. Provision the client's own production PostgreSQL role, `SESSION_SECRET` (`openssl rand -base64 48`), and `BACKUP_ENCRYPTION_KEY` (`openssl rand -base64 48`) directly inside the client-owned hosting and backup accounts.
2. Provision real team accounts via `scripts/provision.ts` using strong unique passwords (never run `npm run db:seed` in production).
3. Verify login, call/task/board/export smoke, and isolated backup/restore on the client's environment, then remove temporary developer access.

### 2.2 Rotating `SESSION_SECRET` & Invalidating Active Sessions
1. Update `SESSION_SECRET` in the host secret store with a fresh ≥32-character CSPRNG string.
2. Restart the Next.js server (`npm run start`) and clear server-backed sessions:
   ```sql
   DELETE FROM sessions;
   ```
3. Impact: All currently signed-in team leads, reps, and task owners are immediately signed out and must sign in again on `/login`. No calls, tasks, exports, or audit entries are affected.

### 2.3 Rotating `DATABASE_URL` Credentials
1. Create a secondary PostgreSQL login role with least-privilege DML access on the `public` schema (or rotate the existing role password during a brief maintenance window).
2. Update `DATABASE_URL` in the host secret store and restart the application.
3. Verify `curl -fsS "$APP_ORIGIN/api/health/ready"` returns `200`, then drop or lock the old database credential.

### 2.4 Rotating `BACKUP_ENCRYPTION_KEY`
1. Generate a new ≥32-character CSPRNG passphrase in the backup job's secret store.
2. Retain the previous passphrase in the client's offline key vault until all `.mlbak` archives encrypted under the previous key age past `BACKUP_RETENTION_DAYS` (`7` days default), then purge the retired key.

### 2.5 Rotating / Revoking a Team Member Credential
- To rotate a password or deactivate a departing team member immediately:
  ```sql
  UPDATE users SET active = FALSE, updated_at = NOW() WHERE business_id = $1 AND email = $2;
  DELETE FROM sessions WHERE business_id = $1 AND user_id = $3;
  ```
  `resolveSessionFromRequest` checks `users.active = TRUE` on every request, revoking access immediately.
