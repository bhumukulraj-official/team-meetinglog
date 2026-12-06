'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { BoardColumnRecord, TaskEventRecord } from '@/domain/board/types';
import type { TaskRecord } from '@/domain/tasks/types';
import { AppShell } from './AppShell';
import { LiveRegion } from './LiveRegion';
import {
  EmptyState,
  ErrorState,
  formatTaskStatusLabel,
  LoadingState,
  PermissionDeniedState,
  taskStatusBadgeClass,
} from './StateViews';
import { useSession } from './useSession';

interface TeamMemberOption {
  id: string;
  displayName: string;
  role: string;
}

export function BoardScreen() {
  const session = useSession();
  const [columns, setColumns] = useState<BoardColumnRecord[]>([]);
  const [members, setMembers] = useState<TeamMemberOption[]>([]);
  const [ownerFilter, setOwnerFilter] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [error, setError] = useState('');
  const [staleConflict, setStaleConflict] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const refreshBtnRef = useRef<HTMLButtonElement>(null);

  const [reopeningTaskId, setReopeningTaskId] = useState<string | null>(null);
  const [reopenReason, setReopenReason] = useState('');
  const [reopenError, setReopenError] = useState('');
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [eventsByTask, setEventsByTask] = useState<Record<string, TaskEventRecord[]>>({});

  const refreshBoard = useCallback(() => {
    setLoading(true);
    setDenied(false);
    setError('');
    setStaleConflict(false);
    setReloadKey((k) => k + 1);
  }, []);

  useEffect(() => {
    if (session.loading || !session.user) {
      return;
    }
    let cancelled = false;
    const params = new URLSearchParams();
    if (ownerFilter) params.set('ownerId', ownerFilter);
    if (overdueOnly) params.set('overdue', 'true');
    const query = params.toString();

    Promise.all([fetch(`/api/board${query ? `?${query}` : ''}`), fetch('/api/team/members')])
      .then(async ([boardRes, membersRes]) => {
        if (cancelled) return;
        if (boardRes.status === 403) {
          setDenied(true);
          return;
        }
        if (!boardRes.ok) {
          const body = (await boardRes.json()) as { error?: { message: string } };
          setError(body.error?.message ?? 'Unable to load board.');
          return;
        }
        const boardBody = (await boardRes.json()) as { columns: BoardColumnRecord[] };
        setColumns(boardBody.columns);

        if (membersRes.ok) {
          const membersBody = (await membersRes.json()) as { members: TeamMemberOption[] };
          setMembers(membersBody.members);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Network error loading board.');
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
  }, [session.loading, session.user, ownerFilter, overdueOnly, reloadKey]);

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
        <PermissionDeniedState message="Please sign in to access the team task board." />
        <Link href="/login" className="btn btn-primary">
          Go to sign in
        </Link>
      </AppShell>
    );
  }

  const currentUser = session.user;
  const canApproveOrReopen = currentUser.role === 'rep' || currentUser.role === 'team_lead';

  async function handleMoveToInProgress(task: TaskRecord) {
    if (!session.csrfToken) return;
    setBusyTaskId(task.id);
    setError('');
    setStaleConflict(false);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}/move`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': session.csrfToken,
        },
        body: JSON.stringify({
          toStatus: 'in_progress',
          version: task.version,
        }),
      });
      const body = (await res.json()) as {
        task?: TaskRecord;
        error?: { message: string };
      };
      if (res.status === 409) {
        setStaleConflict(true);
        setAnnouncement('Stale version conflict: task stayed in its prior column. Refresh board.');
        return;
      }
      if (!res.ok || !body.task) {
        setError(body.error?.message ?? 'Could not move task.');
        setAnnouncement(body.error?.message ?? 'Move failed.');
        return;
      }
      setAnnouncement(`Moved "${body.task.title}" to In Progress (v${body.task.version}).`);
      refreshBoard();
      refreshBtnRef.current?.focus();
    } catch {
      setError('Network error moving task.');
    } finally {
      setBusyTaskId(null);
    }
  }

  async function handleApprove(task: TaskRecord) {
    if (!session.csrfToken) return;
    setBusyTaskId(task.id);
    setError('');
    setStaleConflict(false);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}/approve`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': session.csrfToken,
        },
        body: JSON.stringify({
          version: task.version,
        }),
      });
      const body = (await res.json()) as {
        task?: TaskRecord;
        error?: { message: string };
      };
      if (res.status === 409) {
        setStaleConflict(true);
        setAnnouncement('Stale version conflict: task stayed in its prior column. Refresh board.');
        return;
      }
      if (!res.ok || !body.task) {
        setError(body.error?.message ?? 'Could not approve task.');
        setAnnouncement(body.error?.message ?? 'Approval failed.');
        return;
      }
      setAnnouncement(`Approved "${body.task.title}" (v${body.task.version}).`);
      refreshBoard();
      refreshBtnRef.current?.focus();
    } catch {
      setError('Network error approving task.');
    } finally {
      setBusyTaskId(null);
    }
  }

  async function handleReopenSubmit(e: React.FormEvent, task: TaskRecord) {
    e.preventDefault();
    if (!session.csrfToken) return;
    setReopenError('');
    if (!reopenReason.trim()) {
      setReopenError('Enter a reason before reopening this approved task.');
      setAnnouncement('Reopen validation failed: reason is required.');
      return;
    }
    setBusyTaskId(task.id);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}/reopen`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': session.csrfToken,
        },
        body: JSON.stringify({
          reason: reopenReason,
          version: task.version,
        }),
      });
      const body = (await res.json()) as {
        task?: TaskRecord;
        error?: { message: string };
      };
      if (res.status === 409) {
        setStaleConflict(true);
        setAnnouncement('Stale version conflict: task stayed Approved / Done. Refresh board.');
        return;
      }
      if (!res.ok || !body.task) {
        setReopenError(body.error?.message ?? 'Could not reopen task.');
        setAnnouncement(body.error?.message ?? 'Reopen failed.');
        return;
      }
      setReopeningTaskId(null);
      setReopenReason('');
      setAnnouncement(`Reopened "${body.task.title}" to In Progress (v${body.task.version}).`);
      refreshBoard();
    } catch {
      setReopenError('Network error reopening task.');
    } finally {
      setBusyTaskId(null);
    }
  }

  async function toggleTaskEvents(taskId: string) {
    if (eventsByTask[taskId]) {
      setEventsByTask((prev) => {
        const next = { ...prev };
        delete next[taskId];
        return next;
      });
      return;
    }
    const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}/events`);
    if (res.ok) {
      const body = (await res.json()) as { events: TaskEventRecord[] };
      setEventsByTask((prev) => ({ ...prev, [taskId]: body.events }));
    }
  }

  return (
    <AppShell user={currentUser} csrfToken={session.csrfToken}>
      <LiveRegion message={announcement} />
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.75rem',
          marginBottom: '1rem',
        }}
      >
        <h1 style={{ margin: 0 }}>Team Follow-up Board</h1>
        <button ref={refreshBtnRef} type="button" onClick={refreshBoard}>
          Refresh board
        </button>
      </div>

      {denied ? (
        <PermissionDeniedState message="Your role does not have access to this board view." />
      ) : (
        <>
          <section className="card" aria-label="Board filters">
            <div className="field-grid" style={{ alignItems: 'end' }}>
              {currentUser.role !== 'task_owner' ? (
                <div>
                  <label htmlFor="board-owner-filter">Filter by owner</label>
                  <select
                    id="board-owner-filter"
                    value={ownerFilter}
                    onChange={(e) => setOwnerFilter(e.target.value)}
                  >
                    <option value="">All team owners</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.displayName} ({m.role})
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <div>
                <label htmlFor="board-overdue-filter" className="checkbox-label">
                  <input
                    id="board-overdue-filter"
                    type="checkbox"
                    className="checkbox-input"
                    checked={overdueOnly}
                    onChange={(e) => setOverdueOnly(e.target.checked)}
                  />
                  Show overdue tasks only
                </label>
              </div>
            </div>
          </section>

          {staleConflict ? (
            <ErrorState
              message="Another team member updated that task before your change saved. The task stayed in its prior column — refresh to load the latest version."
              onRetry={refreshBoard}
              retryLabel="Refresh board"
            />
          ) : null}

          {error ? <ErrorState message={error} onRetry={refreshBoard} /> : null}

          {loading ? (
            <LoadingState label="Loading board columns..." />
          ) : (
            <div className="board-grid">
              {columns.map((col) => (
                <section
                  key={col.id}
                  className="card board-column"
                  aria-labelledby={`col-heading-${col.status}`}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '0.75rem',
                    }}
                  >
                    <h2
                      id={`col-heading-${col.status}`}
                      style={{ margin: 0, fontSize: '1.125rem' }}
                    >
                      {col.name}
                    </h2>
                    <span className="badge">{col.tasks.length} tasks</span>
                  </div>

                  {col.tasks.length === 0 ? (
                    <EmptyState
                      title={`No tasks in ${col.name}`}
                      description="Tasks matching this status and filter will appear here in due-date order."
                    />
                  ) : (
                    col.tasks.map((task) => {
                      const canMoveOpenToProgress =
                        task.status === 'task_open' &&
                        (currentUser.role !== 'task_owner' || task.ownerId === currentUser.id);
                      const canApproveCard = task.status === 'in_progress' && canApproveOrReopen;
                      const canReopenCard =
                        task.status === 'approved_or_done' && canApproveOrReopen;
                      const events = eventsByTask[task.id];

                      return (
                        <article key={task.id} className="card" style={{ background: 'var(--bg)' }}>
                          <div
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              justifyContent: 'space-between',
                              gap: '0.375rem',
                              marginBottom: '0.5rem',
                            }}
                          >
                            <h3 style={{ margin: 0, fontSize: '1rem' }}>{task.title}</h3>
                            <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
                              <span className={taskStatusBadgeClass(task.status)}>
                                Status: {formatTaskStatusLabel(task.status)}
                              </span>
                              {task.isOverdue ? (
                                <span className="badge badge-overdue">Overdue</span>
                              ) : null}
                              <span className="badge">v{task.version}</span>
                            </div>
                          </div>

                          <p style={{ margin: '0 0 0.375rem 0', fontSize: '0.875rem' }}>
                            <strong>Call:</strong>{' '}
                            <Link href={`/calls/${task.callId}`}>{task.contactLabel}</Link>
                          </p>
                          <p
                            style={{
                              margin: '0 0 0.5rem 0',
                              fontSize: '0.875rem',
                              color: 'var(--muted)',
                            }}
                          >
                            Owner: {task.ownerName} · Due: {task.dueAt} ({task.timeZone})
                          </p>

                          {task.notes ? (
                            <p style={{ margin: '0 0 0.75rem 0', fontSize: '0.875rem' }}>
                              {task.notes}
                            </p>
                          ) : null}

                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                            {canMoveOpenToProgress ? (
                              <button
                                type="button"
                                className="btn-primary"
                                disabled={busyTaskId === task.id}
                                onClick={() => void handleMoveToInProgress(task)}
                              >
                                Move to In Progress
                              </button>
                            ) : null}

                            {canApproveCard ? (
                              <button
                                type="button"
                                className="btn-primary"
                                disabled={busyTaskId === task.id}
                                onClick={() => void handleApprove(task)}
                              >
                                Approve / Done
                              </button>
                            ) : null}

                            {canReopenCard && reopeningTaskId !== task.id ? (
                              <button
                                type="button"
                                disabled={busyTaskId === task.id}
                                onClick={() => {
                                  setReopeningTaskId(task.id);
                                  setReopenReason('');
                                  setReopenError('');
                                }}
                              >
                                Reopen task
                              </button>
                            ) : null}

                            <button type="button" onClick={() => void toggleTaskEvents(task.id)}>
                              {events ? 'Hide history' : 'Task history'}
                            </button>
                          </div>

                          {reopeningTaskId === task.id ? (
                            <form
                              onSubmit={(e) => void handleReopenSubmit(e, task)}
                              noValidate
                              style={{
                                marginTop: '0.75rem',
                                paddingTop: '0.75rem',
                                borderTop: '1px solid var(--border-light)',
                              }}
                            >
                              <div className="field">
                                <label htmlFor={`reopen-reason-${task.id}`}>
                                  Reason for reopening (required)
                                </label>
                                <input
                                  id={`reopen-reason-${task.id}`}
                                  type="text"
                                  required
                                  maxLength={500}
                                  value={reopenReason}
                                  onChange={(e) => setReopenReason(e.target.value)}
                                  aria-invalid={Boolean(reopenError) || undefined}
                                  aria-describedby={
                                    reopenError ? `err-reopen-${task.id}` : undefined
                                  }
                                />
                                {reopenError ? (
                                  <p id={`err-reopen-${task.id}`} className="field-error">
                                    {reopenError}
                                  </p>
                                ) : null}
                              </div>
                              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                                <button
                                  type="submit"
                                  className="btn-primary"
                                  disabled={busyTaskId === task.id}
                                >
                                  Confirm reopen
                                </button>
                                <button type="button" onClick={() => setReopeningTaskId(null)}>
                                  Cancel
                                </button>
                              </div>
                            </form>
                          ) : null}

                          {events ? (
                            <div
                              style={{
                                marginTop: '0.75rem',
                                paddingTop: '0.5rem',
                                borderTop: '1px solid var(--border-light)',
                                fontSize: '0.8125rem',
                              }}
                            >
                              <strong>Lifecycle history:</strong>
                              <ul style={{ margin: '0.25rem 0 0 1.25rem', padding: 0 }}>
                                {events.map((ev) => (
                                  <li key={ev.id}>
                                    {ev.action} (
                                    {ev.fromState
                                      ? `${formatTaskStatusLabel(ev.fromState)} → `
                                      : ''}
                                    {formatTaskStatusLabel(ev.toState)}) by {ev.actorName} at{' '}
                                    {ev.createdAt}
                                    {ev.reason ? ` — "${ev.reason}"` : ''}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ) : null}
                        </article>
                      );
                    })
                  )}
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </AppShell>
  );
}
