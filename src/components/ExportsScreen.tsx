'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ALLOWED_EXPORT_COLUMNS,
  type ExportBatchRecord,
  type ExportColumn,
} from '@/domain/exports/types';
import { AppShell } from './AppShell';
import { LiveRegion } from './LiveRegion';
import { EmptyState, ErrorState, LoadingState, PermissionDeniedState } from './StateViews';
import { useSession } from './useSession';

function makeClientIdempotencyKey(): string {
  return `exp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function ExportsScreen() {
  const session = useSession();
  const [batches, setBatches] = useState<ExportBatchRecord[]>([]);
  const [selectedColumns, setSelectedColumns] = useState<ExportColumn[]>([
    ...ALLOWED_EXPORT_COLUMNS,
  ]);
  const [dueFrom, setDueFrom] = useState('');
  const [dueTo, setDueTo] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(makeClientIdempotencyKey);

  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [lastEmptyNotice, setLastEmptyNotice] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const refreshBatches = useCallback(() => {
    setLoading(true);
    setError('');
    setDenied(false);
    setReloadKey((k) => k + 1);
  }, []);

  useEffect(() => {
    if (session.loading || !session.user) {
      return;
    }
    let cancelled = false;
    fetch('/api/exports')
      .then(async (res) => {
        if (cancelled) return;
        if (res.status === 403) {
          setDenied(true);
          return;
        }
        if (!res.ok) {
          const body = (await res.json()) as { error?: { message: string } };
          setError(body.error?.message ?? 'Unable to load export batches.');
          return;
        }
        const body = (await res.json()) as { batches: ExportBatchRecord[] };
        setBatches(body.batches);
      })
      .catch(() => {
        if (!cancelled) {
          setError('Network error loading export batches.');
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
        <PermissionDeniedState message="Please sign in to export approved tasks." />
        <Link href="/login" className="btn btn-primary">
          Go to sign in
        </Link>
      </AppShell>
    );
  }

  function toggleColumn(col: ExportColumn) {
    setSelectedColumns((prev) =>
      prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col],
    );
    setIdempotencyKey(makeClientIdempotencyKey());
  }

  async function runExport(keyToUse: string) {
    if (!session.csrfToken) return;
    setSubmitting(true);
    setError('');
    setLastEmptyNotice(false);
    try {
      const res = await fetch('/api/exports', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': session.csrfToken,
        },
        body: JSON.stringify({
          idempotencyKey: keyToUse,
          selectedColumns,
          dueFrom: dueFrom ? new Date(dueFrom).toISOString() : null,
          dueTo: dueTo ? new Date(dueTo).toISOString() : null,
        }),
      });
      const body = (await res.json()) as {
        batch?: ExportBatchRecord;
        replayed?: boolean;
        error?: { message: string };
      };
      if (!res.ok || !body.batch) {
        const msg = body.error?.message ?? 'Export failed; tasks were not modified.';
        setError(msg);
        setAnnouncement(msg);
        refreshBatches();
        return;
      }

      // Advance idempotency key for future distinct exports once batch completes/empties
      setIdempotencyKey(makeClientIdempotencyKey());
      if (body.batch.status === 'empty') {
        setLastEmptyNotice(true);
        setAnnouncement('No approved tasks matched your filter; recorded empty export batch.');
      } else {
        setAnnouncement(
          `Generated approved CSV export #${body.batch.exportNumber} (${body.batch.rowCount} rows).`,
        );
      }
      refreshBatches();
    } catch {
      const msg = 'Network error while generating CSV export; retry.';
      setError(msg);
      setAnnouncement(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell user={session.user} csrfToken={session.csrfToken}>
      <LiveRegion message={announcement} />
      <h1 style={{ marginTop: 0 }}>Approved-Task CSV Export</h1>

      {denied || session.user.role === 'task_owner' ? (
        <PermissionDeniedState message="Only reps and team leads are permitted to export approved tasks." />
      ) : (
        <>
          <section className="card" aria-labelledby="export-form-heading">
            <h2 id="export-form-heading" style={{ marginTop: 0, fontSize: '1.125rem' }}>
              Generate formula-safe CSV export
            </h2>
            <p style={{ marginTop: 0, fontSize: '0.875rem', color: 'var(--muted)' }}>
              Exports only non-deleted tasks in <strong>Approved / Done</strong> status for your
              team, with spreadsheet formula triggers automatically neutralised.
            </p>

            {error ? (
              <ErrorState
                message={error}
                onRetry={() => void runExport(idempotencyKey)}
                retryLabel="Retry export"
              />
            ) : null}

            {lastEmptyNotice ? (
              <EmptyState
                title="No approved tasks matched this filter"
                description="Approve tasks on the Board or widen your due-date range before exporting again."
              />
            ) : null}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runExport(idempotencyKey);
              }}
              noValidate
            >
              <div className="field-grid">
                <div className="field">
                  <label htmlFor="export-due-from">Due date from (optional)</label>
                  <input
                    id="export-due-from"
                    type="datetime-local"
                    value={dueFrom}
                    onChange={(e) => {
                      setDueFrom(e.target.value);
                      setIdempotencyKey(makeClientIdempotencyKey());
                    }}
                  />
                </div>
                <div className="field">
                  <label htmlFor="export-due-to">Due date to (optional)</label>
                  <input
                    id="export-due-to"
                    type="datetime-local"
                    value={dueTo}
                    onChange={(e) => {
                      setDueTo(e.target.value);
                      setIdempotencyKey(makeClientIdempotencyKey());
                    }}
                  />
                </div>
              </div>

              <fieldset
                style={{
                  border: '1px solid var(--border-light)',
                  borderRadius: '0.375rem',
                  padding: '0.75rem',
                  marginBottom: '1rem',
                }}
              >
                <legend style={{ fontWeight: 600, padding: '0 0.25rem' }}>
                  Included CSV columns
                </legend>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 11rem), 1fr))',
                    gap: '0.5rem',
                  }}
                >
                  {ALLOWED_EXPORT_COLUMNS.map((col) => (
                    <label key={col} htmlFor={`col-chk-${col}`} className="checkbox-label">
                      <input
                        id={`col-chk-${col}`}
                        type="checkbox"
                        className="checkbox-input"
                        checked={selectedColumns.includes(col)}
                        onChange={() => toggleColumn(col)}
                      />
                      {col}
                    </label>
                  ))}
                </div>
              </fieldset>

              <button
                type="submit"
                className="btn-primary"
                disabled={submitting || selectedColumns.length === 0}
              >
                {submitting ? 'Generating CSV...' : 'Generate approved CSV'}
              </button>
            </form>
          </section>

          <section aria-labelledby="past-exports-heading">
            <h2 id="past-exports-heading" style={{ fontSize: '1.125rem' }}>
              Past export batches
            </h2>

            {loading ? (
              <LoadingState label="Loading export history..." />
            ) : batches.length === 0 ? (
              <EmptyState
                title="No exports generated yet"
                description="Use the form above to generate an approved-task CSV batch."
              />
            ) : (
              batches.map((b) => (
                <article key={b.id} className="card">
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.5rem',
                    }}
                  >
                    <div>
                      <strong>Export #{b.exportNumber}</strong> ·{' '}
                      <span
                        className={
                          b.status === 'completed'
                            ? 'badge badge-approved'
                            : b.status === 'failed'
                              ? 'badge badge-overdue'
                              : 'badge'
                        }
                      >
                        Status: {b.status}
                      </span>{' '}
                      · <span className="badge">{b.rowCount} rows</span>
                      <p
                        style={{
                          margin: '0.25rem 0 0 0',
                          fontSize: '0.875rem',
                          color: 'var(--muted)',
                        }}
                      >
                        Created: {b.createdAt} · Columns: {b.selectedColumns.join(', ')}
                      </p>
                    </div>

                    {b.downloadUrl ? (
                      <a href={b.downloadUrl} className="btn btn-primary" download>
                        Download CSV
                      </a>
                    ) : null}
                  </div>
                </article>
              ))
            )}
          </section>
        </>
      )}
    </AppShell>
  );
}
