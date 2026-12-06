'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import type { HistorySummaryResponse } from '@/domain/history/types';
import { AppShell } from './AppShell';
import { LiveRegion } from './LiveRegion';
import {
  EmptyState,
  ErrorState,
  formatTaskStatusLabel,
  LoadingState,
  PermissionDeniedState,
} from './StateViews';
import { useSession } from './useSession';

export function HistoryScreen() {
  const session = useSession();
  const [summary, setSummary] = useState<HistorySummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [error, setError] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const refreshHistory = useCallback(() => {
    setLoading(true);
    setDenied(false);
    setError('');
    setReloadKey((k) => k + 1);
  }, []);

  useEffect(() => {
    if (session.loading || !session.user) {
      return;
    }
    let cancelled = false;
    fetch('/api/history')
      .then(async (res) => {
        if (cancelled) return;
        if (res.status === 403) {
          setDenied(true);
          return;
        }
        if (!res.ok) {
          const body = (await res.json()) as { error?: { message: string } };
          setError(body.error?.message ?? 'Unable to load history.');
          return;
        }
        const body = (await res.json()) as HistorySummaryResponse;
        setSummary(body);
      })
      .catch(() => {
        if (!cancelled) {
          setError('Network error loading history.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [session.loading, session.user, reloadKey]);

  if (session.loading) {
    return (
      <AppShell user={null} csrfToken={null}>
        <LoadingState label="Checking session..." />
      </AppShell>
    );
  }

  if (session.unauthenticated || !session.user) {
    return (
      <AppShell user={null} csrfToken={null}>
        <PermissionDeniedState message="Please sign in to inspect activity history." />
        <Link href="/login" className="btn btn-primary">
          Go to sign in
        </Link>
      </AppShell>
    );
  }

  async function handleRestoreCall(callId: string, version: number) {
    if (!session.csrfToken) return;
    setError('');
    const res = await fetch(`/api/calls/${encodeURIComponent(callId)}/restore`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-csrf-token': session.csrfToken,
      },
      body: JSON.stringify({ version }),
    });
    const body = (await res.json()) as { error?: { message: string } };
    if (!res.ok) {
      setError(body.error?.message ?? 'Could not restore call record.');
      setAnnouncement(body.error?.message ?? 'Call restore failed.');
      return;
    }
    setAnnouncement('Restored soft-deleted call record.');
    refreshHistory();
  }

  async function handleRestoreTask(taskId: string, version: number) {
    if (!session.csrfToken) return;
    setError('');
    const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}/restore`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-csrf-token': session.csrfToken,
      },
      body: JSON.stringify({ version }),
    });
    const body = (await res.json()) as { error?: { message: string } };
    if (!res.ok) {
      setError(body.error?.message ?? 'Could not restore task.');
      setAnnouncement(body.error?.message ?? 'Task restore failed.');
      return;
    }
    setAnnouncement('Restored soft-deleted task.');
    refreshHistory();
  }

  return (
    <AppShell user={session.user} csrfToken={session.csrfToken}>
      <LiveRegion message={announcement} />
      <h1 style={{ marginTop: 0 }}>History, Soft-Deleted Items & Audit Trail</h1>
      <p style={{ color: 'var(--muted)', fontSize: '0.875rem' }}>
        Soft delete hides records from the active board and CSV exports while preserving append-only
        history. Soft delete does not permanently erase personal data.
      </p>

      {denied ? (
        <PermissionDeniedState message="Your role does not have permission to view history." />
      ) : error ? (
        <ErrorState message={error} onRetry={refreshHistory} />
      ) : loading || !summary ? (
        <LoadingState label="Loading scoped history..." />
      ) : (
        <div>
          {session.user.role !== 'task_owner' ? (
            <section className="card" aria-labelledby="deleted-items-heading">
              <h2 id="deleted-items-heading" style={{ marginTop: 0, fontSize: '1.125rem' }}>
                Soft-deleted calls & tasks
              </h2>

              {summary.deletedCalls.length === 0 && summary.deletedTasks.length === 0 ? (
                <EmptyState
                  title="No soft-deleted records"
                  description="No soft-deleted calls or tasks in your permitted scope."
                />
              ) : (
                <div>
                  {summary.deletedCalls.map((c) => (
                    <div
                      key={c.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '0.5rem',
                        padding: '0.5rem 0',
                        borderBottom: '1px solid var(--border-light)',
                      }}
                    >
                      <div>
                        <strong>Call:</strong> {c.contactLabel} (v{c.version}, deleted {c.deletedAt}
                        )
                      </div>
                      <button type="button" onClick={() => void handleRestoreCall(c.id, c.version)}>
                        Restore call
                      </button>
                    </div>
                  ))}

                  {summary.deletedTasks.map((t) => (
                    <div
                      key={t.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '0.5rem',
                        padding: '0.5rem 0',
                        borderBottom: '1px solid var(--border-light)',
                      }}
                    >
                      <div>
                        <strong>Task:</strong> {t.title} · Call: {t.contactLabel} (v{t.version},
                        deleted {t.deletedAt})
                      </div>
                      <button type="button" onClick={() => void handleRestoreTask(t.id, t.version)}>
                        Restore task
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ) : null}

          <section className="card" aria-labelledby="task-events-heading">
            <h2 id="task-events-heading" style={{ marginTop: 0, fontSize: '1.125rem' }}>
              Task lifecycle events
            </h2>
            {summary.taskEvents.length === 0 ? (
              <EmptyState
                title="No task events yet"
                description="Task transitions, edits, deletes, and restores within your scope appear here."
              />
            ) : (
              <ul style={{ margin: 0, paddingLeft: '1.25rem' }}>
                {summary.taskEvents.map((ev) => (
                  <li key={ev.id} style={{ marginBottom: '0.375rem' }}>
                    <strong>{ev.action}</strong> on <code>{ev.taskId}</code> (
                    {ev.fromState ? `${formatTaskStatusLabel(ev.fromState)} → ` : ''}
                    {formatTaskStatusLabel(ev.toState)}) by {ev.actorName} at {ev.createdAt}
                    {ev.reason ? ` — Reason: "${ev.reason}"` : ''}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card" aria-labelledby="audit-trail-heading">
            <h2 id="audit-trail-heading" style={{ marginTop: 0, fontSize: '1.125rem' }}>
              Content-free security & action audit log
            </h2>
            {summary.auditEntries.length === 0 ? (
              <EmptyState
                title="No audit entries yet"
                description="Security and domain audit entries within your scope appear here."
              />
            ) : (
              <ul style={{ margin: 0, paddingLeft: '1.25rem', fontSize: '0.875rem' }}>
                {summary.auditEntries.map((a) => (
                  <li key={a.id} style={{ marginBottom: '0.25rem' }}>
                    <code>{a.timestamp}</code> · <strong>{a.action}</strong> · resource{' '}
                    <code>{a.resource}</code> · actor <code>{a.actor}</code> · outcome{' '}
                    <span className="badge">Outcome: {a.outcome}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </AppShell>
  );
}
