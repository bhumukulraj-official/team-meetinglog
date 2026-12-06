'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React from 'react';

export interface SessionUser {
  id: string;
  businessId: string;
  email: string;
  displayName: string;
  role: 'team_lead' | 'rep' | 'task_owner' | 'worker';
}

interface AppShellProps {
  user: SessionUser | null;
  csrfToken: string | null;
  onSignedOut?: () => void;
  grievanceContact?: string;
  children: React.ReactNode;
}

export function AppShell({
  user,
  csrfToken,
  onSignedOut,
  grievanceContact,
  children,
}: AppShellProps) {
  const router = useRouter();

  async function handleLogout() {
    if (csrfToken) {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'x-csrf-token': csrfToken },
      });
    }
    if (onSignedOut) {
      onSignedOut();
    } else {
      router.push('/login');
      router.refresh();
    }
  }

  return (
    <div>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <header className="app-header">
        <div className="app-header-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <strong style={{ fontSize: '1.125rem' }}>MeetingLog</strong>
            {user ? (
              <span className="badge">
                {user.displayName} · Role: {user.role}
              </span>
            ) : null}
          </div>

          {user ? (
            <nav className="app-nav" aria-label="Primary navigation">
              {user.role !== 'task_owner' ? (
                <Link href="/calls" className="btn">
                  Calls
                </Link>
              ) : null}
              <Link href="/board" className="btn">
                Board
              </Link>
              {user.role === 'rep' || user.role === 'team_lead' ? (
                <Link href="/exports" className="btn">
                  CSV Export
                </Link>
              ) : null}
              <Link href="/history" className="btn">
                History
              </Link>
              <button type="button" onClick={handleLogout}>
                Sign out
              </button>
            </nav>
          ) : null}
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="app-main">
        {children}
      </main>

      {grievanceContact ? (
        <footer
          style={{
            maxWidth: '72rem',
            margin: '0 auto',
            padding: '1rem',
            borderTop: '1px solid var(--border-light)',
            fontSize: '0.875rem',
            color: 'var(--muted)',
          }}
        >
          Privacy & grievance contact: {grievanceContact}
        </footer>
      ) : null}
    </div>
  );
}
