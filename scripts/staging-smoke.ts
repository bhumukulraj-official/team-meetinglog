import { SYNTHETIC_SEED_PASSWORD } from './seed';

interface SmokeSession {
  cookie: string;
  csrfToken: string;
  userId: string;
  businessId: string;
  role: string;
}

const BASE_URL = (process.env.SMOKE_BASE_URL ?? 'http://127.0.0.1:3000').replace(/\/+$/, '');
const ORIGIN = process.env.SMOKE_ORIGIN ?? BASE_URL;

function assertStatus(actual: number, expected: number, label: string, detail?: string): void {
  if (actual !== expected) {
    throw new Error(
      `[SMOKE FAIL] ${label}: expected HTTP ${expected}, got ${actual}${detail ? ` (${detail})` : ''}`,
    );
  }
}

async function smokeLogin(email: string): Promise<SmokeSession> {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: ORIGIN,
    },
    body: JSON.stringify({
      email,
      password: SYNTHETIC_SEED_PASSWORD,
    }),
  });
  assertStatus(res.status, 200, `login(${email})`);
  const setCookie = res.headers.get('set-cookie') ?? '';
  const cookie = setCookie.split(';')[0] ?? '';
  if (!cookie) {
    throw new Error(`[SMOKE FAIL] login(${email}) returned no session cookie`);
  }
  const body = (await res.json()) as {
    csrfToken: string;
    user: { id: string; businessId: string; role: string };
  };
  return {
    cookie,
    csrfToken: body.csrfToken,
    userId: body.user.id,
    businessId: body.user.businessId,
    role: body.user.role,
  };
}

async function authedFetch(
  path: string,
  session: SmokeSession,
  init: RequestInit = {},
): Promise<Response> {
  const method = (init.method ?? 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  headers.set('cookie', session.cookie);
  if (method !== 'GET' && method !== 'HEAD') {
    headers.set('origin', ORIGIN);
    headers.set('x-csrf-token', session.csrfToken);
    if (init.body && !headers.has('content-type')) {
      headers.set('content-type', 'application/json');
    }
  }
  return fetch(`${BASE_URL}${path}`, { ...init, method, headers });
}

async function main(): Promise<void> {
  const checks: Array<{ step: string; status: 'PASS'; detail: string }> = [];

  // 1. Health probes
  const liveRes = await fetch(`${BASE_URL}/api/health/live`);
  assertStatus(liveRes.status, 200, 'GET /api/health/live');
  const readyRes = await fetch(`${BASE_URL}/api/health/ready`);
  assertStatus(readyRes.status, 200, 'GET /api/health/ready');
  checks.push({ step: 'health_probes', status: 'PASS', detail: 'live=200 ready=200' });

  // 2. Anonymous denial across protected routes
  for (const protectedPath of [
    '/api/calls',
    '/api/tasks',
    '/api/board',
    '/api/exports',
    '/api/history',
  ]) {
    const anonRes = await fetch(`${BASE_URL}${protectedPath}`);
    assertStatus(anonRes.status, 401, `anonymous GET ${protectedPath}`);
  }
  checks.push({ step: 'anonymous_denied', status: 'PASS', detail: '5 endpoints returned 401' });

  // 3. Synthetic role sign-ins
  const repSession = await smokeLogin('rep1.alpha@example.test');
  const ownerSession = await smokeLogin('owner1.alpha@example.test');
  const leadSession = await smokeLogin('lead.alpha@example.test');

  // 4. Cross-team denial (biz_alpha actors accessing biz_beta fixtures fail closed with 404 to prevent ID enumeration)
  const crossCallRes = await authedFetch('/api/calls/call_beta_01', leadSession);
  assertStatus(crossCallRes.status, 404, 'cross-team call read');
  const crossTaskRes = await authedFetch('/api/tasks/tsk_beta_01', leadSession);
  assertStatus(crossTaskRes.status, 404, 'cross-team task read');
  checks.push({
    step: 'cross_team_denied',
    status: 'PASS',
    detail: 'call_beta_01=404 tsk_beta_01=404',
  });

  // 5. F1 failure case: invalid call fields rejected (422)
  const badCallRes = await authedFetch('/api/calls', repSession, {
    method: 'POST',
    body: JSON.stringify({
      contactLabel: '',
      calledAt: 'not-a-date',
      notes: '',
    }),
  });
  assertStatus(badCallRes.status, 422, 'invalid call fields rejected');
  checks.push({ step: 'f1_invalid_fields_rejected', status: 'PASS', detail: 'status=422' });

  // 6. F1 happy path: rep creates typed call record
  const createCallRes = await authedFetch('/api/calls', repSession, {
    method: 'POST',
    body: JSON.stringify({
      contactLabel: 'Synthetic Staging Smoke Account',
      participants: 'Rohan Rep, Synthetic Buyer',
      calledAt: '2026-12-06T09:30:00.000Z',
      timeZone: 'Asia/Kolkata',
      notes: 'Synthetic staging smoke verification note.',
      outcome: 'Follow-up task agreed',
    }),
  });
  assertStatus(createCallRes.status, 201, 'POST /api/calls');
  const { call } = (await createCallRes.json()) as { call: { id: string; version: number } };
  checks.push({
    step: 'f1_create_call',
    status: 'PASS',
    detail: `callId=${call.id} v=${call.version}`,
  });

  // 7. F2 happy path: rep creates linked task with owner and due date
  const createTaskRes = await authedFetch(`/api/calls/${call.id}/tasks`, repSession, {
    method: 'POST',
    body: JSON.stringify({
      title: '=SUM(2,3) Synthetic Smoke Proposal',
      notes: 'Synthetic task note for CSV formula escape check.',
      ownerId: 'usr_alpha_owner_01',
      dueAt: '2026-12-15T12:00:00.000Z',
      timeZone: 'Asia/Kolkata',
    }),
  });
  assertStatus(createTaskRes.status, 201, 'POST /api/calls/:id/tasks');
  const { task } = (await createTaskRes.json()) as {
    task: { id: string; status: string; version: number };
  };
  checks.push({
    step: 'f2_create_task',
    status: 'PASS',
    detail: `taskId=${task.id} status=${task.status} v=${task.version}`,
  });

  // 8. F2 failure case: unauthorized reassignment by rep and task_owner (403)
  const repReassignRes = await authedFetch(`/api/tasks/${task.id}`, repSession, {
    method: 'PATCH',
    body: JSON.stringify({
      ownerId: 'usr_alpha_owner_02',
      title: '=SUM(2,3) Synthetic Smoke Proposal',
      notes: 'Synthetic task note for CSV formula escape check.',
      dueAt: '2026-12-15T12:00:00.000Z',
      timeZone: 'Asia/Kolkata',
      reason: 'Unauthorized rep reassignment check',
      version: task.version,
    }),
  });
  assertStatus(repReassignRes.status, 403, 'unauthorized rep reassignment');

  const ownerReassignRes = await authedFetch(`/api/tasks/${task.id}`, ownerSession, {
    method: 'PATCH',
    body: JSON.stringify({
      ownerId: 'usr_alpha_owner_02',
      title: '=SUM(2,3) Synthetic Smoke Proposal',
      notes: 'Synthetic task note for CSV formula escape check.',
      dueAt: '2026-12-15T12:00:00.000Z',
      timeZone: 'Asia/Kolkata',
      reason: 'Unauthorized owner reassignment check',
      version: task.version,
    }),
  });
  assertStatus(ownerReassignRes.status, 403, 'unauthorized task_owner reassignment');
  checks.push({
    step: 'f2_unauthorized_assignment_denied',
    status: 'PASS',
    detail: 'rep=403 task_owner=403',
  });

  // 9. F3 failure case: invalid board transition task_open -> approved_or_done (422)
  const badMoveRes = await authedFetch(`/api/tasks/${task.id}/move`, leadSession, {
    method: 'POST',
    body: JSON.stringify({
      toStatus: 'approved_or_done',
      version: task.version,
    }),
  });
  assertStatus(badMoveRes.status, 422, 'invalid transition task_open -> approved_or_done');
  checks.push({ step: 'f3_invalid_transition_rejected', status: 'PASS', detail: 'status=422' });

  // 10. F3 happy path: task_owner moves task_open -> in_progress, team_lead approves
  const moveRes = await authedFetch(`/api/tasks/${task.id}/move`, ownerSession, {
    method: 'POST',
    body: JSON.stringify({
      toStatus: 'in_progress',
      version: task.version,
    }),
  });
  assertStatus(moveRes.status, 200, 'move task_open -> in_progress');
  const { task: movedTask } = (await moveRes.json()) as {
    task: { status: string; version: number };
  };

  const approveRes = await authedFetch(`/api/tasks/${task.id}/approve`, leadSession, {
    method: 'POST',
    body: JSON.stringify({
      reason: 'Approved in staging smoke',
      version: movedTask.version,
    }),
  });
  assertStatus(approveRes.status, 200, 'approve task');
  const { task: approvedTask } = (await approveRes.json()) as {
    task: { status: string; version: number };
  };
  checks.push({
    step: 'f3_move_and_approve',
    status: 'PASS',
    detail: `status=${approvedTask.status} v=${approvedTask.version}`,
  });

  // 11. F4 failure case: task_owner denied export (403)
  const ownerExportRes = await authedFetch('/api/exports', ownerSession, {
    method: 'POST',
    body: JSON.stringify({
      idempotencyKey: 'smoke_owner_denied_01',
      selectedColumns: ['taskId', 'taskTitle', 'status'],
    }),
  });
  assertStatus(ownerExportRes.status, 403, 'unauthorized task_owner export');
  checks.push({ step: 'f4_unauthorized_export_denied', status: 'PASS', detail: 'status=403' });

  // 12. F4 happy path + idempotent replay + formula escaping verification
  const idemKey = `smoke_exp_${Date.now()}`;
  const exportRes = await authedFetch('/api/exports', repSession, {
    method: 'POST',
    body: JSON.stringify({
      idempotencyKey: idemKey,
      selectedColumns: ['taskId', 'callId', 'taskTitle', 'ownerName', 'dueAt', 'status'],
    }),
  });
  assertStatus(exportRes.status, 201, 'POST /api/exports');
  const { batch } = (await exportRes.json()) as {
    batch: { id: string; exportNumber: number; status: string; rowCount: number };
  };

  // Rejected changed-filter conflict on same idempotency key (409), followed by valid idempotent replay (200)
  const conflictExportRes = await authedFetch('/api/exports', repSession, {
    method: 'POST',
    body: JSON.stringify({
      idempotencyKey: idemKey,
      selectedColumns: ['taskId', 'status'],
    }),
  });
  assertStatus(conflictExportRes.status, 409, 'conflicting export filter on same key');

  const replayExportRes = await authedFetch('/api/exports', repSession, {
    method: 'POST',
    body: JSON.stringify({
      idempotencyKey: idemKey,
      selectedColumns: ['taskId', 'callId', 'taskTitle', 'ownerName', 'dueAt', 'status'],
    }),
  });
  assertStatus(replayExportRes.status, 200, 'idempotent export replay');

  const downloadRes = await authedFetch(`/api/exports/${batch.id}/download`, repSession);
  assertStatus(downloadRes.status, 200, 'GET /api/exports/:id/download');
  const csvBody = await downloadRes.text();
  if (!csvBody.includes("'=SUM(2,3)")) {
    throw new Error('[SMOKE FAIL] Downloaded CSV missing formula-escaped prefix');
  }
  checks.push({
    step: 'f4_export_replay_and_download',
    status: 'PASS',
    detail: `batchId=${batch.id} exportNumber=${batch.exportNumber} rowCount=${batch.rowCount}`,
  });

  // 13. Soft delete & restore lifecycle (call blocked while active task exists -> delete task -> delete call -> restore call -> restore task)
  const blockedCallDel = await authedFetch(`/api/calls/${call.id}/delete`, repSession, {
    method: 'POST',
    body: JSON.stringify({ version: call.version, reason: 'Blocked while task active' }),
  });
  assertStatus(blockedCallDel.status, 409, 'call delete blocked while active task exists');

  const delTaskRes = await authedFetch(`/api/tasks/${task.id}/delete`, repSession, {
    method: 'POST',
    body: JSON.stringify({ version: approvedTask.version, reason: 'Smoke soft delete task' }),
  });
  assertStatus(delTaskRes.status, 200, 'soft delete task');
  const { task: deletedTask } = (await delTaskRes.json()) as { task: { version: number } };

  const delCallRes = await authedFetch(`/api/calls/${call.id}/delete`, repSession, {
    method: 'POST',
    body: JSON.stringify({ version: call.version, reason: 'Smoke soft delete call' }),
  });
  assertStatus(delCallRes.status, 200, 'soft delete call');
  const { call: deletedCall } = (await delCallRes.json()) as { call: { version: number } };

  const resCallRes = await authedFetch(`/api/calls/${call.id}/restore`, repSession, {
    method: 'POST',
    body: JSON.stringify({ version: deletedCall.version, reason: 'Smoke restore call' }),
  });
  assertStatus(resCallRes.status, 200, 'restore call');

  const resTaskRes = await authedFetch(`/api/tasks/${task.id}/restore`, repSession, {
    method: 'POST',
    body: JSON.stringify({ version: deletedTask.version, reason: 'Smoke restore task' }),
  });
  assertStatus(resTaskRes.status, 200, 'restore task');

  const historyRes = await authedFetch('/api/history', leadSession);
  assertStatus(historyRes.status, 200, 'GET /api/history');
  checks.push({
    step: 'soft_delete_and_restore',
    status: 'PASS',
    detail: `callId=${call.id} taskId=${task.id} restored`,
  });

  process.stdout.write(
    `${JSON.stringify({
      event: 'staging.smoke.completed',
      baseUrl: BASE_URL,
      timestamp: new Date().toISOString(),
      checksCount: checks.length,
      checks,
    })}\n`,
  );
}

main().catch((err: unknown) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
