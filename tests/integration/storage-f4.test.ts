import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GET as downloadExportRoute } from '@/app/api/exports/[id]/download/route';
import { POST as createExportRoute } from '@/app/api/exports/route';
import {
  buildExportFileKey,
  PrivateFilesystemExportStorage,
} from '@/domain/exports/private-fs-storage';
import { setExportStorageForTests } from '@/domain/exports/storage-interface';
import { setDbForTests, type Database } from '@/lib/db';
import { resetEnvCacheForTests } from '@/lib/env';
import { resetRateLimitsForTests } from '@/lib/rate-limit';
import { authedRequest, loginAs } from '../helpers/auth-client';
import { createTestDatabase, resetTestDatabase } from '../helpers/test-db';

const ORIGIN = 'https://meetinglog.example.test';

async function listRouteFiles(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listRouteFiles(full)));
    } else if (entry.name === 'route.ts') {
      files.push(full);
    }
  }
  return files;
}

describe('Stage 33: Private filesystem export storage, authenticated download headers, and no-upload guarantee (ML-F4-P, ML-F4-F)', () => {
  let db: Database;
  let tmpStorageDir: string;

  beforeAll(async () => {
    tmpStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ml-export-int-'));
    process.env.APP_ORIGIN = ORIGIN;
    process.env.DATABASE_URL = 'pglite://memory';
    process.env.SESSION_SECRET = 'synthetic-test-session-secret-minimum-32-chars';
    process.env.EXPORT_STORAGE_DIR = tmpStorageDir;
    resetEnvCacheForTests();
    setExportStorageForTests(null); // Exercise production PrivateFilesystemExportStorage!
    db = await createTestDatabase();
    setDbForTests(db);
  });

  beforeEach(async () => {
    resetRateLimitsForTests();
    await resetTestDatabase(db);
  });

  afterAll(async () => {
    setDbForTests(null);
    await db.close();
    await fs.rm(tmpStorageDir, { recursive: true, force: true });
  });

  it('ML-F4-P & ML-F4-F: writes CSV to private filesystem store, serves authenticated download with attachment + nosniff + private, no-store, denies unauthorized actors, and deletes by key', async () => {
    const rep = await loginAs('rep1.alpha@example.test', ORIGIN);
    const owner = await loginAs('owner1.alpha@example.test', ORIGIN);
    const betaLead = await loginAs('lead.beta@example.test', ORIGIN);

    const createRes = await createExportRoute(
      authedRequest(`${ORIGIN}/api/exports`, rep, {
        method: 'POST',
        body: JSON.stringify({ idempotencyKey: 'idem_fs_store_01' }),
      }),
    );
    expect(createRes.status).toBe(201);
    const createdBody = (await createRes.json()) as {
      batch: { id: string; status: string };
    };
    expect(createdBody.batch.status).toBe('completed');

    // Authenticated download returns exact bytes + required security headers
    const dlRes = await downloadExportRoute(
      authedRequest(`${ORIGIN}/api/exports/${createdBody.batch.id}/download`, rep),
      { params: Promise.resolve({ id: createdBody.batch.id }) },
    );
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get('content-type')).toContain('text/csv');
    expect(dlRes.headers.get('content-disposition')).toContain('attachment;');
    expect(dlRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(dlRes.headers.get('cache-control')).toBe('private, no-store');
    const bodyText = await dlRes.text();
    expect(bodyText).toContain("'=SUM(10,20) Approved pricing sheet review");

    // Anonymous (401), task_owner (403), and cross-team (404) downloads are denied
    const anonDl = await downloadExportRoute(
      new Request(`${ORIGIN}/api/exports/${createdBody.batch.id}/download`),
      { params: Promise.resolve({ id: createdBody.batch.id }) },
    );
    expect(anonDl.status).toBe(401);

    const ownerDl = await downloadExportRoute(
      authedRequest(`${ORIGIN}/api/exports/${createdBody.batch.id}/download`, owner),
      { params: Promise.resolve({ id: createdBody.batch.id }) },
    );
    expect(ownerDl.status).toBe(403);

    const crossTeamDl = await downloadExportRoute(
      authedRequest(`${ORIGIN}/api/exports/${createdBody.batch.id}/download`, betaLead),
      { params: Promise.resolve({ id: createdBody.batch.id }) },
    );
    expect(crossTeamDl.status).toBe(404);

    // Delete-by-key removes file from disk; subsequent download returns 404
    const fsStore = new PrivateFilesystemExportStorage(tmpStorageDir);
    await fsStore.delete(buildExportFileKey('biz_alpha', createdBody.batch.id));
    const afterDeleteDl = await downloadExportRoute(
      authedRequest(`${ORIGIN}/api/exports/${createdBody.batch.id}/download`, rep),
      { params: Promise.resolve({ id: createdBody.batch.id }) },
    );
    expect(afterDeleteDl.status).toBe(404);
  });

  it('ML-F4-F: failing filesystem store marks batch failed without altering tasks, and codebase exposes zero upload routes', async () => {
    const rep = await loginAs('rep1.alpha@example.test', ORIGIN);

    const tasksBefore = await db.query<{ id: string; status: string; version: number }>(
      `SELECT id, status, version FROM tasks WHERE business_id = 'biz_alpha' ORDER BY id ASC`,
    );

    // Point storage override at a file path (not a directory) so mkdir/write fails deterministically
    const brokenFileAsDir = path.join(tmpStorageDir, 'not-a-directory-file');
    await fs.writeFile(brokenFileAsDir, 'blocker');
    setExportStorageForTests(new PrivateFilesystemExportStorage(brokenFileAsDir));

    try {
      const failRes = await createExportRoute(
        authedRequest(`${ORIGIN}/api/exports`, rep, {
          method: 'POST',
          body: JSON.stringify({ idempotencyKey: 'idem_fs_fail_01' }),
        }),
      );
      expect(failRes.status).toBe(500);

      const tasksAfter = await db.query<{ id: string; status: string; version: number }>(
        `SELECT id, status, version FROM tasks WHERE business_id = 'biz_alpha' ORDER BY id ASC`,
      );
      expect(tasksAfter.rows).toEqual(tasksBefore.rows);

      const batchCheck = await db.query<{ status: string }>(
        `SELECT status FROM export_batches WHERE business_id = 'biz_alpha' AND idempotency_key = 'idem_fs_fail_01'`,
      );
      expect(batchCheck.rows[0]?.status).toBe('failed');
    } finally {
      setExportStorageForTests(null);
    }

    // Verify zero upload / multipart / audio routes exist in src/app/api
    const apiRoot = path.resolve(process.cwd(), 'src/app/api');
    const routeFiles = await listRouteFiles(apiRoot);
    expect(routeFiles.length).toBeGreaterThan(0);
    for (const file of routeFiles) {
      expect(file).not.toMatch(/upload|audio|recording|transcri/i);
      const source = await fs.readFile(file, 'utf8');
      expect(source).not.toMatch(/formData\s*\(/);
    }
  });
});
