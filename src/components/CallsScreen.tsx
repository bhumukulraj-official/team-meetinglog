'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { CallRecord } from '@/domain/calls/types';
import { AppShell } from './AppShell';
import { LiveRegion } from './LiveRegion';
import { EmptyState, ErrorState, LoadingState, PermissionDeniedState } from './StateViews';
import { useSession } from './useSession';

function defaultLocalDatetimeValue(): string {
  return '2026-12-06T10:00';
}

export function CallsScreen() {
  const session = useSession();
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [denied, setDenied] = useState(false);
  const [announcement, setAnnouncement] = useState('');

  const [contactLabel, setContactLabel] = useState('');
  const [participants, setParticipants] = useState('');
  const [calledAtLocal, setCalledAtLocal] = useState(defaultLocalDatetimeValue);
  const [timeZone, setTimeZone] = useState('Asia/Kolkata');
  const [notes, setNotes] = useState('');
  const [outcome, setOutcome] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const contactInputRef = useRef<HTMLInputElement>(null);

  const [reloadKey, setReloadKey] = useState(0);

  const loadCalls = useCallback(() => {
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
    fetch('/api/calls')
      .then(async (res) => {
        if (cancelled) return;
        if (res.status === 403) {
          setDenied(true);
          return;
        }
        if (!res.ok) {
          const body = (await res.json()) as { error?: { message: string } };
          setError(body.error?.message ?? 'Unable to load call records.');
          return;
        }
        const body = (await res.json()) as { calls: CallRecord[] };
        setCalls(body.calls);
      })
      .catch(() => {
        if (!cancelled) {
          setError('Network error loading call records.');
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
        <PermissionDeniedState message="Please sign in to access team call records." />
        <Link href="/login" className="btn btn-primary">
          Go to sign in
        </Link>
      </AppShell>
    );
  }

  async function handleCreateCall(e: React.FormEvent) {
    e.preventDefault();
    if (!session.csrfToken) return;
    setFormError('');
    setFieldErrors({});
    setSaving(true);
    try {
      const isoCalledAt = calledAtLocal ? new Date(calledAtLocal).toISOString() : '';
      const res = await fetch('/api/calls', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': session.csrfToken,
        },
        body: JSON.stringify({
          contactLabel,
          participants: participants || null,
          calledAt: isoCalledAt,
          timeZone,
          notes,
          outcome: outcome || null,
        }),
      });
      const body = (await res.json()) as {
        call?: CallRecord;
        error?: { message: string; details?: Record<string, string[]> };
      };
      if (!res.ok || !body.call) {
        setFormError(body.error?.message ?? 'Could not save call record.');
        setFieldErrors(body.error?.details ?? {});
        setAnnouncement(body.error?.message ?? 'Call record validation failed.');
        return;
      }
      setContactLabel('');
      setParticipants('');
      setNotes('');
      setOutcome('');
      setAnnouncement(`Saved typed call record for ${body.call.contactLabel}.`);
      loadCalls();
    } catch {
      setFormError('Network error while saving call record; retry.');
      setAnnouncement('Network error while saving call record.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell user={session.user} csrfToken={session.csrfToken}>
      <LiveRegion message={announcement} />
      <h1 style={{ marginTop: 0 }}>Typed Call Records</h1>

      {denied ? (
        <PermissionDeniedState message="Task owners can only open calls linked to tasks assigned to them." />
      ) : (
        <>
          <section className="card" aria-labelledby="create-call-heading">
            <h2 id="create-call-heading" style={{ marginTop: 0, fontSize: '1.125rem' }}>
              Record a typed call
            </h2>
            <p style={{ marginTop: 0, fontSize: '0.875rem', color: 'var(--muted)' }}>
              Enter typed call notes only. Audio uploads and transcripts are not supported.
            </p>

            {formError ? (
              <div className="alert-error" role="alert">
                {formError}
              </div>
            ) : null}

            <form onSubmit={handleCreateCall} noValidate>
              <div className="field">
                <label htmlFor="call-contact-label">Contact or company label (required)</label>
                <input
                  ref={contactInputRef}
                  id="call-contact-label"
                  name="contactLabel"
                  type="text"
                  required
                  maxLength={200}
                  value={contactLabel}
                  onChange={(e) => setContactLabel(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.contactLabel) || undefined}
                  aria-describedby={fieldErrors.contactLabel ? 'err-contact-label' : undefined}
                />
                {fieldErrors.contactLabel ? (
                  <p id="err-contact-label" className="field-error">
                    {fieldErrors.contactLabel.join(' ')} — Enter a short company or contact name.
                  </p>
                ) : null}
              </div>

              <div className="field">
                <label htmlFor="call-participants">Participants (optional)</label>
                <input
                  id="call-participants"
                  name="participants"
                  type="text"
                  maxLength={500}
                  value={participants}
                  onChange={(e) => setParticipants(e.target.value)}
                />
              </div>

              <div className="field-grid">
                <div className="field">
                  <label htmlFor="call-called-at">Call date and time (required)</label>
                  <input
                    id="call-called-at"
                    name="calledAt"
                    type="datetime-local"
                    required
                    value={calledAtLocal}
                    onChange={(e) => setCalledAtLocal(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label htmlFor="call-timezone">Time zone (IANA)</label>
                  <input
                    id="call-timezone"
                    name="timeZone"
                    type="text"
                    required
                    value={timeZone}
                    onChange={(e) => setTimeZone(e.target.value)}
                    aria-invalid={Boolean(fieldErrors.timeZone) || undefined}
                    aria-describedby={fieldErrors.timeZone ? 'err-timezone' : undefined}
                  />
                  {fieldErrors.timeZone ? (
                    <p id="err-timezone" className="field-error">
                      {fieldErrors.timeZone.join(' ')}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="field">
                <label htmlFor="call-notes">Typed call notes (required)</label>
                <textarea
                  id="call-notes"
                  name="notes"
                  required
                  maxLength={10000}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.notes) || undefined}
                  aria-describedby={fieldErrors.notes ? 'err-notes' : undefined}
                />
                {fieldErrors.notes ? (
                  <p id="err-notes" className="field-error">
                    {fieldErrors.notes.join(' ')} — Provide typed summary text under 10,000
                    characters.
                  </p>
                ) : null}
              </div>

              <div className="field">
                <label htmlFor="call-outcome">Call outcome (optional)</label>
                <input
                  id="call-outcome"
                  name="outcome"
                  type="text"
                  maxLength={500}
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value)}
                />
              </div>

              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? 'Saving call...' : 'Save call record'}
              </button>
            </form>
          </section>

          <section aria-labelledby="call-list-heading">
            <h2 id="call-list-heading" style={{ fontSize: '1.125rem' }}>
              Recorded calls
            </h2>

            {loading ? (
              <LoadingState label="Loading call records..." />
            ) : error ? (
              <ErrorState message={error} onRetry={() => void loadCalls()} />
            ) : calls.length === 0 ? (
              <EmptyState
                title="No call records yet"
                description="Record your first typed customer call to start tracking follow-up tasks."
                action={
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => contactInputRef.current?.focus()}
                  >
                    Create call record
                  </button>
                }
              />
            ) : (
              <div>
                {calls.map((call) => (
                  <article key={call.id} className="card">
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                        marginBottom: '0.5rem',
                      }}
                    >
                      <h3 style={{ margin: 0, fontSize: '1.0625rem' }}>
                        <Link href={`/calls/${call.id}`}>{call.contactLabel}</Link>
                      </h3>
                      <span className="badge">Version v{call.version}</span>
                    </div>
                    <p
                      style={{
                        margin: '0 0 0.5rem 0',
                        fontSize: '0.875rem',
                        color: 'var(--muted)',
                      }}
                    >
                      Author: {call.authorName} · Called: {call.calledAt} ({call.timeZone})
                    </p>
                    {call.participants ? (
                      <p style={{ margin: '0 0 0.5rem 0', fontSize: '0.875rem' }}>
                        <strong>Participants:</strong> {call.participants}
                      </p>
                    ) : null}
                    <p style={{ margin: '0 0 0.5rem 0', whiteSpace: 'pre-wrap' }}>{call.notes}</p>
                    {call.outcome ? (
                      <p style={{ margin: 0, fontSize: '0.875rem' }}>
                        <strong>Outcome:</strong> {call.outcome}
                      </p>
                    ) : null}
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </AppShell>
  );
}
