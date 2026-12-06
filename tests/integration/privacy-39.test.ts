import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PATCH as patchCallRoute } from '@/app/api/calls/[id]/route';
import { POST as createTaskRoute } from '@/app/api/calls/[id]/tasks/route';
import { POST as createCallRoute } from '@/app/api/calls/route';
import { GET as downloadExportRoute } from '@/app/api/exports/[id]/download/route';
import { POST as createExportRoute } from '@/app/api/exports/route';
import { POST as approveTaskRoute } from '@/app/api/tasks/[id]/approve/route';
import { POST as moveTaskRoute } from '@/app/api/tasks/[id]/move/route';
import { createServiceActor } from '@/domain/access/service-actor';
import type { AuthenticatedActor } from '@/domain/access/types';
import { PrivateFilesystemExportStorage } from '@/domain/exports/private-fs-storage';
import { setExportStorageForTests } from '@/domain/exports/storage-interface';
import { correctContactLabel, hardEraseCustomerContent } from '@/domain/privacy/admin-privacy';
import { setDbForTests, type Database } from '@/lib/db';
import { resetEnvCacheForTests } from '@/lib/env';
import { setLogSinkForTests } from '@/lib/logger';
import { authedRequest, loginAs } from '../helpers/auth-client';
import { createTestDatabase, resetTestDatabase } from '../helpers/test-db';

const APP_ORIGIN = 'https://meetinglog.example.test';

const ALPHA_LEAD: AuthenticatedActor = {
  userId: 'usr_alpha_lead_01',
  businessId: 'biz_alpha',
  email: 'lead.alpha@example.test',
  displayName: 'Asha Synthetic',
  role: 'team_lead',
  active: true,
};

describe('Stage 39: End-to-end log/error/URL redaction and team-scoped correction & hard-erase hooks (ML-X-06)', () => {
  let db: Database;
  let tmpStorageDir: string;
  let storage: PrivateFilesystemExportStorage;
  let capturedLogs: string[] = [];

  beforeAll(async () => {
    tmpStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ml-privacy-39-'));
    storage = new PrivateFilesystemExportStorage(tmpStorageDir);
    process.env.DATABASE_URL = 'pglite://memory';
    process.env.SESSION_SECRET = 'synthetic-test-session-secret-minimum-32-chars';
    process.env.APP_ORIGIN = APP_ORIGIN;
    process.env.EXPORT_STORAGE_DIR = tmpStorageDir;
    resetEnvCacheForTests();
    db = await createTestDatabase();
    setDbForTests(db);
    setExportStorageForTests(storage);
  });

  beforeEach(async () => {
    capturedLogs = [];
    setLogSinkForTests((line) => {
      capturedLogs.push(line);
    });
    await resetTestDatabase(db);
  });

  afterAll(async () => {
    setLogSinkForTests(null);
    setExportStorageForTests(null);
    setDbForTests(null);
    await db.close();
    await fs.rm(tmpStorageDir, { recursive: true, force: true });
  });

  it('ML-X-06: leaks zero call/task/CSV content into logs, error responses, audit rows, or URLs across create, edit, error, stale-version, and export flows', async () => {
    const repSession = await loginAs('rep1.alpha@example.test', APP_ORIGIN);
    const SECRET_MARKERS = [
      'CanaryContact-9941-Synthetic',
      'CanaryParticipant-7732-Synthetic',
      'CanaryCallNotes-8821-Confidential',
      'CanaryOutcome-5519-FollowUp',
      'CanaryTaskTitle-6610-Action',
      'CanaryTaskNotes-4402-Internal',
    ];

    // 1. Create call with unique synthetic markers
    const createCallRes = await createCallRoute(
      authedRequest(
        `${APP_ORIGIN}/api/calls`,
        repSession,
        {
          method: 'POST',
          body: JSON.stringify({
            contactLabel: SECRET_MARKERS[0],
            participants: SECRET_MARKERS[1],
            calledAt: '2026-12-06T10:00:00Z',
            timeZone: 'Asia/Kolkata',
            notes: SECRET_MARKERS[2],
            outcome: SECRET_MARKERS[3],
          }),
        },
        APP_ORIGIN,
      ),
    );
    expect(createCallRes.status).toBe(201);
    const { call } = (await createCallRes.json()) as { call: { id: string; version: number } };

    // 2. Trigger 422 validation error and 409 stale-version error carrying secret markers
    const badPatchRes = await patchCallRoute(
      authedRequest(
        `${APP_ORIGIN}/api/calls/${call.id}`,
        repSession,
        {
          method: 'PATCH',
          body: JSON.stringify({
            contactLabel: '',
            participants: SECRET_MARKERS[1],
            calledAt: '2026-12-06T10:00:00Z',
            timeZone: 'Invalid/Zone',
            notes: SECRET_MARKERS[2],
            outcome: SECRET_MARKERS[3],
            version: call.version,
          }),
        },
        APP_ORIGIN,
      ),
      { params: Promise.resolve({ id: call.id }) },
    );
    expect(badPatchRes.status).toBe(422);
    const badPatchText = await badPatchRes.text();

    const stalePatchRes = await patchCallRoute(
      authedRequest(
        `${APP_ORIGIN}/api/calls/${call.id}`,
        repSession,
        {
          method: 'PATCH',
          body: JSON.stringify({
            contactLabel: SECRET_MARKERS[0],
            participants: SECRET_MARKERS[1],
            calledAt: '2026-12-06T10:00:00Z',
            timeZone: 'Asia/Kolkata',
            notes: SECRET_MARKERS[2],
            outcome: SECRET_MARKERS[3],
            version: 999,
          }),
        },
        APP_ORIGIN,
      ),
      { params: Promise.resolve({ id: call.id }) },
    );
    expect(stalePatchRes.status).toBe(409);
    const stalePatchText = await stalePatchRes.text();

    // 3. Create task, move -> approve -> export -> download
    const createTaskRes = await createTaskRoute(
      authedRequest(
        `${APP_ORIGIN}/api/calls/${call.id}/tasks`,
        repSession,
        {
          method: 'POST',
          body: JSON.stringify({
            ownerId: 'usr_alpha_owner_01',
            title: SECRET_MARKERS[4],
            notes: SECRET_MARKERS[5],
            dueAt: '2026-12-09T10:00:00Z',
            timeZone: 'Asia/Kolkata',
          }),
        },
        APP_ORIGIN,
      ),
      { params: Promise.resolve({ id: call.id }) },
    );
    expect(createTaskRes.status).toBe(201);
    const { task } = (await createTaskRes.json()) as { task: { id: string } };

    await moveTaskRoute(
      authedRequest(
        `${APP_ORIGIN}/api/tasks/${task.id}/move`,
        repSession,
        {
          method: 'POST',
          body: JSON.stringify({ toStatus: 'in_progress', version: 1 }),
        },
        APP_ORIGIN,
      ),
      { params: Promise.resolve({ id: task.id }) },
    );
    await approveTaskRoute(
      authedRequest(
        `${APP_ORIGIN}/api/tasks/${task.id}/approve`,
        repSession,
        {
          method: 'POST',
          body: JSON.stringify({ version: 2 }),
        },
        APP_ORIGIN,
      ),
      { params: Promise.resolve({ id: task.id }) },
    );

    const exportRes = await createExportRoute(
      authedRequest(
        `${APP_ORIGIN}/api/exports`,
        repSession,
        {
          method: 'POST',
          body: JSON.stringify({
            idempotencyKey: 'idem_privacy_39',
            selectedColumns: ['taskId', 'taskTitle', 'contactLabel'],
          }),
        },
        APP_ORIGIN,
      ),
    );
    expect(exportRes.status).toBe(201);
    const { batch } = (await exportRes.json()) as {
      batch: { id: string; downloadUrl: string };
    };

    const dlRes = await downloadExportRoute(
      authedRequest(`${APP_ORIGIN}${batch.downloadUrl}`, repSession, { method: 'GET' }, APP_ORIGIN),
      { params: Promise.resolve({ id: batch.id }) },
    );
    expect(dlRes.status).toBe(200);

    const auditRows = await db.query<{ action: string; resource: string; actor: string }>(
      `SELECT action, resource, actor FROM audit_entries`,
    );

    const logBlob = capturedLogs.join('\n');
    const auditBlob = JSON.stringify(auditRows.rows);

    for (const marker of SECRET_MARKERS) {
      expect(logBlob).not.toContain(marker);
      expect(badPatchText).not.toContain(marker);
      expect(stalePatchText).not.toContain(marker);
      expect(batch.downloadUrl).not.toContain(marker);
      expect(auditBlob).not.toContain(marker);
    }
  });

  it('enforces team-scoped dry-run default, owner approval, and service-actor block on contact correction and hard erase while keeping content-free audit', async () => {
    const svc = createServiceActor('biz_alpha');

    // Service actor is blocked from correction and hard erase
    await expect(
      correctContactLabel(db, svc, {
        businessId: 'biz_alpha',
        fromContactLabel: 'Acme Logistics Synthetic',
        toContactLabel: 'Acme Freight Synthetic',
      }),
    ).rejects.toMatchObject({ status: 403 });

    await expect(
      hardEraseCustomerContent(db, storage, svc, {
        businessId: 'biz_alpha',
        contactLabel: 'Acme Logistics Synthetic',
      }),
    ).rejects.toMatchObject({ status: 403 });

    // Correction: dry-run changes nothing; apply updates only biz_alpha
    const corrDry = await correctContactLabel(db, ALPHA_LEAD, {
      businessId: 'biz_alpha',
      fromContactLabel: 'Acme Logistics Synthetic',
      toContactLabel: 'Acme Freight Corrected',
    });
    expect(corrDry.dryRun).toBe(true);
    expect(corrDry.matchedCallCount).toBe(1);

    const corrApply = await correctContactLabel(db, ALPHA_LEAD, {
      businessId: 'biz_alpha',
      fromContactLabel: 'Acme Logistics Synthetic',
      toContactLabel: 'Acme Freight Corrected',
      apply: true,
      ownerApproved: true,
    });
    expect(corrApply.dryRun).toBe(false);
    expect(corrApply.matchedCallCount).toBe(1);

    // Hard erase: dry-run changes nothing; unapproved apply throws; approved apply scrubs content & exports for biz_alpha only
    const eraseDry = await hardEraseCustomerContent(db, storage, ALPHA_LEAD, {
      businessId: 'biz_alpha',
      contactLabel: 'Acme Freight Corrected',
    });
    expect(eraseDry.dryRun).toBe(true);
    expect(eraseDry.matchedCallCount).toBe(1);
    expect(eraseDry.matchedTaskCount).toBe(2);

    await expect(
      hardEraseCustomerContent(db, storage, ALPHA_LEAD, {
        businessId: 'biz_alpha',
        contactLabel: 'Acme Freight Corrected',
        apply: true,
        ownerApproved: false,
      }),
    ).rejects.toThrow(/owner approval/i);

    const eraseApply = await hardEraseCustomerContent(db, storage, ALPHA_LEAD, {
      businessId: 'biz_alpha',
      contactLabel: 'Acme Freight Corrected',
      apply: true,
      ownerApproved: true,
    });
    expect(eraseApply.dryRun).toBe(false);
    expect(eraseApply.matchedCallCount).toBe(1);
    expect(eraseApply.matchedTaskCount).toBe(2);

    // Targeted call & linked tasks are erased; other biz_alpha calls and biz_beta calls remain intact
    const erasedCall = await db.query<{
      contact_label: string;
      notes: string;
      purged_at: Date | null;
    }>(`SELECT contact_label, notes, purged_at FROM call_records WHERE id = 'call_alpha_01'`);
    expect(erasedCall.rows[0]?.contact_label).toBe('[ERASED]');
    expect(erasedCall.rows[0]?.notes).toBe('[ERASED]');
    expect(erasedCall.rows[0]?.purged_at).toBeTruthy();

    const untouchedAlphaCall = await db.query<{ contact_label: string; purged_at: Date | null }>(
      `SELECT contact_label, purged_at FROM call_records WHERE id = 'call_alpha_02'`,
    );
    expect(untouchedAlphaCall.rows[0]?.contact_label).toBe('BluePeak Supply Synthetic');
    expect(untouchedAlphaCall.rows[0]?.purged_at).toBeNull();

    const untouchedBetaCall = await db.query<{ contact_label: string; purged_at: Date | null }>(
      `SELECT contact_label, purged_at FROM call_records WHERE id = 'call_beta_01'`,
    );
    expect(untouchedBetaCall.rows[0]?.purged_at).toBeNull();

    // Audit entries exist for correction and hard erase and hold zero contact labels
    const privacyAudit = await db.query<{ action: string; resource: string }>(
      `SELECT action, resource FROM audit_entries WHERE business_id = 'biz_alpha' AND action LIKE 'privacy.%' ORDER BY action ASC`,
    );
    expect(privacyAudit.rows.map((r) => r.action)).toEqual([
      'privacy.contact.correct',
      'privacy.content.hard_erase',
    ]);
    expect(JSON.stringify(privacyAudit.rows)).not.toContain('Acme');
  });
});
