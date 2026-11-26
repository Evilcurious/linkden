import { getSettings } from './secrets';
import { listJobs, listApplications, updateJob, updateApplication, startRun, finishRun, addEvent } from './store';
import { STATUS_META, type Application, type Job } from './types';

const NOTION_VERSION = '2022-06-28';
const API = 'https://api.notion.com/v1';

async function notionFetch(path: string, init: RequestInit = {}): Promise<any> {
  const { notionToken } = getSettings();
  if (!notionToken) throw new Error('Notion token missing. Add it in Settings → Notion.');
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${notionToken}`,
      'Notion-Version': NOTION_VERSION,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    throw new Error(`Notion ${res.status}: ${data?.message || text.slice(0, 240)}`);
  }
  return data;
}

export function notionStatus() {
  const s = getSettings();
  return {
    enabled: s.notionEnabled,
    hasToken: Boolean(s.notionToken),
    databaseId: s.notionDatabaseId,
    parentPageId: s.notionParentPageId,
    autoSync: s.notionAutoSync,
    ready: s.notionEnabled && Boolean(s.notionToken) && Boolean(s.notionDatabaseId || s.notionParentPageId),
  };
}

export async function testNotion(): Promise<{ ok: boolean; note: string }> {
  try {
    const me = await notionFetch('/users/me');
    return { ok: true, note: `Connected as ${me.name || me.bot?.owner?.user?.name || 'integration'}.` };
  } catch (e) {
    return { ok: false, note: e instanceof Error ? e.message : String(e) };
  }
}

const JOB_PROPERTIES = {
  Title: { title: {} },
  Company: { rich_text: {} },
  Platform: { rich_text: {} },
  Location: { rich_text: {} },
  Remote: { checkbox: {} },
  'Match %': { number: { format: 'number' } },
  Salary: { rich_text: {} },
  Status: {
    select: {
      options: [
        { name: 'new', color: 'gray' },
        { name: 'shortlisted', color: 'yellow' },
        { name: 'applying', color: 'orange' },
        { name: 'applied', color: 'blue' },
        { name: 'skipped', color: 'default' },
        { name: 'closed', color: 'red' },
      ],
    },
  },
  'Application stage': {
    select: {
      options: Object.entries(STATUS_META).map(([key, m]) => ({
        name: m.label,
        color:
          m.group === 'won' ? 'green' : m.group === 'lost' ? 'red' : m.group === 'pipeline' ? 'blue' : 'gray',
      })),
    },
  },
  URL: { url: {} },
  'Apply URL': { url: {} },
  Tags: { multi_select: { options: [] } },
  'Posted at': { date: {} },
  'Discovered at': { date: {} },
  'Jober ID': { rich_text: {} },
};

/** Create the Jober jobs database inside the parent page the user shared. */
export async function provisionDatabase(): Promise<{ databaseId: string; note: string }> {
  const s = getSettings();
  if (s.notionDatabaseId) return { databaseId: s.notionDatabaseId, note: 'Using the database already configured.' };
  if (!s.notionParentPageId) throw new Error('Set a Notion parent page ID first (share the page with your integration).');
  const created = await notionFetch('/databases', {
    method: 'POST',
    body: JSON.stringify({
      parent: { type: 'page_id', page_id: s.notionParentPageId },
      icon: { type: 'emoji', emoji: '🏆' },
      title: [{ type: 'text', text: { content: 'Jober — Jobs & Applications' } }],
      properties: JOB_PROPERTIES,
    }),
  });
  const { patchSettings } = await import('./secrets');
  patchSettings({ notionDatabaseId: created.id });
  return { databaseId: created.id, note: 'Created the "Jober — Jobs & Applications" database in Notion.' };
}

function rt(text: string) {
  const clean = (text ?? '').slice(0, 1900);
  return clean ? [{ type: 'text', text: { content: clean } }] : [];
}

function jobProperties(job: Job, app?: Application) {
  const props: Record<string, unknown> = {
    Title: { title: rt(job.title) },
    Company: { rich_text: rt(job.company) },
    Platform: { rich_text: rt(job.platformName ?? '') },
    Location: { rich_text: rt(job.location ?? '') },
    Remote: { checkbox: Boolean(job.remote) },
    'Match %': { number: job.matchScore ?? null },
    Salary: { rich_text: rt(job.salaryText ?? '') },
    Status: { select: { name: job.status } },
    URL: { url: job.url || null },
    'Apply URL': { url: job.applyUrl || null },
    Tags: { multi_select: (job.tags ?? []).slice(0, 12).map((t) => ({ name: t.slice(0, 90).replace(/,/g, ' ') })) },
    'Jober ID': { rich_text: rt(job.id) },
    'Discovered at': { date: { start: toIso(job.discoveredAt) } },
  };
  if (job.postedAt) props['Posted at'] = { date: { start: toIso(job.postedAt) } };
  if (app) props['Application stage'] = { select: { name: STATUS_META[app.status].label } };
  return props;
}

function toIso(value: string): string {
  const d = new Date(value.includes('T') ? value : value.replace(' ', 'T') + 'Z');
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function jobBlocks(job: Job, app?: Application) {
  const blocks: Record<string, unknown>[] = [
    {
      object: 'block',
      type: 'callout',
      callout: {
        icon: { type: 'emoji', emoji: '' },
        rich_text: rt(
          `Match ${job.matchScore ?? '—'}%${app ? ` · Application stage: ${STATUS_META[app.status].label}` : ''}\n${(job.matchReasons ?? []).slice(0, 4).join('\n')}`,
        ),
        color: 'yellow_background',
      },
    },
  ];
  if (job.matchGaps?.length) {
    blocks.push({
      object: 'block',
      type: 'paragraph',
      paragraph: { rich_text: rt(`Gaps to address: ${job.matchGaps.join('; ')}`) },
    });
  }
  const desc = (job.description ?? '').slice(0, 1800);
  if (desc) {
    for (const chunk of desc.match(/[\s\S]{1,1800}/g) ?? []) {
      blocks.push({ object: 'block', type: 'paragraph', paragraph: { rich_text: rt(chunk) } });
    }
  }
  return blocks.slice(0, 40);
}

export async function syncJobsToNotion(opts: { limit?: number; onlyMatched?: boolean } = {}): Promise<{ synced: number; note: string }> {
  const s = getSettings();
  if (!s.notionEnabled) return { synced: 0, note: 'Notion sync is disabled in Settings.' };
  const runId = startRun('notion.sync');
  try {
    const { databaseId } = await provisionDatabase();
    const jobs = listJobs({ limit: opts.limit ?? 100, minScore: opts.onlyMatched ? 1 : undefined });
    const apps = listApplications({ limit: 500 });
    const byJob = new Map(apps.map((a) => [a.jobId, a]));
    let synced = 0;

    for (const job of jobs) {
      const app = byJob.get(job.id);
      const properties = jobProperties(job, app);
      try {
        if (job.notionPageId) {
          await notionFetch(`/pages/${job.notionPageId}`, { method: 'PATCH', body: JSON.stringify({ properties }) });
        } else {
          const found = await notionFetch(`/databases/${databaseId}/query`, {
            method: 'POST',
            body: JSON.stringify({ filter: { property: 'Jober ID', rich_text: { equals: job.id } }, page_size: 1 }),
          });
          const existing = found.results?.[0];
          if (existing) {
            await notionFetch(`/pages/${existing.id}`, { method: 'PATCH', body: JSON.stringify({ properties }) });
            updateJob(job.id, { notionPageId: existing.id });
          } else {
            const page = await notionFetch('/pages', {
              method: 'POST',
              body: JSON.stringify({
                parent: { database_id: databaseId },
                icon: { type: 'emoji', emoji: '💼' },
                properties,
                children: jobBlocks(job, app),
              }),
            });
            updateJob(job.id, { notionPageId: page.id });
          }
        }
        if (app) {
          updateApplication(app.id, { notionPageId: job.notionPageId ?? app.notionPageId });
          if (app.status !== 'draft') addEvent(app.id, 'notion', 'Synced to Notion', null, 'notion');
        }
        synced++;
      } catch (e) {
        // Keep going: one bad row shouldn't abort the whole sync.
        console.warn('[jober] notion row failed', job.id, e instanceof Error ? e.message : e);
      }
    }
    finishRun(runId, 'ok', `Synced ${synced}/${jobs.length} jobs to Notion`, synced);
    return { synced, note: `Synced ${synced} of ${jobs.length} jobs to the Notion database.` };
  } catch (e) {
    const note = e instanceof Error ? e.message : String(e);
    finishRun(runId, 'error', note, 0);
    return { synced: 0, note };
  }
}

/** One-way mirror: pull manual status edits made in Notion back into Jober. */
export async function pullStatusesFromNotion(): Promise<{ updated: number; note: string }> {
  const s = getSettings();
  if (!s.notionEnabled || !s.notionDatabaseId) return { updated: 0, note: 'Notion is not configured.' };
  const labelToStatus = new Map(Object.entries(STATUS_META).map(([k, v]) => [v.label, k]));
  let updated = 0;
  let cursor: string | undefined;
  try {
    do {
      const page = await notionFetch(`/databases/${s.notionDatabaseId}/query`, {
        method: 'POST',
        body: JSON.stringify({ page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) }),
      });
      for (const row of page.results ?? []) {
        const joberId = row.properties?.['Jober ID']?.rich_text?.[0]?.plain_text;
        const stage = row.properties?.['Application stage']?.select?.name;
        if (!joberId || !stage) continue;
        const status = labelToStatus.get(stage);
        if (!status) continue;
        const app = listApplications({ limit: 500 }).find((a) => a.jobId === joberId);
        if (app && app.status !== status) {
          updateApplication(app.id, { status: status as Application['status'] });
          addEvent(app.id, 'status', `Status set to ${STATUS_META[status as Application['status']].label} in Notion`, null, 'notion');
          updated++;
        }
      }
      cursor = page.has_more ? page.next_cursor : undefined;
    } while (cursor);
    return { updated, note: `${updated} application statuses pulled from Notion.` };
  } catch (e) {
    return { updated: 0, note: e instanceof Error ? e.message : String(e) };
  }
}
