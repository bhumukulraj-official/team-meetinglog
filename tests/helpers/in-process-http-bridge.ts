import { POST as loginPost } from '@/app/api/auth/login/route';
import { POST as logoutPost } from '@/app/api/auth/logout/route';
import { GET as sessionGet } from '@/app/api/auth/session/route';
import { GET as boardGet } from '@/app/api/board/route';
import { POST as deleteCallPost } from '@/app/api/calls/[id]/delete/route';
import { POST as restoreCallPost } from '@/app/api/calls/[id]/restore/route';
import { GET as callGet, PATCH as callPatch } from '@/app/api/calls/[id]/route';
import { GET as callTasksGet, POST as callTasksPost } from '@/app/api/calls/[id]/tasks/route';
import { GET as callsGet, POST as callsPost } from '@/app/api/calls/route';
import { GET as exportDownloadGet } from '@/app/api/exports/[id]/download/route';
import { GET as exportsGet, POST as exportsPost } from '@/app/api/exports/route';
import { GET as historyGet } from '@/app/api/history/route';
import { POST as taskApprovePost } from '@/app/api/tasks/[id]/approve/route';
import { POST as taskDeletePost } from '@/app/api/tasks/[id]/delete/route';
import { GET as taskEventsGet } from '@/app/api/tasks/[id]/events/route';
import { POST as taskMovePost } from '@/app/api/tasks/[id]/move/route';
import { POST as taskReopenPost } from '@/app/api/tasks/[id]/reopen/route';
import { POST as taskRestorePost } from '@/app/api/tasks/[id]/restore/route';
import { GET as taskGet, PATCH as taskPatch } from '@/app/api/tasks/[id]/route';
import { GET as tasksGet } from '@/app/api/tasks/route';
import { GET as teamMembersGet } from '@/app/api/team/members/route';

// Routes browser fetch('/api/...') calls in happy-dom directly to the real Next.js App Router handlers
// with a real cookie jar and Origin header — zero mocking of domain, auth, or database layers.
export function createInProcessAppBridge(appOrigin: string) {
  const cookies = new Map<string, string>();

  function applySetCookie(res: Response) {
    const raw = res.headers.get('set-cookie');
    if (!raw) return;
    const firstPair = raw.split(';')[0] ?? '';
    const eqIdx = firstPair.indexOf('=');
    if (eqIdx <= 0) return;
    const name = firstPair.slice(0, eqIdx).trim();
    const val = firstPair.slice(eqIdx + 1).trim();
    if (!val || /max-age=0/i.test(raw)) {
      cookies.delete(name);
    } else {
      cookies.set(name, val);
    }
  }

  function serializeCookieHeader(): string {
    return Array.from(cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  async function dispatch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const rawUrl = typeof input === 'string' || input instanceof URL ? String(input) : input.url;
    const url = new URL(rawUrl, appOrigin);
    const method = (
      init?.method ?? (input instanceof Request ? input.method : 'GET')
    ).toUpperCase();

    const headers = new Headers(input instanceof Request ? input.headers : undefined);
    if (init?.headers) {
      const extra = new Headers(init.headers);
      extra.forEach((v, k) => headers.set(k, v));
    }
    const cookieStr = serializeCookieHeader();
    if (cookieStr && !headers.has('cookie')) {
      headers.set('cookie', cookieStr);
    }
    if (method !== 'GET' && method !== 'HEAD' && !headers.has('origin')) {
      headers.set('origin', appOrigin);
    }

    const reqInit: RequestInit = {
      method,
      headers,
    };
    if (method !== 'GET' && method !== 'HEAD' && init?.body != null) {
      reqInit.body = init.body;
    }
    const req = new Request(url.toString(), reqInit);

    const p = url.pathname;
    let res: Response;

    if (p === '/api/auth/login' && method === 'POST') {
      res = await loginPost(req);
    } else if (p === '/api/auth/logout' && method === 'POST') {
      res = await logoutPost(req);
    } else if (p === '/api/auth/session' && method === 'GET') {
      res = await sessionGet(req);
    } else if (p === '/api/team/members' && method === 'GET') {
      res = await teamMembersGet(req);
    } else if (p === '/api/calls' && method === 'GET') {
      res = await callsGet(req);
    } else if (p === '/api/calls' && method === 'POST') {
      res = await callsPost(req);
    } else if (p === '/api/board' && method === 'GET') {
      res = await boardGet(req);
    } else if (p === '/api/tasks' && method === 'GET') {
      res = await tasksGet(req);
    } else if (p === '/api/exports' && method === 'GET') {
      res = await exportsGet(req);
    } else if (p === '/api/exports' && method === 'POST') {
      res = await exportsPost(req);
    } else if (p === '/api/history' && method === 'GET') {
      res = await historyGet(req);
    } else {
      const callTasksMatch = p.match(/^\/api\/calls\/([^/]+)\/tasks$/);
      const callDeleteMatch = p.match(/^\/api\/calls\/([^/]+)\/delete$/);
      const callRestoreMatch = p.match(/^\/api\/calls\/([^/]+)\/restore$/);
      const callMatch = p.match(/^\/api\/calls\/([^/]+)$/);
      const taskMoveMatch = p.match(/^\/api\/tasks\/([^/]+)\/move$/);
      const taskApproveMatch = p.match(/^\/api\/tasks\/([^/]+)\/approve$/);
      const taskReopenMatch = p.match(/^\/api\/tasks\/([^/]+)\/reopen$/);
      const taskDeleteMatch = p.match(/^\/api\/tasks\/([^/]+)\/delete$/);
      const taskRestoreMatch = p.match(/^\/api\/tasks\/([^/]+)\/restore$/);
      const taskEventsMatch = p.match(/^\/api\/tasks\/([^/]+)\/events$/);
      const taskMatch = p.match(/^\/api\/tasks\/([^/]+)$/);
      const exportDownloadMatch = p.match(/^\/api\/exports\/([^/]+)\/download$/);

      if (callTasksMatch && method === 'GET') {
        res = await callTasksGet(req, {
          params: Promise.resolve({ id: decodeURIComponent(callTasksMatch[1]!) }),
        });
      } else if (callTasksMatch && method === 'POST') {
        res = await callTasksPost(req, {
          params: Promise.resolve({ id: decodeURIComponent(callTasksMatch[1]!) }),
        });
      } else if (callDeleteMatch && method === 'POST') {
        res = await deleteCallPost(req, {
          params: Promise.resolve({ id: decodeURIComponent(callDeleteMatch[1]!) }),
        });
      } else if (callRestoreMatch && method === 'POST') {
        res = await restoreCallPost(req, {
          params: Promise.resolve({ id: decodeURIComponent(callRestoreMatch[1]!) }),
        });
      } else if (callMatch && method === 'GET') {
        res = await callGet(req, {
          params: Promise.resolve({ id: decodeURIComponent(callMatch[1]!) }),
        });
      } else if (callMatch && method === 'PATCH') {
        res = await callPatch(req, {
          params: Promise.resolve({ id: decodeURIComponent(callMatch[1]!) }),
        });
      } else if (taskMoveMatch && method === 'POST') {
        res = await taskMovePost(req, {
          params: Promise.resolve({ id: decodeURIComponent(taskMoveMatch[1]!) }),
        });
      } else if (taskApproveMatch && method === 'POST') {
        res = await taskApprovePost(req, {
          params: Promise.resolve({ id: decodeURIComponent(taskApproveMatch[1]!) }),
        });
      } else if (taskReopenMatch && method === 'POST') {
        res = await taskReopenPost(req, {
          params: Promise.resolve({ id: decodeURIComponent(taskReopenMatch[1]!) }),
        });
      } else if (taskDeleteMatch && method === 'POST') {
        res = await taskDeletePost(req, {
          params: Promise.resolve({ id: decodeURIComponent(taskDeleteMatch[1]!) }),
        });
      } else if (taskRestoreMatch && method === 'POST') {
        res = await taskRestorePost(req, {
          params: Promise.resolve({ id: decodeURIComponent(taskRestoreMatch[1]!) }),
        });
      } else if (taskEventsMatch && method === 'GET') {
        res = await taskEventsGet(req, {
          params: Promise.resolve({ id: decodeURIComponent(taskEventsMatch[1]!) }),
        });
      } else if (taskMatch && method === 'GET') {
        res = await taskGet(req, {
          params: Promise.resolve({ id: decodeURIComponent(taskMatch[1]!) }),
        });
      } else if (taskMatch && method === 'PATCH') {
        res = await taskPatch(req, {
          params: Promise.resolve({ id: decodeURIComponent(taskMatch[1]!) }),
        });
      } else if (exportDownloadMatch && method === 'GET') {
        res = await exportDownloadGet(req, {
          params: Promise.resolve({ id: decodeURIComponent(exportDownloadMatch[1]!) }),
        });
      } else {
        res = new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Not found' } }), {
          status: 404,
          headers: { 'content-type': 'application/json' },
        });
      }
    }

    applySetCookie(res);
    return res;
  }

  return {
    dispatch,
    clearCookies: () => cookies.clear(),
  };
}
