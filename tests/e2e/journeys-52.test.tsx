import { E2E_APP_ORIGIN, e2eDomWindow } from '../helpers/node-dom-setup';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BoardScreen } from '@/components/BoardScreen';
import { CallDetailScreen } from '@/components/CallDetailScreen';
import { CallsScreen } from '@/components/CallsScreen';
import { ExportsScreen } from '@/components/ExportsScreen';
import { LoginForm } from '@/components/LoginForm';
import { PrivateFilesystemExportStorage } from '@/domain/exports/private-fs-storage';
import { setExportStorageForTests } from '@/domain/exports/storage-interface';
import { setClockForTests } from '@/lib/clock';
import { setDbForTests, type Database } from '@/lib/db';
import { resetEnvCacheForTests } from '@/lib/env';
import { resetRateLimitsForTests } from '@/lib/rate-limit';
import { SYNTHETIC_SEED_PASSWORD } from '../../scripts/seed';
import { createInProcessAppBridge } from '../helpers/in-process-http-bridge';
import { createTestDatabase, resetTestDatabase } from '../helpers/test-db';

const navigatedPaths: string[] = [];

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: (dest: string) => {
      navigatedPaths.push(dest);
    },
    refresh: vi.fn(),
  }),
}));

describe('Stage 52: End-to-End Acceptance Journeys J1 & J2', () => {
  let db: Database;
  let tmpStorageDir: string;
  let storage: PrivateFilesystemExportStorage;
  let bridge: ReturnType<typeof createInProcessAppBridge>;

  beforeAll(async () => {
    tmpStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ml-e2e-52-'));
    storage = new PrivateFilesystemExportStorage(tmpStorageDir);
    process.env.DATABASE_URL = 'pglite://memory';
    process.env.SESSION_SECRET = 'synthetic-test-session-secret-minimum-32-chars';
    process.env.APP_ORIGIN = E2E_APP_ORIGIN;
    process.env.EXPORT_STORAGE_DIR = tmpStorageDir;
    resetEnvCacheForTests();
    db = await createTestDatabase();
    setDbForTests(db);
    setExportStorageForTests(storage);
    bridge = createInProcessAppBridge(E2E_APP_ORIGIN);
  });

  beforeEach(async () => {
    navigatedPaths.length = 0;
    bridge.clearCookies();
    resetRateLimitsForTests();
    setClockForTests({ now: () => new Date('2026-12-06T12:00:00.000Z') });
    await resetTestDatabase(db);
    const fetchMock = (input: RequestInfo | URL, init?: RequestInit) =>
      bridge.dispatch(input, init);
    vi.spyOn(globalThis, 'fetch').mockImplementation(fetchMock);
    (e2eDomWindow as unknown as { fetch: typeof fetch }).fetch = fetchMock;
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    setClockForTests(null);
    setExportStorageForTests(null);
    setDbForTests(null);
    await db.close();
    await fs.rm(tmpStorageDir, { recursive: true, force: true });
    await e2eDomWindow.happyDOM.close();
  });

  it('J1 (ML-F1-P, ML-F2-P, ML-F3-P, ML-F4-P): rep signs in, records typed call, creates owned task with due date, moves and approves on board, and downloads formula-safe CSV', async () => {
    const user = userEvent.setup({ document: e2eDomWindow.document as unknown as Document });

    // 1. Sign in as rep via LoginForm UI
    const loginView = render(<LoginForm showSyntheticDemoAccounts={false} />);
    await user.type(screen.getByLabelText(/team email/i), 'rep1.alpha@example.test');
    await user.type(screen.getByLabelText(/password/i), SYNTHETIC_SEED_PASSWORD);
    await user.click(screen.getByRole('button', { name: /sign in/i }));
    await waitFor(() => {
      expect(navigatedPaths).toContain('/calls');
    });
    loginView.unmount();

    // 2. Record a typed call via CallsScreen UI
    const callsView = render(<CallsScreen />);
    await screen.findByRole('heading', { name: /typed call records/i });
    await user.type(
      screen.getByLabelText(/contact or company label/i),
      'Deccan Industrial Synthetic',
    );
    await user.type(
      screen.getByLabelText(/typed call notes/i),
      'Discussed Q1 spare-parts schedule; send quote.',
    );
    await user.click(screen.getByRole('button', { name: /save call record/i }));

    const createdCallLink = await screen.findByRole('link', {
      name: 'Deccan Industrial Synthetic',
    });
    const callHref = createdCallLink.getAttribute('href') ?? '';
    expect(callHref).toMatch(/^\/calls\/call_/);
    const createdCallId = callHref.replace('/calls/', '');
    callsView.unmount();

    // 3. Open CallDetailScreen and create a follow-up task with explicit owner & due date
    const detailView = render(<CallDetailScreen callId={createdCallId} />);
    await screen.findByRole('heading', { name: 'Deccan Industrial Synthetic' });
    await user.type(screen.getByLabelText(/task title \(required\)/i), 'Dispatch Q1 quote PDF');
    await user.selectOptions(screen.getByLabelText(/owner \(required\)/i), 'usr_alpha_owner_01');
    await user.click(screen.getByRole('button', { name: /add follow-up task/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Dispatch Q1 quote PDF' })).toBeTruthy();
    });
    detailView.unmount();

    // 4. Open BoardScreen -> move new task Open -> In Progress -> Approve / Done
    const boardView = render(<BoardScreen />);
    const openCardHeading = await screen.findByRole('heading', { name: 'Dispatch Q1 quote PDF' });
    const openCard = openCardHeading.closest('article')!;
    await user.click(within(openCard).getByRole('button', { name: /move to in progress/i }));

    await waitFor(async () => {
      const movedHeading = await screen.findByRole('heading', { name: 'Dispatch Q1 quote PDF' });
      const movedCard = movedHeading.closest('article')!;
      expect(within(movedCard).getByText('Status: In Progress')).toBeTruthy();
    });

    const inProgressHeading = await screen.findByRole('heading', { name: 'Dispatch Q1 quote PDF' });
    const inProgressCard = inProgressHeading.closest('article')!;
    await user.click(within(inProgressCard).getByRole('button', { name: /approve \/ done/i }));

    await waitFor(async () => {
      const approvedHeading = await screen.findByRole('heading', { name: 'Dispatch Q1 quote PDF' });
      const approvedCard = approvedHeading.closest('article')!;
      expect(within(approvedCard).getByText('Status: Approved / Done')).toBeTruthy();
    });
    boardView.unmount();

    // 5. Open ExportsScreen -> Generate approved CSV -> Download & verify CSV content and formula escaping
    const exportsView = render(<ExportsScreen />);
    await screen.findByRole('heading', { name: /approved-task csv export/i });
    await user.click(screen.getByRole('button', { name: /generate approved csv/i }));

    const downloadLink = await screen.findByRole('link', { name: /download csv/i });
    const downloadHref = downloadLink.getAttribute('href')!;
    expect(downloadHref).toMatch(/^\/api\/exports\/exp_[^/]+\/download$/);

    const csvResponse = await fetch(downloadHref);
    expect(csvResponse.status).toBe(200);
    const csvText = await csvResponse.text();

    // Header + newly approved task + seeded `=SUM(10,20)...` task escaped with leading single quote
    expect(csvText).toContain(
      'taskId,callId,contactLabel,taskTitle,taskNotes,ownerName,ownerEmail,dueAt,timeZone,status,approvedAt',
    );
    expect(csvText).toContain('Dispatch Q1 quote PDF');
    expect(csvText).toContain('Deccan Industrial Synthetic');
    expect(csvText).toContain("'=SUM(10,20) Approved pricing sheet review");
    // Unapproved tasks and other team's tasks are absent
    expect(csvText).not.toContain('tsk_alpha_01');
    expect(csvText).not.toContain('tsk_alpha_02');
    expect(csvText).not.toContain('tsk_beta_01');
    exportsView.unmount();
  });

  it('J2 (ML-F1-F..ML-F4-F, ML-X-02): task owner sees only assigned tasks, cannot open unrelated calls, has no export action, and cannot reassign', async () => {
    const user = userEvent.setup({ document: e2eDomWindow.document as unknown as Document });

    // 1. Sign in as task_owner (owner1) via LoginForm UI -> redirects to /board
    const loginView = render(<LoginForm showSyntheticDemoAccounts={false} />);
    await user.type(screen.getByLabelText(/team email/i), 'owner1.alpha@example.test');
    await user.type(screen.getByLabelText(/password/i), SYNTHETIC_SEED_PASSWORD);
    await user.click(screen.getByRole('button', { name: /sign in/i }));
    await waitFor(() => {
      expect(navigatedPaths).toContain('/board');
    });
    loginView.unmount();

    // 2. BoardScreen shows only owner1's assigned tasks; nav has no Calls or CSV Export links; no Approve button
    const boardView = render(<BoardScreen />);
    await screen.findByRole('heading', { name: /team follow-up board/i });
    await waitFor(() => {
      expect(screen.queryByText(/loading board columns/i)).toBeNull();
    });

    // Assigned tasks visible, owner2's unassigned task (tsk_alpha_03) and beta team task absent
    expect(screen.getByText(/send synthetic pilot scope summary/i)).toBeTruthy();
    expect(screen.getByText(/prepare january pilot checklist/i)).toBeTruthy();
    expect(screen.queryByText(/approved pricing sheet review/i)).toBeNull();
    expect(screen.queryByRole('link', { name: /csv export/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /^calls$/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /approve \/ done/i })).toBeNull();
    boardView.unmount();

    // 3. Direct URL to unrelated call (call_alpha_03, no task owned by owner1) renders Permission denied
    const unrelatedCallView = render(<CallDetailScreen callId="call_alpha_03" />);
    await screen.findByRole('region', { name: /permission denied/i });
    unrelatedCallView.unmount();

    // 4. Direct URL to linked call (call_alpha_01) is read-only with no Add Task or Edit/Reassign controls
    const linkedCallView = render(<CallDetailScreen callId="call_alpha_01" />);
    await screen.findByRole('heading', { name: 'Acme Logistics Synthetic' });
    expect(screen.queryByRole('button', { name: /add follow-up task/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /edit \/ reassign task/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /save call changes/i })).toBeNull();
    linkedCallView.unmount();

    // 5. Direct navigation to ExportsScreen renders Permission denied
    const exportsView = render(<ExportsScreen />);
    await screen.findByRole('region', { name: /permission denied/i });
    exportsView.unmount();
  });
});
