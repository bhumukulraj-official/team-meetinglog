'use client';

import { useEffect, useState } from 'react';

export interface ActiveSessionState {
  loading: boolean;
  user: {
    id: string;
    businessId: string;
    email: string;
    displayName: string;
    role: 'team_lead' | 'rep' | 'task_owner' | 'worker';
  } | null;
  csrfToken: string | null;
  unauthenticated: boolean;
}

export function useSession(): ActiveSessionState {
  const [state, setState] = useState<ActiveSessionState>({
    loading: true,
    user: null,
    csrfToken: null,
    unauthenticated: false,
  });

  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/session')
      .then(async (res) => {
        if (cancelled) return;
        if (res.status === 401) {
          setState({ loading: false, user: null, csrfToken: null, unauthenticated: true });
          return;
        }
        const data = (await res.json()) as {
          user: ActiveSessionState['user'];
          csrfToken: string;
        };
        setState({
          loading: false,
          user: data.user,
          csrfToken: data.csrfToken,
          unauthenticated: false,
        });
      })
      .catch(() => {
        if (!cancelled) {
          setState({ loading: false, user: null, csrfToken: null, unauthenticated: true });
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}
