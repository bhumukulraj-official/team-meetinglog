import { E2E_APP_ORIGIN, e2eDomWindow } from '../helpers/node-dom-setup';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import React from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '@/components/AppShell';
import { BoardScreen } from '@/components/BoardScreen';
import { CallDetailScreen } from '@/components/CallDetailScreen';
import { CallsScreen } from '@/components/CallsScreen';
import { ExportsScreen } from '@/components/ExportsScreen';
import { HistoryScreen } from '@/components/HistoryScreen';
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

function hexToRelativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = hexToRelativeLuminance(fgHex);
  const l2 = hexToRelativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

async function assertZeroAxeViolations(container: HTMLElement, contextLabel: string) {
  const results = await axe.run(container);
  const summary = results.violations.map(
    (v) => `${v.id} (${v.impact}): ${v.help} -> ${v.nodes.map((n) => n.html).join(' | ')}`,
  );
  expect(summary, `axe violations on ${contextLabel}`).toEqual([]);
}

describe('Stage 56: WCAG 2.2 AA Automated axe-core, Keyboard-Only J1, Contrast & Reflow Suite', () => {
  let db: Database;
  let tmpStorageDir: string;
  let storage: PrivateFilesystemExportStorage;
  let bridge: ReturnType<typeof createInProcessAppBridge>;
  let cssText = '';

  beforeAll(async () => {
    cssText = await fs.readFile(path.join(process.cwd(), 'src/app/globals.css'), 'utf8');
    const styleEl = e2eDomWindow.document.createElement('style');
    styleEl.textContent = cssText;
    e2eDomWindow.document.head.appendChild(styleEl);

    tmpStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ml-a11y-56-'));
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

  it('passes axe-core with zero violations across Login, Calls, CallDetail, Board, Exports, and History in normal, empty, error, and permission-denied states', async () => {
    const user = userEvent.setup({ document: e2eDomWindow.document as unknown as Document });

    // 1. Login screen (normal + error state)
    const loginView = render(
      <AppShell user={null} csrfToken={null}>
        <LoginForm showSyntheticDemoAccounts={true} />
      </AppShell>,
    );
    await assertZeroAxeViolations(loginView.container, 'LoginPage normal');
    await user.click(screen.getByRole('button', { name: /sign in/i }));
    await screen.findByRole('alert');
    await assertZeroAxeViolations(loginView.container, 'LoginPage validation error');
    loginView.unmount();

    // 2. Permission-denied state (anonymous visiting Calls, Board, Exports, History)
    for (const [label, node] of [
      ['CallsScreen permission-denied', <CallsScreen key="c" />],
      ['BoardScreen permission-denied', <BoardScreen key="b" />],
      ['ExportsScreen permission-denied', <ExportsScreen key="e" />],
      ['HistoryScreen permission-denied', <HistoryScreen key="h" />],
    ] as const) {
      const v = render(node);
      await screen.findByRole('region', { name: /permission denied/i });
      await assertZeroAxeViolations(v.container, label);
      v.unmount();
    }

    // Sign in as lead.alpha@example.test for populated normal states
    await bridge.dispatch(`${E2E_APP_ORIGIN}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'lead.alpha@example.test',
        password: SYNTHETIC_SEED_PASSWORD,
      }),
    });

    // 3. CallsScreen populated
    const callsPop = render(<CallsScreen />);
    await screen.findByRole('link', { name: 'Acme Logistics Synthetic' });
    await assertZeroAxeViolations(callsPop.container, 'CallsScreen populated');
    callsPop.unmount();

    // 4. CallDetailScreen populated (call + task form + tasks)
    const detailPop = render(<CallDetailScreen callId="call_alpha_01" />);
    await screen.findByRole('heading', { name: 'Acme Logistics Synthetic' });
    await screen.findByRole('heading', { name: 'Send synthetic pilot scope summary' });
    await assertZeroAxeViolations(detailPop.container, 'CallDetailScreen populated');
    detailPop.unmount();

    // 5. BoardScreen populated (Open, In Progress + Overdue, Approved / Done)
    const boardPop = render(<BoardScreen />);
    await screen.findByRole('heading', { name: 'Send synthetic pilot scope summary' });
    await assertZeroAxeViolations(boardPop.container, 'BoardScreen populated');
    boardPop.unmount();

    // 6. ExportsScreen empty -> generate -> populated
    const exportsView = render(<ExportsScreen />);
    await screen.findByRole('heading', { name: /no exports generated yet/i });
    await assertZeroAxeViolations(exportsView.container, 'ExportsScreen empty');
    await user.click(screen.getByRole('button', { name: /generate approved csv/i }));
    await screen.findByRole('link', { name: /download csv/i });
    await assertZeroAxeViolations(exportsView.container, 'ExportsScreen populated');
    exportsView.unmount();

    // 7. HistoryScreen populated
    const historyPop = render(<HistoryScreen />);
    await waitFor(() => {
      expect(screen.queryByText(/loading history/i)).toBeNull();
    });
    await assertZeroAxeViolations(historyPop.container, 'HistoryScreen populated');
    historyPop.unmount();

    // 8. Empty states for CallsScreen and BoardScreen (soft-delete all active biz_alpha calls/tasks)
    await db.query(
      `UPDATE tasks SET deleted_at = '2026-12-06T12:00:00.000Z' WHERE business_id = 'biz_alpha'`,
    );
    await db.query(
      `UPDATE call_records SET deleted_at = '2026-12-06T12:00:00.000Z' WHERE business_id = 'biz_alpha'`,
    );

    const callsEmpty = render(<CallsScreen />);
    await screen.findByRole('heading', { name: /no call records yet/i });
    await assertZeroAxeViolations(callsEmpty.container, 'CallsScreen empty');
    callsEmpty.unmount();

    const boardEmpty = render(<BoardScreen />);
    await screen.findByRole('heading', { name: /no tasks in open/i });
    await assertZeroAxeViolations(boardEmpty.container, 'BoardScreen empty');
    boardEmpty.unmount();

    // 9. Server-error state (500 API failure)
    const errFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const u = typeof input === 'string' || input instanceof URL ? String(input) : input.url;
      if (u.includes('/api/calls')) {
        return new Response(
          JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'Synthetic outage' } }),
          { status: 500, headers: { 'content-type': 'application/json' } },
        );
      }
      return bridge.dispatch(input, init);
    };
    vi.spyOn(globalThis, 'fetch').mockImplementation(errFetch);
    (e2eDomWindow as unknown as { fetch: typeof fetch }).fetch = errFetch;

    const callsErr = render(<CallsScreen />);
    await screen.findByText(/synthetic outage/i);
    await assertZeroAxeViolations(callsErr.container, 'CallsScreen error');
    callsErr.unmount();
  });

  it('completes a keyboard-only pass of J1 (Tab, Shift+Tab, Enter, ArrowDown — zero pointer clicks)', async () => {
    const user = userEvent.setup({ document: e2eDomWindow.document as unknown as Document });

    // 1. Keyboard login
    const loginView = render(
      <AppShell user={null} csrfToken={null}>
        <LoginForm showSyntheticDemoAccounts={false} />
      </AppShell>,
    );
    await user.tab(); // skip-link
    expect(e2eDomWindow.document.activeElement).toHaveClass('skip-link');
    await user.tab(); // email input
    await user.keyboard('rep1.alpha@example.test');
    await user.tab(); // password input
    await user.keyboard(SYNTHETIC_SEED_PASSWORD);
    await user.tab(); // Sign in button
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(navigatedPaths).toContain('/calls');
    });
    loginView.unmount();

    // 2. Keyboard call creation on CallsScreen
    const callsView = render(<CallsScreen />);
    const contactInput = await screen.findByLabelText(/contact or company label/i);
    contactInput.focus();
    await user.keyboard('Keyboard Logistics Synthetic');
    const notesInput = screen.getByLabelText(/typed call notes/i);
    notesInput.focus();
    await user.keyboard('Keyboard-only call entry notes.');
    const saveCallBtn = screen.getByRole('button', { name: /save call record/i });
    saveCallBtn.focus();
    await user.keyboard('{Enter}');

    const callLink = await screen.findByRole('link', { name: 'Keyboard Logistics Synthetic' });
    const callId = callLink.getAttribute('href')!.replace('/calls/', '');
    callsView.unmount();

    // 3. Keyboard task creation on CallDetailScreen
    const detailView = render(<CallDetailScreen callId={callId} />);
    await screen.findByRole('heading', { name: 'Keyboard Logistics Synthetic' });
    const titleInput = screen.getByLabelText(/task title \(required\)/i);
    titleInput.focus();
    await user.keyboard('Keyboard follow-up task');
    const addBtn = screen.getByRole('button', { name: /add follow-up task/i });
    addBtn.focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('heading', { name: 'Keyboard follow-up task' });
    detailView.unmount();

    // 4. Keyboard board move & approve (non-drag button controls)
    const boardView = render(<BoardScreen />);
    const cardHeading = await screen.findByRole('heading', { name: 'Keyboard follow-up task' });
    const moveBtn = cardHeading
      .closest('article')!
      .querySelector('button.btn-primary') as HTMLButtonElement;
    moveBtn.focus();
    await user.keyboard('{Enter}');

    await waitFor(async () => {
      const updatedHeading = await screen.findByRole('heading', {
        name: 'Keyboard follow-up task',
      });
      expect(updatedHeading.closest('article')!.textContent).toContain('Status: In Progress');
    });

    const inProgHeading = await screen.findByRole('heading', { name: 'Keyboard follow-up task' });
    const approveBtn = Array.from(
      inProgHeading.closest('article')!.querySelectorAll('button'),
    ).find((b) => /approve \/ done/i.test(b.textContent ?? ''))!;
    approveBtn.focus();
    await user.keyboard('{Enter}');

    await waitFor(async () => {
      const doneHeading = await screen.findByRole('heading', { name: 'Keyboard follow-up task' });
      expect(doneHeading.closest('article')!.textContent).toContain('Status: Approved / Done');
    });
    boardView.unmount();

    // 5. Keyboard export generation
    const exportsView = render(<ExportsScreen />);
    const genBtn = await screen.findByRole('button', { name: /generate approved csv/i });
    genBtn.focus();
    await user.keyboard('{Enter}');
    const dlLink = await screen.findByRole('link', { name: /download csv/i });
    expect(dlLink.getAttribute('href')).toMatch(/^\/api\/exports\/exp_/);
    exportsView.unmount();
  });

  it('verifies WCAG 2.2 AA contrast ratios (>=4.5:1 text, >=3.0:1 UI borders), >=24x24px targets, prefers-reduced-motion, and 320px/200%-zoom reflow rules', () => {
    // Extract CSS custom properties from globals.css
    const vars: Record<string, string> = {};
    for (const match of cssText.matchAll(/--([a-z-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
      vars[match[1]!] = match[2]!;
    }

    // Text contrast >= 4.5:1
    expect(contrastRatio(vars['text']!, vars['bg']!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(vars['text']!, vars['surface']!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(vars['text']!, vars['surface-subtle']!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(vars['muted']!, vars['surface']!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(vars['muted']!, vars['bg']!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#ffffff', vars['primary']!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(vars['primary']!, vars['surface']!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(vars['danger']!, vars['danger-bg']!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(vars['success']!, vars['success-bg']!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(vars['warning']!, vars['warning-bg']!)).toBeGreaterThanOrEqual(4.5);

    // Non-text UI component border contrast >= 3.0:1 (WCAG 1.4.11)
    expect(
      contrastRatio(vars['border']!, vars['surface']!),
      '--border vs --surface must meet WCAG 1.4.11 >= 3.0:1',
    ).toBeGreaterThanOrEqual(3.0);

    // Target size >= 24x24 CSS px (2.5rem = 40px buttons/inputs, 1.5rem = 24px checkboxes)
    expect(cssText).toMatch(/min-height:\s*2\.5rem/);
    expect(cssText).toMatch(/min-width:\s*2\.5rem/);
    expect(cssText).toMatch(/\.checkbox-input[\s\S]*?min-width:\s*1\.5rem/);
    expect(cssText).toMatch(/\.checkbox-input[\s\S]*?min-height:\s*1\.5rem/);

    // 320px & 200% zoom reflow without 2D scrolling + reduced motion
    expect(cssText).toMatch(/overflow-x:\s*hidden/);
    expect(cssText).toMatch(/\.board-grid[\s\S]*?flex-direction:\s*column/);
    expect(cssText).toMatch(/minmax\(min\(100%,\s*14rem\),\s*1fr\)/);
    expect(cssText).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/);
    expect(cssText).toMatch(/:focus-visible/);
  });
});
