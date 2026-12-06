'use client';

import { useRouter } from 'next/navigation';
import React, { useState } from 'react';
import { LiveRegion } from './LiveRegion';

interface LoginFormProps {
  onSuccess?: (role: string) => void;
  showSyntheticDemoAccounts?: boolean;
}

const DEMO_ACCOUNTS = [
  { label: 'Rep (Rohan)', email: 'rep1.alpha@example.test', role: 'rep' },
  { label: 'Team Lead (Asha)', email: 'lead.alpha@example.test', role: 'team_lead' },
  { label: 'Task Owner (Kiran)', email: 'owner1.alpha@example.test', role: 'task_owner' },
];

export function LoginForm({ onSuccess, showSyntheticDemoAccounts = true }: LoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as {
        user?: { role: string };
        error?: { message: string };
      };
      if (!res.ok || !data.user) {
        const msg = data.error?.message ?? 'Sign-in failed; verify your email and password.';
        setError(msg);
        setAnnouncement(msg);
        return;
      }
      setAnnouncement('Signed in. Redirecting to workspace.');
      if (onSuccess) {
        onSuccess(data.user.role);
      } else {
        router.push(data.user.role === 'task_owner' ? '/board' : '/calls');
        router.refresh();
      }
    } catch {
      const msg = 'Network error while signing in; retry.';
      setError(msg);
      setAnnouncement(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ maxWidth: '30rem', margin: '1rem auto' }}>
      <LiveRegion message={announcement} />
      <section className="card" aria-labelledby="login-heading">
        <h1 id="login-heading" style={{ marginTop: 0 }}>
          Sign in to MeetingLog
        </h1>
        <p style={{ color: 'var(--muted)' }}>
          Internal typed call records, follow-up tasks, board, and approved CSV export.
        </p>

        {error ? (
          <div id="login-error-banner" className="alert-error" role="alert">
            {error}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} noValidate>
          <div className="field">
            <label htmlFor="login-email">Team email</label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={Boolean(error) || undefined}
              aria-describedby={error ? 'login-error-banner' : undefined}
            />
          </div>

          <div className="field">
            <label htmlFor="login-password">Password</label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={Boolean(error) || undefined}
              aria-describedby={error ? 'login-error-banner' : undefined}
            />
          </div>

          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
      </section>

      {showSyntheticDemoAccounts ? (
        <section className="card" aria-labelledby="demo-accounts-heading">
          <h2 id="demo-accounts-heading" style={{ marginTop: 0, fontSize: '1rem' }}>
            Synthetic Pilot Preview Accounts
          </h2>
          <p style={{ fontSize: '0.875rem', color: 'var(--muted)', marginTop: 0 }}>
            Select a synthetic role below to prefill credentials (`SyntheticPilotPassword!2026`).
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => {
                  setEmail(acc.email);
                  setPassword('SyntheticPilotPassword!2026');
                }}
              >
                Use {acc.label}
              </button>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
