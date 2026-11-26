import { ADAPTERS, filterJobs, httpGet, stripHtml, type AdapterContext, type RawJob, type SearchQuery } from './adapters';
import { DEMO_JOBS } from './demo';
import { completeJson, hasProvider } from '../ai/client';
import { listPlatforms, platformKey, getProfile, upsertJob, startRun, finishRun } from '../store';
import { getSettings } from '../secrets';
import { run as sqlRun } from '../db';
import type { Job, Profile, Platform } from '../types';
import { triggerN8n } from '../n8n';

export type PlatformOutcome = {
  platform: string;
  adapter: string;
  count: number;
  note: string;
  ok: boolean;
};

export type SearchOutcome = {
  jobs: Job[];
  /** Exactly the rows this pass created or refreshed — what the caller should score. */
  touchedIds: string[];
  outcomes: PlatformOutcome[];
  query: SearchQuery;
  usedDemo: boolean;
};

/* ------------------------- custom platform: AI read ------------------------ */

async function aiExtractFromPage(url: string, platformName: string, q: SearchQuery): Promise<RawJob[]> {
  if (!hasProvider()) return [];
  const res = await httpGet(url);
  if (!res.ok) return [];
  const text = stripHtml(await res.text()).slice(0, 24000);
  if (text.length < 200) return [];
  try {
    const out = await completeJson<{ jobs: RawJob[] }>({
      messages: [
        {
          role: 'system',
          content:
            'You extract job listings from raw web page text. Return ONLY JSON: {"jobs":[{"title","company","location","url","employmentType","salaryText","tags"}]}. ' +
            'Use absolute URLs when the page gives them; otherwise return the relative href exactly as written. Never invent jobs that are not in the text. If there are none, return {"jobs":[]}.',
        },
        { role: 'user', content: `Page: ${url}\nSite: ${platformName}\nLooking for: ${q.keywords}\n\n---\n${text}` },
      ],
      temperature: 0,
      maxTokens: 3000,
    });
    const origin = (() => { try { return new URL(url).origin; } catch { return ''; } })();
    return (out.jobs ?? [])
      .filter((j) => j.title && j.url)
      .map((j) => ({
        ...j,
        company: j.company || platformName,
        url: (() => { try { return new URL(j.url, origin).toString(); } catch { return j.url; } })(),
      }));
  } catch {
    return [];
  }
}

/* ------------------------------ one platform ------------------------------- */

async function searchPlatform(p: Platform, q: SearchQuery, settings: ReturnType<typeof getSettings>, touched: Set<string>): Promise<PlatformOutcome> {
  const ctx: AdapterContext = {
    apiKey: platformKey(p.id),
    config: p.config ?? {},
    platformUrl: p.url,
    platformName: p.name,
  };

  try {
    if (p.adapter === 'n8n') {
      if (!settings.n8nEnabled || !settings.n8nSearchWebhook) {
        throw new Error('n8n adapter selected but the search webhook is not configured (Settings → Automation).');
      }
      const result = await triggerN8n<{ jobs?: RawJob[] }>(settings.n8nSearchWebhook, {
        event: 'job.search',
        platform: { id: p.id, name: p.name, url: p.url, config: p.config },
        query: q,
        profile: getProfile()?.data ?? null,
      });
      const jobs = filterJobs(result?.jobs ?? [], q);
      persist(jobs, p, touched);
      return finish(p, jobs.length, `${jobs.length} listings returned by the n8n workflow`, true);
    }

    const adapter = ADAPTERS[p.adapter] ?? ADAPTERS.custom;
    const { jobs, note } = await adapter.run(q, ctx);

    let finalJobs = jobs;
    // Generic adapter found links but no descriptions -> let the model read the page.
    if (p.adapter === 'custom' && jobs.length === 0) {
      const extracted = await aiExtractFromPage(ctx.platformUrl, p.name, q);
      finalJobs = filterJobs(extracted, q);
    }
    persist(finalJobs, p, touched);
    return finish(p, finalJobs.length, note, true);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    sqlRun(`UPDATE platforms SET last_run_at=datetime('now'), last_error=? WHERE id=?`, message.slice(0, 500), p.id);
    return { platform: p.name, adapter: p.adapter, count: 0, note: message.slice(0, 300), ok: false };
  }
}

function persist(jobs: RawJob[], p: Platform, touched: Set<string>) {
  const profile = getProfile();
  for (const raw of jobs) {
    const saved = upsertJob({
      profileId: profile?.id ?? null,
      platformId: p.id,
      platformName: p.name,
      externalId: raw.externalId,
      title: raw.title,
      company: raw.company,
      companyLogo: raw.companyLogo,
      location: raw.location,
      remote: raw.remote ?? false,
      employmentType: raw.employmentType,
      salaryMin: raw.salaryMin,
      salaryMax: raw.salaryMax,
      currency: raw.currency,
      salaryText: raw.salaryText,
      description: raw.description,
      url: raw.url,
      applyUrl: raw.applyUrl ?? raw.url,
      tags: raw.tags ?? [],
      postedAt: raw.postedAt,
      raw,
    } as Parameters<typeof upsertJob>[0]);
    touched.add(saved.id);
  }
}

function finish(p: Platform, count: number, note: string, ok: boolean): PlatformOutcome {
  sqlRun(
    `UPDATE platforms SET last_run_at=datetime('now'), last_count=?, last_error=NULL WHERE id=?`,
    count,
    p.id,
  );
  return { platform: p.name, adapter: p.adapter, count, note, ok };
}

/* --------------------------------- search ---------------------------------- */

export function queryFromProfile(profile: Profile | undefined, override?: Partial<SearchQuery>): SearchQuery {
  const d = profile?.data;
  const keywords =
    override?.keywords ||
    (d?.targetRoles?.length ? d.targetRoles.slice(0, 3).join(' ') : '') ||
    d?.headline ||
    (d?.skills?.length ? d.skills.slice(0, 4).join(' ') : '') ||
    'software engineer';
  const location = override?.location ?? (d?.preferredLocations?.length ? d.preferredLocations[0] : undefined);
  return {
    keywords,
    location,
    remoteOnly: override?.remoteOnly ?? (d?.remotePreference === 'remote'),
    limit: override?.limit ?? 25,
    postedWithinDays: override?.postedWithinDays,
  };
}

export async function searchJobs(opts: {
  query?: Partial<SearchQuery>;
  platformIds?: string[];
  profileId?: string;
} = {}): Promise<SearchOutcome> {
  const settings = getSettings();
  const profile = getProfile(opts.profileId);
  const q = queryFromProfile(profile, { ...opts.query, limit: opts.query?.limit ?? settings.searchMaxResults });
  const runId = startRun('job.search');

  let platforms = listPlatforms(true);
  if (opts.platformIds?.length) platforms = platforms.filter((p) => opts.platformIds!.includes(p.id));

  const outcomes: PlatformOutcome[] = [];
  const touched = new Set<string>();
  let usedDemo = false;

  if (!platforms.length) {
    outcomes.push({ platform: '—', adapter: 'none', count: 0, note: 'No enabled job platforms. Add them in Settings → Job platforms.', ok: false });
  }

  // Run adapters concurrently, but cap parallelism so we stay polite to public APIs.
  const CONCURRENCY = 4;
  for (let i = 0; i < platforms.length; i += CONCURRENCY) {
    const batch = platforms.slice(i, i + CONCURRENCY);
    const results = await Promise.all(batch.map((p) => searchPlatform(p, q, settings, touched)));
    outcomes.push(...results);
  }

  let total = outcomes.reduce((sum, o) => sum + o.count, 0);

  if (total === 0 && settings.demoMode) {
    usedDemo = true;
    const demoPlatform = platforms[0];
    const filtered = filterJobs(DEMO_JOBS, { ...q, keywords: q.keywords, remoteOnly: false });
    const list = filtered.length ? filtered : DEMO_JOBS;
    for (const raw of list) {
      const saved = upsertJob({
        profileId: profile?.id ?? null,
        platformId: demoPlatform?.id ?? null,
        platformName: `${raw.company} (sample)`,
        externalId: raw.externalId,
        title: raw.title,
        company: raw.company,
        location: raw.location,
        remote: raw.remote,
        employmentType: raw.employmentType,
        salaryMin: raw.salaryMin,
        salaryMax: raw.salaryMax,
        currency: raw.currency,
        salaryText: raw.salaryText,
        description: raw.description,
        url: raw.url,
        applyUrl: raw.applyUrl,
        tags: raw.tags,
        postedAt: raw.postedAt,
        demo: true,
      });
      touched.add(saved.id);
    }
    total = list.length;
    outcomes.push({ platform: 'Sample board', adapter: 'demo', count: list.length, note: 'Demo mode: loaded sample listings so you can try the full flow.', ok: true });
  }

  const { getJob } = require('../store') as typeof import('../store');
  const jobs = [...touched]
    .map((jid) => getJob(jid))
    .filter((j): j is Job => Boolean(j))
    .sort((a, b) => (b.matchScore ?? -1) - (a.matchScore ?? -1));
  finishRun(runId, outcomes.some((o) => o.ok) ? 'ok' : 'error', `${total} listings across ${platforms.length} platforms`, total);
  return { jobs, touchedIds: [...touched], outcomes, query: q, usedDemo };
}

/** Fetch a full job description on demand (generic adapters often only give links). */
export async function hydrateJobDescription(job: Job): Promise<string> {
  if (job.description && job.description.length > 400) return job.description;
  try {
    const res = await httpGet(job.url);
    if (!res.ok) return job.description ?? '';
    const text = stripHtml(await res.text()).slice(0, 16000);
    if (text.length > 200) {
      sqlRun('UPDATE jobs SET description=? WHERE id=?', text, job.id);
      return text;
    }
  } catch {
    /* offline / blocked — keep what we have */
  }
  return job.description ?? '';
}
