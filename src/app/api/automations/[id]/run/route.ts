import { NextRequest } from 'next/server';
import { getAutomation, updateAutomation, runUrlFor, joberSelfUrl } from '@/lib/automations';
import { getSettings } from '@/lib/secrets';
import { n8nApiConfig } from '@/lib/n8n-api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * POST = run the automation now.
 *
 * Two paths:
 *  1. Fire the n8n production webhook, so the run shows up in n8n's execution
 *     history exactly like a scheduled run. Requires the workflow to be active.
 *  2. `?direct=1` (or when n8n is not connected) runs the same actions inside
 *     Jober, so you can always test a recipe before deploying it.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const a = getAutomation(id);
  if (!a) return Response.json({ error: 'Automation not found.' }, { status: 404 });

  const direct = req.nextUrl.searchParams.get('direct') === '1';
  const url = runUrlFor(a);
  const base = joberSelfUrl();
  const secret = getSettings().n8nCallbackSecret;

  if (!direct && url && a.n8nWorkflowId && n8nApiConfig().configured) {
    if (!a.active) {
      return Response.json({
        error: 'This automation is paused, so its n8n webhook is not live. Activate it, or use "Test in Jober" to run it without n8n.',
        canRunDirect: true,
      }, { status: 400 });
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 280_000);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ automationId: a.id, triggeredBy: 'jober-ui', sentAt: new Date().toISOString() }),
        signal: ctrl.signal,
      });
      const text = await res.text();
      if (!res.ok) {
        const note = `n8n webhook returned ${res.status}. ${text.slice(0, 240)}`;
        updateAutomation(id, { lastError: note.slice(0, 500) });
        return Response.json({ error: note, canRunDirect: true }, { status: 502 });
      }
      let data: unknown = null;
      try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 500) }; }
      const summary = extractSummary(data) ?? 'n8n ran the workflow.';
      updateAutomation(id, { lastRunAt: new Date().toISOString(), lastResult: summary.slice(0, 1000), lastError: null, bumpRuns: true });
      return Response.json({ ok: true, via: 'n8n', summary, result: data, note: 'Ran through n8n — check Executions in n8n for the full trace.' });
    } catch (e) {
      const note = `Could not reach the n8n webhook: ${e instanceof Error ? e.message : String(e)}`;
      updateAutomation(id, { lastError: note.slice(0, 500) });
      return Response.json({ error: note, canRunDirect: true }, { status: 502 });
    } finally {
      clearTimeout(timer);
    }
  }

  // Direct path: run each step in order inside Jober.
  const summaries: string[] = [];
  const results: unknown[] = [];
  let failed = false;
  for (const step of a.config.steps) {
    try {
      const res = await fetch(`${base}/api/automation/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Jober-Secret': secret },
        body: JSON.stringify({ automationId: a.id, action: step, options: optionsFor(step, a.config) }),
      });
      const json = await res.json().catch(() => ({}));
      results.push(json);
      summaries.push(String(json.summary ?? `${step}: HTTP ${res.status}`));
      if (!res.ok) failed = true;
    } catch (e) {
      failed = true;
      summaries.push(`${step} failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  const summary = summaries.join('\n\n');
  updateAutomation(id, {
    lastRunAt: new Date().toISOString(),
    lastResult: summary.slice(0, 1000),
    lastError: failed ? summary.slice(0, 500) : null,
  });
  return Response.json({
    ok: !failed,
    via: 'jober',
    summary,
    results,
    note: 'Ran inside Jober (not through n8n). Deploy and activate to get scheduled runs and n8n execution history.',
  });
}

function extractSummary(data: unknown): string | null {
  if (!data) return null;
  if (typeof data === 'string') return data.slice(0, 800);
  if (Array.isArray(data)) {
    for (const item of data) {
      const s = extractSummary(item);
      if (s) return s;
    }
    return null;
  }
  if (typeof data === 'object') {
    const o = data as Record<string, unknown>;
    if (typeof o.summary === 'string') return o.summary;
    if (o.json) return extractSummary(o.json);
    if (o.body) return extractSummary(o.body);
    if (o.data) return extractSummary(o.data);
  }
  return null;
}

function optionsFor(action: string, c: ReturnType<typeof getAutomation> extends null ? never : NonNullable<ReturnType<typeof getAutomation>>['config']): Record<string, unknown> {
  switch (action) {
    case 'search_jobs': return { keywords: c.keywords, location: c.location, remoteOnly: c.remoteOnly, minScore: c.minScore };
    case 'prepare_applications': return { minScore: c.minScore, limit: c.prepareTop };
    case 'sync_gmail':
    case 'alert_interviews': return { days: c.lookbackDays };
    case 'sync_notion': return { direction: c.notionDirection };
    default: return {};
  }
}
