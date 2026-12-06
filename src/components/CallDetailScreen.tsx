'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { CallRecord } from '@/domain/calls/types';
import type { TaskAssignmentRecord, TaskRecord } from '@/domain/tasks/types';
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

export function CallDetailScreen({ callId }: { callId: string }) {
  const session = useSession();
  const [call, setCall] = useState<CallRecord | null>(null);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [members, setMembers] = useState<TeamMemberOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [denied, setDenied] = useState(false);
  const [staleConflict, setStaleConflict] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  // Call edit state
  const [contactLabel, setContactLabel] = useState('');
  const [participants, setParticipants] = useState('');
  const [calledAt, setCalledAt] = useState('');
  const [timeZone, setTimeZone] = useState('Asia/Kolkata');
  const [notes, setNotes] = useState('');
  const [outcome, setOutcome] = useState('');
  const [saving, setSaving] = useState(false);

  // New task form state
  const [taskTitle, setTaskTitle] = useState('');
  const [taskNotes, setTaskNotes] = useState('');
  const [taskOwnerId, setTaskOwnerId] = useState('');
  const [taskDueAt, setTaskDueAt] = useState('2026-12-08T17:00');
  const [taskTimeZone, setTaskTimeZone] = useState('Asia/Kolkata');
  const [taskError, setTaskError] = useState('');
  const [savingTask, setSavingTask] = useState(false);
  const taskTitleRef = useRef<HTMLInputElement>(null);

  // Selected task detail / reassign state
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTaskTitle, setEditTaskTitle] = useState('');
  const [editTaskNotes, setEditTaskNotes] = useState('');
  const [editTaskOwnerId, setEditTaskOwnerId] = useState('');
  const [editTaskDueAt, setEditTaskDueAt] = useState('');
  const [editTaskTimeZone, setEditTaskTimeZone] = useState('Asia/Kolkata');
  const [editTaskVersion, setEditTaskVersion] = useState(1);
  const [assignmentsByTask, setAssignmentsByTask] = useState<
    Record<string, TaskAssignmentRecord[]>
  >({});

  const loadCall = useCallback(() => {
    setLoading(true);
    setError('');
    setDenied(false);
    setStaleConflict(false);
    setReloadKey((k) => k + 1);
  }, []);

  useEffect(() => {
    if (session.loading || !session.user) {
      return;
    }
    let cancelled = false;
    Promise.all([
      fetch(`/api/calls/${encodeURIComponent(callId)}`),
      fetch(`/api/calls/${encodeURIComponent(callId)}/tasks`),
      fetch('/api/team/members'),
    ])
      .then(async ([callRes, tasksRes, membersRes]) => {
        if (cancelled) return;
        if (callRes.status === 403 || callRes.status === 404) {
          setDenied(true);
          return;
        }
        if (!callRes.ok) {
          const body = (await callRes.json()) as { error?: { message: string } };
          setError(body.error?.message ?? 'Unable to load call record.');
          return;
        }
        const callBody = (await callRes.json()) as { call: CallRecord };
        setCall(callBody.call);
        setContactLabel(callBody.call.contactLabel);
        setParticipants(callBody.call.participants ?? '');
        setCalledAt(callBody.call.calledAt.slice(0, 16));
        setTimeZone(callBody.call.timeZone);
        setNotes(callBody.call.notes);
        setOutcome(callBody.call.outcome ?? '');

        if (tasksRes.ok) {
          const tasksBody = (await tasksRes.json()) as { tasks: TaskRecord[] };
          setTasks(tasksBody.tasks);
        }

        if (membersRes.ok) {
          const membersBody = (await membersRes.json()) as { members: TeamMemberOption[] };
          setMembers(membersBody.members);
          setTaskOwnerId((prev) => prev || membersBody.members[0]?.id || '');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Network error loading call record.');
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
  }, [callId, session.loading, session.user, reloadKey]);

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
        <PermissionDeniedState message="Please sign in to view this call record." />
        <Link href="/login" className="btn btn-primary">
          Go to sign in
        </Link>
      </AppShell>
    );
  }

  const currentUser = session.user;
  const canEditCall =
    call !== null &&
    (currentUser.role === 'team_lead' ||
      (currentUser.role === 'rep' && call.authorId === currentUser.id));

  async function handleUpdateCall(e: React.FormEvent) {
    e.preventDefault();
    if (!call || !session.csrfToken) return;
    setSaving(true);
    setError('');
    setStaleConflict(false);
    try {
      const res = await fetch(`/api/calls/${encodeURIComponent(call.id)}`, {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': session.csrfToken,
        },
        body: JSON.stringify({
          contactLabel,
          participants: participants || null,
          calledAt: new Date(calledAt).toISOString(),
          timeZone,
          notes,
          outcome: outcome || null,
          version: call.version,
        }),
      });
      const body = (await res.json()) as {
        call?: CallRecord;
        error?: { code: string; message: string };
      };
      if (res.status === 409) {
        setStaleConflict(true);
        setAnnouncement('Stale version conflict: reload latest call record before saving.');
        return;
      }
      if (!res.ok || !body.call) {
        setError(body.error?.message ?? 'Could not update call record.');
        setAnnouncement(body.error?.message ?? 'Update failed.');
        return;
      }
      setCall(body.call);
      setAnnouncement(`Updated call record to version v${body.call.version}.`);
    } catch {
      setError('Network error updating call record.');
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    if (!call || !session.csrfToken) return;
    setSavingTask(true);
    setTaskError('');
    try {
      const res = await fetch(`/api/calls/${encodeURIComponent(call.id)}/tasks`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': session.csrfToken,
        },
        body: JSON.stringify({
          ownerId: taskOwnerId,
          title: taskTitle,
          notes: taskNotes,
          dueAt: new Date(taskDueAt).toISOString(),
          timeZone: taskTimeZone,
        }),
      });
      const body = (await res.json()) as {
        task?: TaskRecord;
        assignments?: TaskAssignmentRecord[];
        error?: { message: string };
      };
      if (!res.ok || !body.task) {
        setTaskError(body.error?.message ?? 'Could not create follow-up task.');
        setAnnouncement(body.error?.message ?? 'Task validation failed.');
        return;
      }
      setTaskTitle('');
      setTaskNotes('');
      setAnnouncement(`Created follow-up task "${body.task.title}".`);
      loadCall();
    } catch {
      setTaskError('Network error creating follow-up task.');
    } finally {
      setSavingTask(false);
    }
  }

  async function openEditTask(task: TaskRecord) {
    setEditingTaskId(task.id);
    setEditTaskTitle(task.title);
    setEditTaskNotes(task.notes);
    setEditTaskOwnerId(task.ownerId);
    setEditTaskDueAt(task.dueAt.slice(0, 16));
    setEditTaskTimeZone(task.timeZone);
    setEditTaskVersion(task.version);
    const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}`);
    if (res.ok) {
      const data = (await res.json()) as { assignments: TaskAssignmentRecord[] };
      setAssignmentsByTask((prev) => ({ ...prev, [task.id]: data.assignments }));
    }
  }

  async function handleSaveTaskUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!editingTaskId || !session.csrfToken) return;
    setTaskError('');
    const res = await fetch(`/api/tasks/${encodeURIComponent(editingTaskId)}`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        'x-csrf-token': session.csrfToken,
      },
      body: JSON.stringify({
        ownerId: editTaskOwnerId,
        title: editTaskTitle,
        notes: editTaskNotes,
        dueAt: new Date(editTaskDueAt).toISOString(),
        timeZone: editTaskTimeZone,
        version: editTaskVersion,
      }),
    });
    const body = (await res.json()) as {
      task?: TaskRecord;
      assignments?: TaskAssignmentRecord[];
      error?: { message: string };
    };
    if (res.status === 409) {
      setStaleConflict(true);
      setAnnouncement('Stale task version detected; reload before saving.');
      return;
    }
    if (!res.ok || !body.task) {
      setTaskError(body.error?.message ?? 'Could not update task.');
      return;
    }
    const updatedTask = body.task;
    const updatedAssignments = body.assignments;
    if (updatedAssignments) {
      setAssignmentsByTask((prev) => ({ ...prev, [updatedTask.id]: updatedAssignments }));
    }
    setEditingTaskId(null);
    setAnnouncement(`Updated task "${updatedTask.title}" to v${updatedTask.version}.`);
    loadCall();
  }

  return (
    <AppShell user={currentUser} csrfToken={session.csrfToken}>
      <LiveRegion message={announcement} />
      {loading ? (
        <LoadingState label="Loading call detail..." />
      ) : denied ? (
        <PermissionDeniedState message="This call record is unavailable or outside your permitted team/ownership scope." />
      ) : error && !call ? (
        <ErrorState message={error} onRetry={loadCall} />
      ) : call ? (
        <div>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.5rem',
              marginBottom: '1rem',
            }}
          >
            <h1 style={{ margin: 0 }}>{call.contactLabel}</h1>
            <span className="badge">Version v{call.version}</span>
          </div>

          {staleConflict ? (
            <ErrorState
              message="Another user updated this record since you opened it. Refresh to load the latest version."
              onRetry={loadCall}
              retryLabel="Refresh latest record"
            />
          ) : null}

          {error ? <ErrorState message={error} /> : null}

          {canEditCall ? (
            <section className="card" aria-labelledby="edit-call-heading">
              <h2 id="edit-call-heading" style={{ marginTop: 0, fontSize: '1.125rem' }}>
                Call notes & metadata
              </h2>
              <form onSubmit={handleUpdateCall} noValidate>
                <div className="field">
                  <label htmlFor="detail-contact-label">Contact or company label</label>
                  <input
                    id="detail-contact-label"
                    type="text"
                    required
                    value={contactLabel}
                    onChange={(e) => setContactLabel(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="detail-participants">Participants</label>
                  <input
                    id="detail-participants"
                    type="text"
                    value={participants}
                    onChange={(e) => setParticipants(e.target.value)}
                  />
                </div>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="detail-called-at">Call date and time</label>
                    <input
                      id="detail-called-at"
                      type="datetime-local"
                      required
                      value={calledAt}
                      onChange={(e) => setCalledAt(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="detail-timezone">Time zone</label>
                    <input
                      id="detail-timezone"
                      type="text"
                      required
                      value={timeZone}
                      onChange={(e) => setTimeZone(e.target.value)}
                    />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="detail-notes">Typed call notes</label>
                  <textarea
                    id="detail-notes"
                    required
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="detail-outcome">Outcome</label>
                  <input
                    id="detail-outcome"
                    type="text"
                    value={outcome}
                    onChange={(e) => setOutcome(e.target.value)}
                  />
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button type="submit" className="btn-primary" disabled={saving}>
                    {saving ? 'Saving changes...' : 'Save call changes'}
                  </button>
                  <button
                    type="button"
                    className="btn-danger"
                    onClick={async () => {
                      if (!session.csrfToken) return;
                      const res = await fetch(`/api/calls/${encodeURIComponent(call.id)}/delete`, {
                        method: 'POST',
                        headers: {
                          'content-type': 'application/json',
                          'x-csrf-token': session.csrfToken,
                        },
                        body: JSON.stringify({ version: call.version }),
                      });
                      const body = (await res.json()) as { error?: { message: string } };
                      if (!res.ok) {
                        setError(
                          body.error?.message ??
                            'Cannot soft-delete call while active follow-up tasks exist.',
                        );
                        setAnnouncement(body.error?.message ?? 'Call delete blocked.');
                        return;
                      }
                      setAnnouncement('Soft-deleted call record. Redirecting to history.');
                      loadCall();
                    }}
                  >
                    Soft-delete call
                  </button>
                </div>
              </form>
            </section>
          ) : (
            <section className="card" aria-label="Call summary">
              <p>
                <strong>Author:</strong> {call.authorName} · <strong>Called:</strong>{' '}
                {call.calledAt} ({call.timeZone})
              </p>
              {call.participants ? (
                <p>
                  <strong>Participants:</strong> {call.participants}
                </p>
              ) : null}
              <p style={{ whiteSpace: 'pre-wrap' }}>{call.notes}</p>
              {call.outcome ? (
                <p>
                  <strong>Outcome:</strong> {call.outcome}
                </p>
              ) : null}
            </section>
          )}

          <section aria-labelledby="linked-tasks-heading" style={{ marginTop: '1.5rem' }}>
            <h2 id="linked-tasks-heading" style={{ fontSize: '1.125rem' }}>
              Follow-up tasks linked to this call
            </h2>

            {taskError ? <ErrorState message={taskError} /> : null}

            {canEditCall ? (
              <div className="card">
                <h3 style={{ marginTop: 0, fontSize: '1rem' }}>Add follow-up task</h3>
                <form onSubmit={handleCreateTask} noValidate>
                  <div className="field">
                    <label htmlFor="task-title">Task title (required)</label>
                    <input
                      ref={taskTitleRef}
                      id="task-title"
                      type="text"
                      required
                      maxLength={200}
                      value={taskTitle}
                      onChange={(e) => setTaskTitle(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="task-description">Task notes (optional)</label>
                    <textarea
                      id="task-description"
                      maxLength={5000}
                      value={taskNotes}
                      onChange={(e) => setTaskNotes(e.target.value)}
                    />
                  </div>
                  <div className="field-grid">
                    <div className="field">
                      <label htmlFor="task-owner">Owner (required)</label>
                      <select
                        id="task-owner"
                        required
                        value={taskOwnerId}
                        onChange={(e) => setTaskOwnerId(e.target.value)}
                      >
                        {members.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.displayName} ({m.role})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="task-due-at">Due date and time (required)</label>
                      <input
                        id="task-due-at"
                        type="datetime-local"
                        required
                        value={taskDueAt}
                        onChange={(e) => setTaskDueAt(e.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="task-timezone">Time zone</label>
                      <input
                        id="task-timezone"
                        type="text"
                        required
                        value={taskTimeZone}
                        onChange={(e) => setTaskTimeZone(e.target.value)}
                      />
                    </div>
                  </div>
                  <button type="submit" className="btn-primary" disabled={savingTask}>
                    {savingTask ? 'Adding task...' : 'Add follow-up task'}
                  </button>
                </form>
              </div>
            ) : null}

            {tasks.length === 0 ? (
              <EmptyState
                title="No follow-up tasks linked yet"
                description="Add a follow-up task with an explicit owner and due date so it appears on the team board."
                action={
                  canEditCall ? (
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => taskTitleRef.current?.focus()}
                    >
                      Focus new task form
                    </button>
                  ) : undefined
                }
              />
            ) : (
              tasks.map((task) => {
                const canModifyTask =
                  task.status !== 'approved_or_done' &&
                  (currentUser.role === 'team_lead' ||
                    (currentUser.role === 'rep' &&
                      (task.createdById === currentUser.id || call.authorId === currentUser.id)));
                const history = assignmentsByTask[task.id] ?? [];

                return (
                  <article key={task.id} className="card">
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                        marginBottom: '0.5rem',
                      }}
                    >
                      <h3 style={{ margin: 0, fontSize: '1rem' }}>{task.title}</h3>
                      <div style={{ display: 'flex', gap: '0.375rem', flexWrap: 'wrap' }}>
                        <span className={taskStatusBadgeClass(task.status)}>
                          Status: {formatTaskStatusLabel(task.status)}
                        </span>
                        {task.isOverdue ? (
                          <span className="badge badge-overdue">Overdue</span>
                        ) : null}
                        <span className="badge">v{task.version}</span>
                      </div>
                    </div>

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
                      <p style={{ margin: '0 0 0.5rem 0', whiteSpace: 'pre-wrap' }}>{task.notes}</p>
                    ) : null}

                    {canModifyTask && editingTaskId !== task.id ? (
                      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <button type="button" onClick={() => void openEditTask(task)}>
                          Edit / Reassign task
                        </button>
                        <button
                          type="button"
                          className="btn-danger"
                          onClick={async () => {
                            if (!session.csrfToken) return;
                            const res = await fetch(
                              `/api/tasks/${encodeURIComponent(task.id)}/delete`,
                              {
                                method: 'POST',
                                headers: {
                                  'content-type': 'application/json',
                                  'x-csrf-token': session.csrfToken,
                                },
                                body: JSON.stringify({ version: task.version }),
                              },
                            );
                            const body = (await res.json()) as { error?: { message: string } };
                            if (!res.ok) {
                              setTaskError(body.error?.message ?? 'Could not soft-delete task.');
                              return;
                            }
                            setAnnouncement(`Soft-deleted task "${task.title}".`);
                            loadCall();
                          }}
                        >
                          Soft-delete task
                        </button>
                      </div>
                    ) : null}

                    {editingTaskId === task.id ? (
                      <form
                        onSubmit={handleSaveTaskUpdate}
                        style={{
                          marginTop: '0.75rem',
                          paddingTop: '0.75rem',
                          borderTop: '1px solid var(--border-light)',
                        }}
                      >
                        <div className="field">
                          <label htmlFor={`edit-title-${task.id}`}>Task title</label>
                          <input
                            id={`edit-title-${task.id}`}
                            type="text"
                            required
                            value={editTaskTitle}
                            onChange={(e) => setEditTaskTitle(e.target.value)}
                          />
                        </div>
                        <div className="field">
                          <label htmlFor={`edit-desc-${task.id}`}>Task notes</label>
                          <textarea
                            id={`edit-desc-${task.id}`}
                            value={editTaskNotes}
                            onChange={(e) => setEditTaskNotes(e.target.value)}
                          />
                        </div>
                        {currentUser.role === 'team_lead' ? (
                          <div className="field">
                            <label htmlFor={`edit-owner-${task.id}`}>Assign owner</label>
                            <select
                              id={`edit-owner-${task.id}`}
                              value={editTaskOwnerId}
                              onChange={(e) => setEditTaskOwnerId(e.target.value)}
                            >
                              {members.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.displayName} ({m.role})
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : null}
                        <div className="field">
                          <label htmlFor={`edit-due-${task.id}`}>Due date and time</label>
                          <input
                            id={`edit-due-${task.id}`}
                            type="datetime-local"
                            required
                            value={editTaskDueAt}
                            onChange={(e) => setEditTaskDueAt(e.target.value)}
                          />
                        </div>
                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <button type="submit" className="btn-primary">
                            Save task update
                          </button>
                          <button type="button" onClick={() => setEditingTaskId(null)}>
                            Cancel
                          </button>
                        </div>

                        {history.length > 0 ? (
                          <div style={{ marginTop: '0.75rem', fontSize: '0.875rem' }}>
                            <strong>Assignment history:</strong>
                            <ul>
                              {history.map((a) => (
                                <li key={a.id}>
                                  {a.fromOwnerName ? `${a.fromOwnerName} → ` : 'Assigned to '}
                                  {a.toOwnerName} by {a.actorName} ({a.createdAt})
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </form>
                    ) : null}
                  </article>
                );
              })
            )}
          </section>
        </div>
      ) : null}
    </AppShell>
  );
}
