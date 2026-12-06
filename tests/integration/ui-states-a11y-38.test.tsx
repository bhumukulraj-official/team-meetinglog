// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BoardScreen } from '@/components/BoardScreen';
import { CallDetailScreen } from '@/components/CallDetailScreen';
import { CallsScreen } from '@/components/CallsScreen';
import { ExportsScreen } from '@/components/ExportsScreen';
import { HistoryScreen } from '@/components/HistoryScreen';
import { LoginForm } from '@/components/LoginForm';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

const REP_SESSION = {
  user: {
    id: 'usr_alpha_rep_01',
    businessId: 'biz_alpha',
    email: 'rep1.alpha@example.test',
    displayName: 'Rohan Synthetic',
    role: 'rep',
  },
  csrfToken: 'csrf_test_token',
};

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('Stage 38: UI states (loading, empty, error, permission-denied), live region, and keyboard controls', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders skip-to-main-content link, loading, empty, error, and 403 permission-denied states across BoardScreen and HistoryScreen', async () => {
    // 1. BoardScreen 403 permission-denied state + skip link
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/auth/session') return jsonRes(REP_SESSION);
      if (url.startsWith('/api/board')) return jsonRes({ error: { message: 'Forbidden' } }, 403);
      if (url === '/api/team/members') return jsonRes({ members: [] });
      return jsonRes({}, 404);
    });

    const { unmount: unmountBoard } = render(<BoardScreen />);
    expect(screen.getByRole('status')).toHaveTextContent(/checking session/i);

    await waitFor(() => {
      expect(screen.getByRole('region', { name: /permission denied/i })).toBeTruthy();
    });
    expect(screen.getByRole('link', { name: /skip to main content/i })).toHaveAttribute(
      'href',
      '#main-content',
    );
    unmountBoard();

    // 2. HistoryScreen 403 permission-denied state
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/auth/session') return jsonRes(REP_SESSION);
      if (url === '/api/history') return jsonRes({ error: { message: 'Forbidden' } }, 403);
      return jsonRes({}, 404);
    });

    const { unmount: unmountHistory } = render(<HistoryScreen />);
    await waitFor(() => {
      expect(screen.getByRole('region', { name: /permission denied/i })).toBeTruthy();
    });
    unmountHistory();
  });

  it('renders empty and error states on CallsScreen, CallDetailScreen, ExportsScreen, HistoryScreen, and LoginForm', async () => {
    // CallsScreen empty state + save live-region announcement
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/auth/session') return jsonRes(REP_SESSION);
      if (url === '/api/calls' && (!init || !init.method || init.method === 'GET')) {
        return jsonRes({ calls: [] });
      }
      if (url === '/api/calls' && init?.method === 'POST') {
        return jsonRes(
          {
            call: {
              id: 'call_syn_new',
              businessId: 'biz_alpha',
              authorId: 'usr_alpha_rep_01',
              authorName: 'Rohan Synthetic',
              contactLabel: 'Synthetic North Traders',
              participants: null,
              calledAt: '2026-12-06T10:00:00.000Z',
              timeZone: 'Asia/Kolkata',
              notes: 'Typed synthetic call summary',
              outcome: null,
              version: 1,
              deletedAt: null,
              createdAt: '2026-12-06T10:00:00.000Z',
              updatedAt: '2026-12-06T10:00:00.000Z',
            },
          },
          201,
        );
      }
      return jsonRes({}, 404);
    });

    const user = userEvent.setup();
    const { unmount: unmountCalls } = render(<CallsScreen />);

    await waitFor(() => {
      expect(screen.getByRole('region', { name: /no call records yet/i })).toBeTruthy();
    });

    await user.type(screen.getByLabelText(/contact or company label/i), 'Synthetic North Traders');
    await user.type(screen.getByLabelText(/typed call notes/i), 'Typed synthetic call summary');
    await user.click(screen.getByRole('button', { name: /save call record/i }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(
        /saved typed call record for Synthetic North Traders/i,
      );
    });
    expect(fetchSpy).toHaveBeenCalled();
    unmountCalls();

    // CallDetailScreen human ML-02 status labels (not raw snake_case)
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/auth/session') return jsonRes(REP_SESSION);
      if (url === '/api/calls/call_alpha_01') {
        return jsonRes({
          call: {
            id: 'call_alpha_01',
            businessId: 'biz_alpha',
            authorId: 'usr_alpha_rep_01',
            authorName: 'Rohan Synthetic',
            contactLabel: 'Acme Synthetic',
            participants: null,
            calledAt: '2026-12-06T10:00:00.000Z',
            timeZone: 'Asia/Kolkata',
            notes: 'Synthetic notes',
            outcome: null,
            version: 1,
            deletedAt: null,
            createdAt: '2026-12-06T10:00:00.000Z',
            updatedAt: '2026-12-06T10:00:00.000Z',
          },
        });
      }
      if (url === '/api/calls/call_alpha_01/tasks') {
        return jsonRes({
          tasks: [
            {
              id: 'tsk_alpha_01',
              businessId: 'biz_alpha',
              callId: 'call_alpha_01',
              contactLabel: 'Acme Synthetic',
              title: 'Send synthetic quote',
              notes: '',
              ownerId: 'usr_alpha_owner_01',
              ownerName: 'Kiran Synthetic',
              createdById: 'usr_alpha_rep_01',
              dueAt: '2026-12-10T10:00:00.000Z',
              timeZone: 'Asia/Kolkata',
              status: 'task_open',
              isOverdue: false,
              approvedAt: null,
              approvedById: null,
              version: 1,
              deletedAt: null,
              createdAt: '2026-12-06T10:00:00.000Z',
              updatedAt: '2026-12-06T10:00:00.000Z',
            },
          ],
        });
      }
      if (url === '/api/team/members') return jsonRes({ members: [] });
      return jsonRes({}, 404);
    });

    const { unmount: unmountDetail } = render(<CallDetailScreen callId="call_alpha_01" />);
    await waitFor(() => {
      expect(screen.getByText('Status: Open')).toBeTruthy();
    });
    unmountDetail();

    // ExportsScreen error + retry & LoginForm error announcement
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/auth/session') return jsonRes(REP_SESSION);
      if (url === '/api/exports') {
        return jsonRes({ error: { message: 'Storage unavailable; retry.' } }, 500);
      }
      return jsonRes(
        { error: { message: 'Invalid credentials; verify email and password.' } },
        401,
      );
    });

    const { unmount: unmountExports } = render(<ExportsScreen />);
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/storage unavailable/i);
    });
    unmountExports();

    const { unmount: unmountLogin } = render(<LoginForm showSyntheticDemoAccounts={false} />);
    await user.type(screen.getByLabelText(/team email/i), 'rep1.alpha@example.test');
    await user.type(screen.getByLabelText(/password/i), 'wrong');
    await user.click(screen.getByRole('button', { name: /sign in/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/invalid credentials/i);
    });
    unmountLogin();
  });

  it('operates board move control via keyboard, announces move in live region, and shows Refresh board action on 409 stale conflict', async () => {
    let moveAttempt = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/auth/session') return jsonRes(REP_SESSION);
      if (url === '/api/team/members') return jsonRes({ members: [] });
      if (url.startsWith('/api/board')) {
        return jsonRes({
          columns: [
            {
              id: 'col_open',
              name: 'Open',
              position: 1,
              status: 'task_open',
              allowedTransitions: ['in_progress'],
              tasks: [
                {
                  id: 'tsk_kbd_01',
                  businessId: 'biz_alpha',
                  callId: 'call_alpha_01',
                  contactLabel: 'Synthetic Co',
                  title: 'Keyboard follow-up task',
                  notes: '',
                  ownerId: 'usr_alpha_owner_01',
                  ownerName: 'Kiran Synthetic',
                  createdById: 'usr_alpha_rep_01',
                  dueAt: '2026-12-01T10:00:00.000Z',
                  timeZone: 'Asia/Kolkata',
                  status: 'task_open',
                  isOverdue: true,
                  approvedAt: null,
                  approvedById: null,
                  version: 1,
                  deletedAt: null,
                  createdAt: '2026-12-01T09:00:00.000Z',
                  updatedAt: '2026-12-01T09:00:00.000Z',
                },
              ],
            },
            {
              id: 'col_prog',
              name: 'In Progress',
              position: 2,
              status: 'in_progress',
              allowedTransitions: ['approved_or_done'],
              tasks: [],
            },
          ],
        });
      }
      if (url === '/api/tasks/tsk_kbd_01/move' && init?.method === 'POST') {
        moveAttempt += 1;
        if (moveAttempt === 1) {
          return jsonRes(
            {
              task: {
                id: 'tsk_kbd_01',
                title: 'Keyboard follow-up task',
                status: 'in_progress',
                version: 2,
              },
            },
            200,
          );
        }
        return jsonRes({ error: { code: 'STALE_VERSION', message: 'Stale version' } }, 409);
      }
      return jsonRes({}, 404);
    });

    const user = userEvent.setup();
    render(<BoardScreen />);

    const moveButton = await screen.findByRole('button', { name: /move to in progress/i });
    // Overdue has explicit text label, not colour alone
    expect(screen.getByText('Overdue')).toBeTruthy();

    // Focus via keyboard and press Enter
    moveButton.focus();
    expect(document.activeElement).toBe(moveButton);
    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(
        /moved "Keyboard follow-up task" to In Progress/i,
      );
    });

    // Second keyboard activation triggers 409 stale conflict with Refresh board button
    const moveButtonAfterReload = await screen.findByRole('button', {
      name: /move to in progress/i,
    });
    moveButtonAfterReload.focus();
    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/stayed in its prior column/i);
    });
    expect(screen.getAllByRole('button', { name: /refresh board/i }).length).toBeGreaterThanOrEqual(
      2,
    );
  });
});
