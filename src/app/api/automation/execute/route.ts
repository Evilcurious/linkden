import { NextRequest } from 'next/server';
import { getSettings } from '@/lib/secrets';
import { searchJobs } from '@/lib/jobs/search';
import { scoreJobs } from '@/lib/ai/match';
import { tailorCv, generateAnswers } from '@/lib/ai/cv';
import { syncGmail, gmailStatus } from '@/lib/gmail';
import { syncJobsToNotion, pullStatusesFromNotion, notionStatus } from '@/lib/notion';
import { buildStats } from '@/lib/stats';
import { listJobs, listApplications, createApplication, getJob, startRun, finishRun } from '@/lib/store';
import { getAutomation, updateAutomation, type ActionKind } from '@/lib/automations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * The single endpoint every generated n8n workflow calls.
 *
 * Authenticated with the shared n8n secret (header or body), so it works from a
 * scheduled n8n node without any n8n credential being created. Each action does
 * the whole job server-side and returns a human-readable `summary` plus a
 * `changed` count, which the workflow's optional notify node uses directly.
 */

type Result = { ok: boolean; action: string; summary: string; changed: number; data: Record<string, unknown> };

function authorised(req: NextRequest, body: Record<string, unknown>): boolean {
  const expected = getSettings().n8nCallbackSecret;
  if (!expected) return false;
  const supplied = req.headers.get('x-jober-secret') || String(body.secret ?? '');
  return supplied === expected;
}

const ok = (action: string, summary: string, changed: number, data: Record<string, unknown> = {}): Result =>
  ({ ok: true, action, summary, changed, data });

async function runAction(action: ActionKind, options: Record<string, unknown>, joberBase: string): Promise<Result> {
  const num = (v: unknown, d: number) => (Number.isFinite(Number(v)) ? Number(v) : d);

  switch (action) {
    case 'search_jobs': {
      const minScore = num(options.minScore, 0);
      const outcome = await searchJobs({
        query: {
          keywords: String(options.keywords ?? '') || undefined,
          location: String(options.location ?? '') || undefined,
          remoteOnly: Boolean(options.remoteOnly),
        },
      });
      if (outcome.touchedIds.length) {
        await scoreJobs({ jobIds: outcome.touchedIds.slice(0, 40), force: true });
      }
      const ranked = listJobs({ limit: 400 })
        .filter((j) => outcome.touchedIds.includes(j.id))
        .sort((a, b) => (b.matchScore ?? -1) - (a.matchScore ?? -1));
      const strong = ranked.filter((j) => (j.matchScore ?? 0) >= minScore);
      const responded = outcome.outcomes.filter((o) => o.ok).length;
      const top = strong.slice(0, 5);
      const lines = top.map((j) => `• ${j.matchScore ?? 0}% — ${j.title} at ${j.company}`);
      const summary = strong.length
        ? `${strong.length} job${strong.length === 1 ? '' : 's'} at ${minScore}%+ from ${responded}/${outcome.outcomes.length} platforms.\n${lines.join('\n')}`
        : `No new jobs at ${minScore}%+ (${ranked.length} found, ${responded}/${outcome.outcomes.length} platforms responded).`;
      return ok(action, summary, strong.length, {
        found: ranked.length,
        qualified: strong.length,
        platformsResponded: responded,
        usedDemoData: outcome.usedDemo,
        top: top.map((j) => ({ id: j.id, title: j.title, company: j.company, score: j.matchScore, url: j.url })),
        jobIds: strong.map((j) => j.id),
      });
    }

    case 'prepare_applications': {
      const minScore = num(options.minScore, 80);
      const limit = Math.max(1, Math.min(10, num(options.limit, 3)));
      const existing = new Set(listApplications({ limit: 500 }).map((a) => a.jobId));
      const candidates = listJobs({ limit: 300, minScore })
        .filter((j) => !existing.has(j.id) && j.status !== 'applied' && j.status !== 'skipped')
        .sort((a, b) => (b.matchScore ?? -1) - (a.matchScore ?? -1))
        .slice(0, limit);

      if (!candidates.length) {
        return ok(action, `Nothing new to draft — every job at ${minScore}%+ already has an application.`, 0, { prepared: 0 });
      }
      const prepared: { title: string; company: string; score: number }[] = [];
      const errors: string[] = [];
      for (const job of candidates) {
        try {
          const { cv, coverLetter } = await tailorCv({ jobId: job.id });
          const answers = await generateAnswers({ jobId: job.id, coverLetter });
          createApplication({ jobId: job.id, profileId: cv.profileId, cvId: cv.id, coverLetter, answers, status: 'draft' });
          prepared.push({ title: job.title, company: job.company, score: job.matchScore ?? 0 });
        } catch (e) {
          errors.push(`${job.company}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      const summary = prepared.length
        ? `${prepared.length} application${prepared.length === 1 ? '' : 's'} drafted and waiting for your review:\n${prepared.map((p) => `• ${p.score}% — ${p.title} at ${p.company}`).join('\n')}${errors.length ? `\n${errors.length} failed.` : ''}`
        : `Could not draft anything. ${errors.join('; ').slice(0, 300)}`;
      return ok(action, summary, prepared.length, { prepared: prepared.length, errors, items: prepared });
    }

    case 'sync_gmail': {
      const days = num(options.days, 14);
      if (!gmailStatus().enabled) {
        return ok(action, 'Gmail is not connected. Set it up in Settings → Gmail, then this step will update your stages automatically.', 0, { configured: false });
      }
      const res = await syncGmail({ days });
      const summary = res.updated
        ? `${res.updated} application${res.updated === 1 ? '' : 's'} moved to a new stage from ${res.relevant} employer email${res.relevant === 1 ? '' : 's'}.\n${res.notes.slice(0, 6).join('\n')}`
        : `No stage changes (${res.fetched} messages read, ${res.relevant} from employers).`;
      return ok(action, summary, res.updated, { fetched: res.fetched, relevant: res.relevant, updated: res.updated, notes: res.notes });
    }

    case 'alert_interviews': {
      const days = num(options.days, 14);
      if (!gmailStatus().enabled) {
        return ok(action, 'Gmail is not connected, so there is nothing to check. Set it up in Settings → Gmail.', 0, { configured: false });
      }
      const res = await syncGmail({ days });
      const good = res.messages.filter((m) => m.classification === 'interview' || m.classification === 'offer');
      if (!good.length) return ok(action, 'No new interview invitations or offers.', 0, { found: 0 });
      const summary = `${good.length} piece${good.length === 1 ? '' : 's'} of good news:\n${good.slice(0, 6).map((m) => `• ${m.classification === 'offer' ? 'OFFER' : 'Interview'} — ${m.subject}`).join('\n')}`;
      return ok(action, summary, good.length, {
        found: good.length,
        items: good.map((m) => ({ subject: m.subject, classification: m.classification, from: m.fromAddr })),
      });
    }

    case 'sync_notion': {
      const direction = String(options.direction ?? 'both');
      if (!notionStatus().enabled) {
        // A silent no-op would look like success. Say plainly that it is off.
        return ok(action, 'Notion sync is switched off. Enable it in Settings → Notion, then this step will mirror your jobs.', 0, { configured: false });
      }
      const pushed = direction === 'pull' ? { synced: 0, note: 'skipped' } : await syncJobsToNotion({ limit: 100 });
      const pulled = direction === 'push' ? { updated: 0, note: 'skipped' } : await pullStatusesFromNotion();
      const changed = pushed.synced + pulled.updated;
      const problems = [pushed.note, pulled.note].filter((n) => /error|failed|not configured|invalid|unauthor/i.test(n));
      const summary = changed
        ? `Notion in sync — ${pushed.synced} row${pushed.synced === 1 ? '' : 's'} pushed, ${pulled.updated} stage${pulled.updated === 1 ? '' : 's'} pulled back.`
        : problems.length
          ? `Nothing synced. ${problems.join(' ')}`
          : 'Notion already up to date.';
      return ok(action, summary, changed, { pushed: pushed.synced, pulled: pulled.updated, notes: [pushed.note, pulled.note] });
    }

    case 'pipeline_digest': {
      const s = buildStats();
      const summary = [
        `Pipeline: ${s.applications} applications · ${s.applied} submitted · ${s.inProgress} in progress`,
        `Interviews ${s.interviews} · Offers ${s.offers} · Rejected ${s.rejected}`,
        `Response rate ${s.responseRate}% · Interview rate ${s.interviewRate}% · Avg match ${s.avgMatch}%`,
        `${s.jobsFound} jobs discovered, ${s.jobsMatched} scored.`,
      ].join('\n');
      return ok(action, summary, s.applications, { stats: s });
    }

    case 'prefill_ready': {
      const browserUrl = (process.env.JOBER_BROWSER_URL || '').replace(/\/+$/, '');
      if (!browserUrl) {
        return ok(action, 'Remote browser is not configured (JOBER_BROWSER_URL). Use the bookmarklet or Chrome extension instead.', 0, { configured: false });
      }
      const ready = listApplications({ status: 'ready', limit: 5 });
      if (!ready.length) return ok(action, 'No approved applications waiting to be filled.', 0, { filled: 0 });
      const done: string[] = [];
      const errors: string[] = [];
      for (const app of ready) {
        const job = getJob(app.jobId);
        if (!job) continue;
        try {
          const res = await fetch(`${browserUrl}/session`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              applicationId: app.id,
              applyUrl: job.applyUrl || job.url,
              payloadUrl: `${joberBase}/api/autofill/${app.autofillToken}/payload`,
              callbackUrl: `${joberBase}/api/n8n/callback`,
              secret: getSettings().n8nCallbackSecret,
            }),
          });
          const json = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
          done.push(`${job.company}: ${json.filled ?? 0} fields — ${json.liveUrl ?? ''}`);
        } catch (e) {
          errors.push(`${job.company}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      const summary = done.length
        ? `${done.length} form${done.length === 1 ? '' : 's'} prefilled for your review:\n${done.join('\n')}`
        : `Nothing filled. ${errors.join('; ').slice(0, 300)}`;
      return ok(action, summary, done.length, { filled: done.length, errors, items: done });
    }

    default:
      return { ok: false, action: String(action), summary: `Unknown action "${action}".`, changed: 0, data: {} };
  }
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (!authorised(req, body)) {
    return Response.json({ ok: false, summary: 'Invalid or missing Jober shared secret.', changed: 0 }, { status: 401 });
  }

  const action = String(body.action ?? '') as ActionKind;
  const options = (body.options ?? {}) as Record<string, unknown>;
  const automationId = body.automationId ? String(body.automationId) : null;
  const origin = req.nextUrl.origin;
  const base = (getSettings().publicBaseUrl || process.env.JOBER_INTERNAL_URL || process.env.JOBER_PUBLIC_URL || origin).replace(/\/+$/, '');

  let result: Result;
  try {
    result = await runAction(action, options, base);
  } catch (e) {
    result = {
      ok: false,
      action,
      summary: `${action} failed: ${e instanceof Error ? e.message : String(e)}`.slice(0, 500),
      changed: 0,
      data: {},
    };
  }

  if (automationId && getAutomation(automationId)) {
    updateAutomation(automationId, {
      lastRunAt: new Date().toISOString(),
      lastResult: result.summary.slice(0, 1000),
      lastError: result.ok ? null : result.summary.slice(0, 500),
      bumpRuns: true,
    });
  }
  const runId = startRun(`automation.${action}`);
  finishRun(runId, result.ok ? 'ok' : 'error', result.summary.slice(0, 400), result.changed);

  return Response.json(result, { status: result.ok ? 200 : 500 });
}

export async function GET() {
  return Response.json({
    endpoint: '/api/automation/execute',
    auth: 'X-Jober-Secret header (Settings → n8n → shared secret)',
    actions: ['search_jobs', 'prepare_applications', 'sync_gmail', 'alert_interviews', 'sync_notion', 'pipeline_digest', 'prefill_ready'],
    returns: '{ ok, action, summary, changed, data }',
  });
}
