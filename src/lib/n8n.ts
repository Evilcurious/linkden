import { getSettings } from './secrets';
import { get, run } from './db';
import { getApplication, updateApplication, addEvent, updateJob, getJob } from './store';
import type { ApplicationStatus } from './types';

const N8N_TIMEOUT = Number(process.env.JOBER_N8N_TIMEOUT_MS || 90_000);

export async function triggerN8n<T = Record<string, unknown>>(webhookUrl: string, payload: Record<string, unknown>): Promise<T> {
  if (!webhookUrl) throw new Error('n8n webhook URL is empty');
  const settings = getSettings();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), N8N_TIMEOUT);
  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Jober-Secret': settings.n8nCallbackSecret,
      },
      body: JSON.stringify({ ...payload, callbackSecret: settings.n8nCallbackSecret, sentAt: new Date().toISOString() }),
      signal: ctrl.signal,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`n8n HTTP ${res.status}: ${text.slice(0, 300)}`);
    if (!text.trim()) return {} as T;
    try {
      return JSON.parse(text) as T;
    } catch {
      return { raw: text } as unknown as T;
    }
  } finally {
    clearTimeout(timer);
  }
}

export function n8nStatus() {
  const s = getSettings();
  return {
    enabled: s.n8nEnabled,
    baseUrl: s.n8nBaseUrl,
    webhooks: {
      search: Boolean(s.n8nSearchWebhook),
      apply: Boolean(s.n8nApplyWebhook),
      gmail: Boolean(s.n8nGmailWebhook),
      notion: Boolean(s.n8nNotionWebhook),
    },
    ready: s.n8nEnabled && Boolean(s.n8nSearchWebhook || s.n8nApplyWebhook),
  };
}

/** Fire-and-report helper: never let an automation failure break the main flow. */
export async function dispatch(event: string, payload: Record<string, unknown>): Promise<{ sent: boolean; note: string; data?: unknown }> {
  const s = getSettings();
  if (!s.n8nEnabled) return { sent: false, note: 'n8n automation is disabled in Settings.' };
  const map: Record<string, string> = {
    'job.search': s.n8nSearchWebhook,
    'application.apply': s.n8nApplyWebhook,
    'gmail.sync': s.n8nGmailWebhook,
    'notion.sync': s.n8nNotionWebhook,
  };
  const url = map[event];
  if (!url) return { sent: false, note: `No n8n webhook configured for "${event}".` };
  try {
    const data = await triggerN8n(url, { event, ...payload });
    return { sent: true, note: `n8n workflow "${event}" triggered.`, data };
  } catch (e) {
    return { sent: false, note: e instanceof Error ? e.message : String(e) };
  }
}

/* ------------------------- inbound callback from n8n ----------------------- */

export type N8nCallback = {
  secret?: string;
  event: string;
  applicationId?: string;
  jobId?: string;
  status?: ApplicationStatus;
  executionId?: string;
  applyUrl?: string;
  filledFields?: number;
  screenshotUrl?: string;
  sessionId?: string;
  liveUrl?: string;
  missed?: string[];
  message?: string;
  jobs?: unknown[];
};

export function handleCallback(body: N8nCallback): { ok: boolean; note: string } {
  const s = getSettings();
  if (!body.secret || body.secret !== s.n8nCallbackSecret) {
    return { ok: false, note: 'Invalid callback secret.' };
  }

  if (body.applicationId) {
    const app = getApplication(body.applicationId);
    if (!app) return { ok: false, note: `Unknown application ${body.applicationId}` };
    const patch: Parameters<typeof updateApplication>[1] = {};
    if (body.status) patch.status = body.status;
    if (body.executionId) patch.n8nExecutionId = body.executionId;
    if (body.status === 'applied') {
      patch.appliedAt = new Date().toISOString();
      patch.submittedVia = 'n8n';
    }
    if (body.filledFields) patch.autofillFills = body.filledFields;
    if (body.sessionId) patch.browserSessionId = body.sessionId;
    if (body.liveUrl) patch.browserLiveUrl = body.liveUrl;
    if (body.screenshotUrl) patch.browserScreenshot = body.screenshotUrl;
    updateApplication(app.id, patch);
    addEvent(
      app.id,
      body.status === 'applied' ? 'submitted' : 'n8n',
      body.message || (body.status ? `n8n reported: ${body.status}` : 'n8n workflow update'),
      [
        body.liveUrl ? `Live review browser: ${body.liveUrl}` : '',
        body.screenshotUrl ? `Screenshot: ${body.screenshotUrl}` : '',
        body.missed?.length ? `Not matched: ${body.missed.slice(0, 10).join(', ')}` : '',
      ].filter(Boolean).join('\n') || null,
      'n8n',
    );
    if (body.status === 'applied' && app.jobId) updateJob(app.jobId, { status: 'applied' });
    if (body.applyUrl && app.jobId) updateJob(app.jobId, { applyUrl: body.applyUrl });
    return { ok: true, note: `Application ${app.id} updated.` };
  }

  if (body.jobId) {
    const job = getJob(body.jobId);
    if (!job) return { ok: false, note: `Unknown job ${body.jobId}` };
    updateJob(job.id, { applyUrl: body.applyUrl ?? job.applyUrl });
    return { ok: true, note: `Job ${job.id} updated.` };
  }

  if (body.event === 'heartbeat') return { ok: true, note: 'Heartbeat received.' };
  return { ok: false, note: 'Callback needs an applicationId or jobId.' };
}

export function callbackUrlFor(baseUrl: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/api/n8n/callback`;
}

export function lastCallbackAt(): string | null {
  const row = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', 'lastN8nCallbackAt');
  return row?.value ? JSON.parse(row.value) : null;
}

export function markCallback() {
  run(
    `INSERT INTO settings (key,value) VALUES ('lastN8nCallbackAt', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    JSON.stringify(new Date().toISOString()),
  );
}
