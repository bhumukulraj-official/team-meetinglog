'use client';

import React from 'react';

// ML-02: approved human-facing status labels across board, call detail, and history.
export function formatTaskStatusLabel(status: string): string {
  if (status === 'approved_or_done') return 'Approved / Done';
  if (status === 'in_progress') return 'In Progress';
  if (status === 'task_open') return 'Open';
  return status;
}

export function taskStatusBadgeClass(status: string): string {
  if (status === 'approved_or_done') return 'badge badge-approved';
  if (status === 'in_progress') return 'badge badge-progress';
  return 'badge';
}

export function LoadingState({ label = 'Loading records...' }: { label?: string }) {
  return (
    <div className="card" role="status" aria-busy="true">
      <p style={{ margin: 0 }}>{label}</p>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <section className="card" aria-label={title}>
      <h2 style={{ marginTop: 0, fontSize: '1.125rem' }}>{title}</h2>
      <p style={{ color: 'var(--muted)' }}>{description}</p>
      {action ? <div style={{ marginTop: '0.75rem' }}>{action}</div> : null}
    </section>
  );
}

export function ErrorState({
  message,
  onRetry,
  retryLabel = 'Retry',
}: {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <div className="alert-error" role="alert">
      <p style={{ margin: '0 0 0.5rem 0', fontWeight: 600 }}>{message}</p>
      {onRetry ? (
        <button type="button" onClick={onRetry}>
          {retryLabel}
        </button>
      ) : null}
    </div>
  );
}

export function PermissionDeniedState({
  message = 'You do not have permission to view or perform this action within your team role.',
}: {
  message?: string;
}) {
  return (
    <section className="alert-error" aria-label="Permission denied">
      <h2 style={{ marginTop: 0, fontSize: '1.125rem' }}>Permission denied</h2>
      <p style={{ margin: 0 }}>{message}</p>
    </section>
  );
}
