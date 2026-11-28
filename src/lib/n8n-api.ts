/**
 * Client for the n8n Public REST API (self-hosted on your VPS).
 *
 * Contract verified against n8n@1.75.2 openapi.yml:
 *   base path  /api/v1
 *   auth       X-N8N-API-KEY header
 *   workflows  GET/POST /workflows, GET/PUT/DELETE /workflows/{id},
 *              POST /workflows/{id}/activate, POST /workflows/{id}/deactivate
 *   executions GET /executions?workflowId=&status=&limit=
 *
 * IMPORTANT: the workflow, node and settings schemas all use
 * `additionalProperties: false`. Sending a single unknown key (e.g. `active`,
 * `versionId`, `shared`, `pinData`) makes n8n reject the whole request with 400.
 * `sanitizeWorkflow` below strips everything the API does not accept, so a
 * workflow exported from the n8n editor can be pushed back without hand-editing.
 */
import { getSettings } from './secrets';

const TIMEOUT = Number(process.env.JOBER_N8N_TIMEOUT_MS || 30_000);

export type N8nNode = {
  id?: string;
  name: string;
  type: string;
  typeVersion: number;
  position: [number, number];
  parameters: Record<string, unknown>;
  credentials?: Record<string, unknown>;
  webhookId?: string;
  disabled?: boolean;
  notes?: string;
  notesInFlow?: boolean;
  executeOnce?: boolean;
  alwaysOutputData?: boolean;
  retryOnFail?: boolean;
  maxTries?: number;
  waitBetweenTries?: number;
  onError?: string;
};

export type N8nWorkflow = {
  id?: string;
  name: string;
  nodes: N8nNode[];
  connections: Record<string, unknown>;
  settings?: Record<string, unknown>;
  active?: boolean;
  createdAt?: string;
  updatedAt?: string;
  tags?: { id: string; name: string }[];
};

export type N8nExecution = {
  id: string;
  finished?: boolean;
  mode?: string;
  status?: string;
  startedAt?: string;
  stoppedAt?: string;
  workflowId?: string;
  retryOf?: string | null;
};

export class N8nApiError extends Error {
  status: number;
  hint: string;
  constructor(message: string, status: number, hint = '') {
    super(message);
    this.status = status;
    this.hint = hint;
  }
}

/* ------------------------------- configuration ----------------------------- */

export function n8nApiConfig() {
  const s = getSettings();
  const base = (s.n8nBaseUrl || '').trim().replace(/\/+$/, '');
  return { base, apiKey: s.n8nApiKey || '', configured: Boolean(base && s.n8nApiKey) };
}

/** Accepts a bare host, a host with a path, or a full /api/v1 URL. */
function apiUrl(base: string, path: string): string {
  const clean = base.replace(/\/+$/, '');
  const root = /\/api\/v1$/.test(clean) ? clean : `${clean}/api/v1`;
  return `${root}${path.startsWith('/') ? path : `/${path}`}`;
}

function hintFor(status: number, body: string): string {
  if (status === 401 || status === 403) {
    return 'The API key was rejected. In n8n go to Settings → n8n API → Create an API key, then paste it into Jober.';
  }
  if (status === 404) {
    return 'No n8n API at that address. Use the root URL of your instance (e.g. https://n8n.example.com) — not a webhook URL.';
  }
  if (status === 400) {
    return `n8n rejected the workflow payload. ${body.slice(0, 240)}`;
  }
  if (status >= 500) return 'n8n returned a server error. Check `docker compose logs n8n` on your VPS.';
  return body.slice(0, 240);
}

async function request<T>(path: string, init: RequestInit & { method?: string } = {}): Promise<T> {
  const { base, apiKey, configured } = n8nApiConfig();
  if (!configured) {
    throw new N8nApiError(
      'n8n API is not connected. Add your n8n URL and API key in Settings → n8n.',
      400,
      'n8n → Settings → n8n API → Create an API key.',
    );
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT);
  let res: Response;
  try {
    res = await fetch(apiUrl(base, path), {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-N8N-API-KEY': apiKey,
        ...(init.headers ?? {}),
      },
      signal: ctrl.signal,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new N8nApiError(
      `Could not reach n8n at ${base} (${msg}).`,
      0,
      'Check the URL is reachable from the Jober server, and that TLS is valid. Inside Docker use http://n8n:5678.',
    );
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text();
  if (!res.ok) throw new N8nApiError(`n8n HTTP ${res.status}`, res.status, hintFor(res.status, text));
  if (!text.trim()) return {} as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new N8nApiError('n8n returned a non-JSON response.', res.status, 'The URL may point at the n8n editor rather than the API.');
  }
}

/* -------------------------------- sanitiser -------------------------------- */

const WORKFLOW_KEYS = ['name', 'nodes', 'connections', 'settings', 'staticData'] as const;
const NODE_KEYS = [
  'id', 'name', 'webhookId', 'disabled', 'notesInFlow', 'notes', 'type', 'typeVersion',
  'executeOnce', 'alwaysOutputData', 'retryOnFail', 'maxTries', 'waitBetweenTries',
  'onError', 'position', 'parameters', 'credentials',
] as const;
const SETTINGS_KEYS = [
  'saveExecutionProgress', 'saveManualExecutions', 'saveDataErrorExecution',
  'saveDataSuccessExecution', 'executionTimeout', 'errorWorkflow', 'timezone', 'executionOrder',
] as const;

/** Strip every key the n8n public API refuses, so exports round-trip cleanly. */
export function sanitizeWorkflow(input: N8nWorkflow): {
  name: string;
  nodes: N8nNode[];
  connections: Record<string, unknown>;
  settings: Record<string, unknown>;
} {
  const nodes = (input.nodes ?? []).map((n) => {
    const out: Record<string, unknown> = {};
    for (const k of NODE_KEYS) {
      if ((n as Record<string, unknown>)[k] !== undefined) out[k] = (n as Record<string, unknown>)[k];
    }
    // `continueOnFail` is deprecated and rejected alongside onError — normalise it.
    const legacy = (n as Record<string, unknown>).continueOnFail;
    if (legacy === true && out.onError === undefined) out.onError = 'continueRegularOutput';
    if (!Array.isArray(out.position)) out.position = [0, 0];
    if (typeof out.typeVersion !== 'number') out.typeVersion = 1;
    if (out.parameters === undefined) out.parameters = {};
    return out as unknown as N8nNode;
  });

  const rawSettings = (input.settings ?? {}) as Record<string, unknown>;
  const settings: Record<string, unknown> = {};
  for (const k of SETTINGS_KEYS) if (rawSettings[k] !== undefined) settings[k] = rawSettings[k];
  if (settings.executionOrder === undefined) settings.executionOrder = 'v1';
  for (const k of ['saveDataErrorExecution', 'saveDataSuccessExecution']) {
    if (settings[k] !== undefined && settings[k] !== 'all' && settings[k] !== 'none') delete settings[k];
  }

  const out: Record<string, unknown> = {
    name: String(input.name ?? 'Jober automation').slice(0, 120),
    nodes,
    connections: input.connections ?? {},
    settings,
  };
  for (const k of WORKFLOW_KEYS) {
    if (k === 'staticData' && (input as Record<string, unknown>).staticData != null) {
      out.staticData = (input as Record<string, unknown>).staticData;
    }
  }
  return out as ReturnType<typeof sanitizeWorkflow>;
}

/* --------------------------------- calls ----------------------------------- */

export async function testConnection(): Promise<{
  ok: boolean;
  note: string;
  hint?: string;
  workflowCount?: number;
  activeCount?: number;
  baseUrl?: string;
}> {
  const { base, configured } = n8nApiConfig();
  if (!configured) {
    return {
      ok: false,
      note: 'Not connected yet.',
      hint: 'In n8n: Settings → n8n API → Create an API key. Paste it and your n8n URL below.',
    };
  }
  try {
    const list = await request<{ data?: N8nWorkflow[] }>('/workflows?limit=250');
    const rows = list.data ?? [];
    return {
      ok: true,
      note: `Connected to n8n. ${rows.length} workflow${rows.length === 1 ? '' : 's'} visible.`,
      workflowCount: rows.length,
      activeCount: rows.filter((w) => w.active).length,
      baseUrl: base,
    };
  } catch (e) {
    if (e instanceof N8nApiError) return { ok: false, note: e.message, hint: e.hint, baseUrl: base };
    return { ok: false, note: e instanceof Error ? e.message : String(e) };
  }
}

export async function listWorkflows(opts: { active?: boolean; name?: string; limit?: number } = {}): Promise<N8nWorkflow[]> {
  const q = new URLSearchParams();
  if (opts.active !== undefined) q.set('active', String(opts.active));
  if (opts.name) q.set('name', opts.name);
  q.set('limit', String(Math.min(250, opts.limit ?? 250)));
  const out = await request<{ data?: N8nWorkflow[] }>(`/workflows?${q}`);
  return out.data ?? [];
}

export async function getWorkflow(id: string): Promise<N8nWorkflow> {
  return request<N8nWorkflow>(`/workflows/${encodeURIComponent(id)}`);
}

export async function createWorkflow(wf: N8nWorkflow): Promise<N8nWorkflow> {
  return request<N8nWorkflow>('/workflows', { method: 'POST', body: JSON.stringify(sanitizeWorkflow(wf)) });
}

export async function updateWorkflow(id: string, wf: N8nWorkflow): Promise<N8nWorkflow> {
  return request<N8nWorkflow>(`/workflows/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(sanitizeWorkflow(wf)) });
}

export async function deleteWorkflow(id: string): Promise<void> {
  await request(`/workflows/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function setWorkflowActive(id: string, active: boolean): Promise<N8nWorkflow> {
  return request<N8nWorkflow>(`/workflows/${encodeURIComponent(id)}/${active ? 'activate' : 'deactivate'}`, { method: 'POST' });
}

export async function listExecutions(opts: { workflowId?: string; limit?: number; status?: 'error' | 'success' | 'waiting' } = {}): Promise<N8nExecution[]> {
  const q = new URLSearchParams();
  if (opts.workflowId) q.set('workflowId', opts.workflowId);
  if (opts.status) q.set('status', opts.status);
  q.set('limit', String(Math.min(100, opts.limit ?? 20)));
  const out = await request<{ data?: N8nExecution[] }>(`/executions?${q}`);
  return out.data ?? [];
}

/** Production webhook URL for a path on the configured instance. */
export function webhookUrlFor(path: string): string {
  const { base } = n8nApiConfig();
  const root = base.replace(/\/api\/v1\/?$/, '').replace(/\/+$/, '');
  return `${root}/webhook/${path.replace(/^\/+/, '')}`;
}

/** Deep link into the n8n editor for a workflow. */
export function editorUrlFor(id: string): string {
  const { base } = n8nApiConfig();
  const root = base.replace(/\/api\/v1\/?$/, '').replace(/\/+$/, '');
  return `${root}/workflow/${id}`;
}
