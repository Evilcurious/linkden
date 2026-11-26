export type RawJob = {
  externalId?: string;
  title: string;
  company: string;
  companyLogo?: string;
  location?: string;
  remote?: boolean;
  employmentType?: string;
  salaryMin?: number;
  salaryMax?: number;
  currency?: string;
  salaryText?: string;
  description?: string;
  url: string;
  applyUrl?: string;
  tags?: string[];
  postedAt?: string;
};

export type AdapterResult = { jobs: RawJob[]; note: string };

export type SearchQuery = {
  keywords: string;
  location?: string;
  remoteOnly?: boolean;
  limit?: number;
  postedWithinDays?: number;
};

export type AdapterContext = {
  apiKey?: string;
  config: Record<string, unknown>;
  platformUrl: string;
  platformName: string;
};

const UA = 'Mozilla/5.0 (compatible; Jober/1.0; +https://jober.app)';
const FETCH_TIMEOUT = Number(process.env.JOBER_FETCH_TIMEOUT_MS || 25_000);

export async function httpGet(url: string, headers: Record<string, string> = {}): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT);
  try {
    return await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json, text/html;q=0.9, */*;q=0.8', ...headers },
      signal: ctrl.signal,
      redirect: 'follow',
    });
  } finally {
    clearTimeout(timer);
  }
}

export function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function num(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const m = v.replace(/[, ]/g, '').match(/\d+(\.\d+)?/);
    if (m) return Number(m[0]);
  }
  return undefined;
}

function parseSalary(text: string | undefined): { min?: number; max?: number; currency?: string } {
  if (!text) return {};
  const currency = /\$|USD/.test(text) ? 'USD' : /€|EUR/.test(text) ? 'EUR' : /£|GBP/.test(text) ? 'GBP' : /PKR|Rs\.?/.test(text) ? 'PKR' : undefined;
  const parts = text.match(/(\d[\d,.]*)\s*k?/gi) ?? [];
  const values = parts
    .map((p) => {
      const n = num(p);
      if (n === undefined) return undefined;
      return /k/i.test(p) ? n * 1000 : n;
    })
    .filter((n): n is number => n !== undefined && n > 100);
  if (!values.length) return { currency };
  return { min: Math.min(...values), max: Math.max(...values), currency };
}

function matchesKeywords(job: RawJob, q: SearchQuery): boolean {
  const terms = q.keywords.toLowerCase().split(/[\s,]+/).filter((t) => t.length > 2);
  if (!terms.length) return true;
  const haystack = `${job.title} ${(job.tags ?? []).join(' ')} ${job.description ?? ''}`.toLowerCase();
  const titleHay = `${job.title} ${(job.tags ?? []).join(' ')}`.toLowerCase();
  // A job qualifies if any term hits the title/tags, or >=2 terms hit the body.
  if (terms.some((t) => titleHay.includes(t))) return true;
  return terms.filter((t) => haystack.includes(t)).length >= Math.min(2, terms.length);
}

function withinDays(iso: string | undefined, days?: number): boolean {
  if (!days || !iso) return true;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return true;
  return Date.now() - t <= days * 86_400_000;
}

export function filterJobs(jobs: RawJob[], q: SearchQuery): RawJob[] {
  return jobs
    .filter((j) => j.title && j.url)
    .filter((j) => matchesKeywords(j, q))
    .filter((j) => (q.remoteOnly ? j.remote !== false : true))
    .filter((j) => withinDays(j.postedAt, q.postedWithinDays))
    .slice(0, q.limit ?? 25);
}

/* ============================ Built-in adapters ============================ */

async function remotive(q: SearchQuery): Promise<AdapterResult> {
  const url = `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(q.keywords)}&limit=${Math.min(100, (q.limit ?? 25) * 3)}`;
  const res = await httpGet(url);
  if (!res.ok) throw new Error(`Remotive HTTP ${res.status}`);
  const data = await res.json();
  const jobs: RawJob[] = (data.jobs ?? []).map((j: Record<string, any>) => {
    const sal = parseSalary(j.salary);
    return {
      externalId: String(j.id),
      title: j.title,
      company: j.company_name,
      companyLogo: j.company_logo,
      location: j.candidate_required_location || 'Remote',
      remote: true,
      employmentType: j.job_type,
      salaryMin: sal.min,
      salaryMax: sal.max,
      currency: sal.currency,
      salaryText: j.salary || undefined,
      description: stripHtml(j.description ?? '').slice(0, 12000),
      url: j.url,
      applyUrl: j.url,
      tags: j.tags ?? [],
      postedAt: j.publication_date,
    };
  });
  return { jobs: filterJobs(jobs, q), note: `${data['job-count'] ?? jobs.length} listings from Remotive` };
}

async function arbeitnow(q: SearchQuery): Promise<AdapterResult> {
  const collected: RawJob[] = [];
  for (let page = 1; page <= 3; page++) {
    const res = await httpGet(`https://www.arbeitnow.com/api/job-board-api?page=${page}`);
    if (!res.ok) throw new Error(`Arbeitnow HTTP ${res.status}`);
    const data = await res.json();
    const batch: RawJob[] = (data.data ?? []).map((j: Record<string, any>) => ({
      externalId: j.slug,
      title: j.title,
      company: j.company_name,
      location: j.location,
      remote: Boolean(j.remote),
      employmentType: (j.job_types ?? []).join(', ') || undefined,
      description: stripHtml(j.description ?? '').slice(0, 12000),
      url: j.url,
      applyUrl: j.url,
      tags: [...(j.tags ?? []), ...(j.job_types ?? [])],
      postedAt: j.created_at ? new Date(Number(j.created_at) * 1000).toISOString() : undefined,
    }));
    collected.push(...batch);
    if (!data.links?.next) break;
  }
  return { jobs: filterJobs(collected, q), note: `${collected.length} listings scanned on Arbeitnow` };
}

async function remoteok(q: SearchQuery): Promise<AdapterResult> {
  const res = await httpGet('https://remoteok.com/api');
  if (!res.ok) throw new Error(`RemoteOK HTTP ${res.status}`);
  const data = await res.json();
  const jobs: RawJob[] = (Array.isArray(data) ? data : [])
    .filter((j: Record<string, any>) => j && j.position && j.id)
    .map((j: Record<string, any>) => ({
      externalId: String(j.id),
      title: j.position,
      company: j.company,
      companyLogo: j.company_logo,
      location: j.location || 'Remote',
      remote: true,
      salaryMin: num(j.salary_min),
      salaryMax: num(j.salary_max),
      currency: num(j.salary_min) ? 'USD' : undefined,
      salaryText: j.salary_min ? `$${j.salary_min} – $${j.salary_max}` : undefined,
      description: stripHtml(j.description ?? '').slice(0, 12000),
      url: j.url || `https://remoteok.com/remote-jobs/${j.id}`,
      applyUrl: j.apply_url || j.url,
      tags: j.tags ?? [],
      postedAt: j.date,
    }));
  return { jobs: filterJobs(jobs, q), note: `${jobs.length} listings from RemoteOK` };
}

async function himalayas(q: SearchQuery): Promise<AdapterResult> {
  const limit = Math.min(50, (q.limit ?? 25) * 2);
  const res = await httpGet(`https://himalayas.app/jobs/api?limit=${limit}`);
  if (!res.ok) throw new Error(`Himalayas HTTP ${res.status}`);
  const data = await res.json();
  const jobs: RawJob[] = (data.jobs ?? []).map((j: Record<string, any>) => ({
    externalId: j.guid || String(j.id ?? j.title),
    title: j.title,
    company: j.companyName,
    companyLogo: j.companyLogo,
    location: (j.locationRestrictions ?? []).join(', ') || 'Remote',
    remote: true,
    employmentType: j.employmentType,
    salaryMin: num(j.minSalary),
    salaryMax: num(j.maxSalary),
    currency: j.currency,
    salaryText: j.minSalary ? `${j.currency ?? 'USD'} ${j.minSalary} – ${j.maxSalary}` : undefined,
    description: stripHtml(j.description ?? j.excerpt ?? '').slice(0, 12000),
    url: j.applicationLink || `https://himalayas.app/jobs/${j.guid ?? ''}`,
    applyUrl: j.applicationLink,
    tags: j.categories ?? [],
    postedAt: j.pubDate ? new Date(Number(j.pubDate) * 1000).toISOString() : undefined,
  }));
  return { jobs: filterJobs(jobs, q), note: `${jobs.length} listings from Himalayas` };
}

async function jobicy(q: SearchQuery, ctx: AdapterContext): Promise<AdapterResult> {
  const params = new URLSearchParams({ count: String(Math.min(50, (q.limit ?? 25) * 2)) });
  if (ctx.config.geo) params.set('geo', String(ctx.config.geo));
  if (ctx.config.industry) params.set('industry', String(ctx.config.industry));
  const res = await httpGet(`https://jobicy.com/api/v2/remote-jobs?${params}`);
  if (!res.ok) throw new Error(`Jobicy HTTP ${res.status}`);
  const data = await res.json();
  const jobs: RawJob[] = (data.jobs ?? []).map((j: Record<string, any>) => ({
    externalId: String(j.id),
    title: j.jobTitle,
    company: j.companyName,
    companyLogo: j.companyLogo,
    location: j.jobGeo || 'Remote',
    remote: true,
    employmentType: (Array.isArray(j.jobType) ? j.jobType.join(', ') : j.jobType) || undefined,
    salaryMin: num(j.annualSalaryMin),
    salaryMax: num(j.annualSalaryMax),
    currency: j.salaryCurrency,
    salaryText: j.annualSalaryMin ? `${j.salaryCurrency ?? 'USD'} ${j.annualSalaryMin} – ${j.annualSalaryMax}` : undefined,
    description: stripHtml(j.jobExcerpt ?? j.jobDescription ?? '').slice(0, 12000),
    url: j.url,
    applyUrl: j.url,
    tags: [...(j.jobIndustry ?? []), ...(j.jobLevel ? [j.jobLevel] : [])],
    postedAt: j.pubDate,
  }));
  return { jobs: filterJobs(jobs, q), note: `${data.jobCount ?? jobs.length} listings from Jobicy` };
}

async function themuse(q: SearchQuery): Promise<AdapterResult> {
  const res = await httpGet(`https://www.themuse.com/api/public/jobs?page=1&descending=true`);
  if (!res.ok) throw new Error(`The Muse HTTP ${res.status}`);
  const data = await res.json();
  const jobs: RawJob[] = (data.results ?? []).map((j: Record<string, any>) => ({
    externalId: String(j.id),
    title: j.name,
    company: j.company?.name ?? 'Unknown',
    location: (j.locations ?? []).map((l: Record<string, any>) => l.name).join(', '),
    remote: (j.locations ?? []).some((l: Record<string, any>) => /remote|flexible/i.test(l.name ?? '')),
    employmentType: j.type,
    description: stripHtml(j.contents ?? '').slice(0, 12000),
    url: j.refs?.landing_page ?? `https://www.themuse.com/jobs/${j.id}`,
    applyUrl: j.refs?.landing_page,
    tags: [...(j.categories ?? []).map((c: Record<string, any>) => c.name), ...(j.levels ?? []).map((l: Record<string, any>) => l.name)],
    postedAt: j.publication_date,
  }));
  return { jobs: filterJobs(jobs, q), note: `${jobs.length} listings from The Muse` };
}

async function workingnomads(q: SearchQuery): Promise<AdapterResult> {
  const res = await httpGet('https://www.workingnomads.com/api/exposed_jobs/');
  if (!res.ok) throw new Error(`Working Nomads HTTP ${res.status}`);
  const data = await res.json();
  const jobs: RawJob[] = (Array.isArray(data) ? data : []).map((j: Record<string, any>) => ({
    externalId: j.url,
    title: j.title,
    company: j.company_name,
    location: j.location || 'Remote',
    remote: true,
    description: stripHtml(j.description ?? '').slice(0, 12000),
    url: j.url,
    applyUrl: j.url,
    tags: (j.tags ?? '').split(',').map((s: string) => s.trim()).filter(Boolean),
    postedAt: j.pub_date,
  }));
  return { jobs: filterJobs(jobs, q), note: `${jobs.length} listings from Working Nomads` };
}

async function weworkremotely(q: SearchQuery, ctx: AdapterContext): Promise<AdapterResult> {
  const feed = (ctx.config.feed as string) || 'https://weworkremotely.com/categories/remote-programming-jobs.rss';
  const res = await httpGet(feed, { Accept: 'application/rss+xml, application/xml, text/xml' });
  if (!res.ok) throw new Error(`WWR HTTP ${res.status}`);
  const xml = await res.text();
  const items = xml.match(/<item[\s\S]*?<\/item>/gi) ?? [];
  const jobs: RawJob[] = items.map((item) => {
    const pick = (tag: string) => {
      const m = item.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
      return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim() : '';
    };
    const rawTitle = pick('title');
    const [company, ...rest] = rawTitle.split(':');
    const link = pick('link') || pick('guid');
    return {
      externalId: link,
      title: (rest.join(':') || rawTitle).trim(),
      company: (rest.length ? company : 'Unknown').trim(),
      location: pick('region') || 'Remote',
      remote: true,
      employmentType: pick('type'),
      description: stripHtml(pick('description')).slice(0, 12000),
      url: link,
      applyUrl: link,
      tags: [pick('category')].filter(Boolean),
      postedAt: pick('pubDate') ? new Date(pick('pubDate')).toISOString() : undefined,
    };
  });
  return { jobs: filterJobs(jobs, q), note: `${jobs.length} listings from We Work Remotely RSS` };
}

async function adzuna(q: SearchQuery, ctx: AdapterContext): Promise<AdapterResult> {
  const [appId, appKey] = (ctx.apiKey ?? '').split(':');
  if (!appId || !appKey) throw new Error('Adzuna needs credentials in the form APP_ID:APP_KEY');
  const country = String(ctx.config.country || 'gb');
  const params = new URLSearchParams({
    app_id: appId,
    app_key: appKey,
    results_per_page: String(Math.min(50, q.limit ?? 25)),
    what: q.keywords,
    'content-type': 'application/json',
  });
  if (q.location) params.set('where', q.location);
  if (q.postedWithinDays) params.set('max_days_old', String(q.postedWithinDays));
  const res = await httpGet(`https://api.adzuna.com/v1/api/jobs/${country}/search/1?${params}`);
  if (!res.ok) throw new Error(`Adzuna HTTP ${res.status}`);
  const data = await res.json();
  const jobs: RawJob[] = (data.results ?? []).map((j: Record<string, any>) => ({
    externalId: String(j.id),
    title: j.title,
    company: j.company?.display_name ?? 'Unknown',
    location: j.location?.display_name,
    remote: /remote/i.test(`${j.title} ${j.description ?? ''}`),
    employmentType: j.contract_time,
    salaryMin: num(j.salary_min),
    salaryMax: num(j.salary_max),
    currency: country === 'gb' ? 'GBP' : country === 'us' ? 'USD' : undefined,
    salaryText: j.salary_min ? `${j.salary_min} – ${j.salary_max}` : undefined,
    description: (j.description ?? '').slice(0, 12000),
    url: j.redirect_url,
    applyUrl: j.redirect_url,
    tags: [j.category?.label].filter(Boolean),
    postedAt: j.created,
  }));
  return { jobs: filterJobs(jobs, q), note: `${data.count ?? jobs.length} results on Adzuna (${country})` };
}

async function usajobs(q: SearchQuery, ctx: AdapterContext): Promise<AdapterResult> {
  const [email, key] = (ctx.apiKey ?? '').split(':');
  if (!key) throw new Error('USAJobs needs credentials in the form EMAIL:API_KEY');
  const params = new URLSearchParams({ Keyword: q.keywords, ResultsPerPage: String(Math.min(50, q.limit ?? 25)) });
  if (q.location) params.set('LocationName', q.location);
  if (q.remoteOnly) params.set('RemoteIndicator', 'True');
  const res = await httpGet(`https://data.usajobs.gov/api/search?${params}`, {
    'User-Agent': email || 'jober@example.com',
    'Authorization-Key': key,
    Host: 'data.usajobs.gov',
  });
  if (!res.ok) throw new Error(`USAJobs HTTP ${res.status}`);
  const data = await res.json();
  const items = data.SearchResult?.SearchResultItems ?? [];
  const jobs: RawJob[] = items.map((it: Record<string, any>) => {
    const d = it.MatchedObjectDescriptor ?? {};
    const rem = d.PositionRemuneration?.[0] ?? {};
    return {
      externalId: d.PositionID,
      title: d.PositionTitle,
      company: d.OrganizationName ?? d.DepartmentName ?? 'US Federal Government',
      location: d.PositionLocationDisplay,
      remote: d.PositionLocationDisplay?.toLowerCase().includes('remote') ?? false,
      employmentType: d.PositionSchedule?.[0]?.Name,
      salaryMin: num(rem.MinimumRange),
      salaryMax: num(rem.MaximumRange),
      currency: 'USD',
      description: stripHtml(`${d.QualificationSummary ?? ''} ${d.UserArea?.Details?.JobSummary ?? ''}`).slice(0, 12000),
      url: d.PositionURI,
      applyUrl: d.ApplyURI?.[0] ?? d.PositionURI,
      tags: (d.JobCategory ?? []).map((c: Record<string, any>) => c.Name),
      postedAt: d.PublicationStartDate,
    };
  });
  return { jobs: filterJobs(jobs, q), note: `${jobs.length} federal listings from USAJobs` };
}

/**
 * Generic adapter for any URL the user adds in Settings.
 * 1. JSON feed  -> map with configurable field paths (or sensible auto-detection)
 * 2. HTML page  -> extract JSON-LD JobPosting blocks, then fall back to link mining
 * The AI-extraction fallback lives in search.ts (needs a provider).
 */
async function generic(q: SearchQuery, ctx: AdapterContext): Promise<AdapterResult> {
  const base = ctx.config.searchUrl ? String(ctx.config.searchUrl) : ctx.platformUrl;
  const url = base
    .replace(/\{query\}/g, encodeURIComponent(q.keywords))
    .replace(/\{keywords\}/g, encodeURIComponent(q.keywords))
    .replace(/\{location\}/g, encodeURIComponent(q.location ?? ''));
  const res = await httpGet(url);
  if (!res.ok) throw new Error(`${ctx.platformName} HTTP ${res.status}`);
  const ctype = res.headers.get('content-type') ?? '';
  const body = await res.text();

  if (ctype.includes('json') || body.trim().startsWith('{') || body.trim().startsWith('[')) {
    let data: unknown;
    try {
      data = JSON.parse(body);
    } catch {
      throw new Error(`${ctx.platformName} returned malformed JSON`);
    }
    const listPath = ctx.config.listPath as string | undefined;
    const list = listPath ? dig(data, listPath) : findArray(data);
    if (Array.isArray(list)) {
      const map = (ctx.config.fieldMap ?? {}) as Record<string, string>;
      const jobs: RawJob[] = list
        .map((item) => mapGeneric(item as Record<string, unknown>, map, ctx))
        .filter((j): j is RawJob => Boolean(j));
      return { jobs: filterJobs(jobs, q), note: `${jobs.length} items mapped from ${ctx.platformName} JSON feed` };
    }
  }

  // JSON-LD JobPosting (schema.org) — most modern career pages emit this.
  const ldBlocks = body.match(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi) ?? [];
  const ldJobs: RawJob[] = [];
  for (const block of ldBlocks) {
    const jsonText = block.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '');
    try {
      const parsed = JSON.parse(jsonText);
      for (const node of flattenLd(parsed)) {
        if (String(node['@type']).toLowerCase().includes('jobposting')) {
          const org = node.hiringOrganization as Record<string, any> | undefined;
          const loc = node.jobLocation as Record<string, any> | undefined;
          const addr = loc?.address as Record<string, any> | undefined;
          const sal = node.baseSalary as Record<string, any> | undefined;
          const val = sal?.value as Record<string, any> | undefined;
          ldJobs.push({
            externalId: String(node.identifier?.value ?? node['@id'] ?? node.url ?? node.title),
            title: node.title,
            company: org?.name ?? ctx.platformName,
            companyLogo: typeof org?.logo === 'string' ? org.logo : org?.logo?.url,
            location: [addr?.addressLocality, addr?.addressRegion, addr?.addressCountry].filter(Boolean).join(', ') || undefined,
            remote: /remote/i.test(`${node.jobLocationType ?? ''} ${node.title ?? ''}`),
            employmentType: Array.isArray(node.employmentType) ? node.employmentType.join(', ') : node.employmentType,
            salaryMin: num(val?.minValue ?? val?.value),
            salaryMax: num(val?.maxValue ?? val?.value),
            currency: sal?.currency,
            description: stripHtml(node.description ?? '').slice(0, 12000),
            url: node.url || url,
            applyUrl: node.directApply ? node.url : node.url || url,
            tags: [node.industry, node.occupationalCategory].filter(Boolean),
            postedAt: node.datePosted,
          });
        }
      }
    } catch {
      /* ignore malformed block */
    }
  }
  if (ldJobs.length) return { jobs: filterJobs(ldJobs, q), note: `${ldJobs.length} schema.org JobPosting entries on ${ctx.platformName}` };

  // Link mining: anchors whose href/text looks like a job detail page.
  const origin = safeOrigin(url);
  const anchors = [...body.matchAll(/<a\s[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)];
  const seen = new Set<string>();
  const mined: RawJob[] = [];
  const jobish = /(job|career|position|vacanc|opening|role|apply|\/jobs?\/|\/careers?\/)/i;
  for (const [, href, inner] of anchors) {
    const text = stripHtml(inner).replace(/\s+/g, ' ').trim();
    if (text.length < 6 || text.length > 140) continue;
    if (!jobish.test(href) && !jobish.test(text)) continue;
    if (/^(mailto|tel|javascript):/i.test(href)) continue;
    const abs = absolute(href, origin);
    if (!abs || seen.has(abs) || abs === url) continue;
    if (/\.(pdf|png|jpe?g|svg|css|js)$/i.test(abs)) continue;
    seen.add(abs);
    mined.push({
      externalId: abs,
      title: text,
      company: ctx.platformName,
      url: abs,
      applyUrl: abs,
      location: q.location,
      tags: [],
    });
  }
  return {
    jobs: filterJobs(mined, q),
    note: mined.length
      ? `${mined.length} candidate job links mined from ${ctx.platformName} (descriptions fetched on demand)`
      : `${ctx.platformName}: no job links found — add a searchUrl template or route it through n8n`,
  };
}

function flattenLd(node: unknown): Record<string, any>[] {
  if (Array.isArray(node)) return node.flatMap(flattenLd);
  if (node && typeof node === 'object') {
    const obj = node as Record<string, any>;
    return [obj, ...(obj['@graph'] ? flattenLd(obj['@graph']) : []), ...(obj.itemListElement ? flattenLd(obj.itemListElement) : [])];
  }
  return [];
}

function safeOrigin(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
}

function absolute(href: string, origin: string): string | null {
  try {
    return new URL(href, origin || undefined).toString();
  } catch {
    return null;
  }
}

function dig(obj: unknown, path: string): unknown {
  return path.split('.').filter(Boolean).reduce<unknown>((acc, key) => {
    if (acc && typeof acc === 'object') return (acc as Record<string, unknown>)[key];
    return undefined;
  }, obj);
}

function findArray(data: unknown, depth = 0): unknown[] | undefined {
  if (Array.isArray(data)) return data;
  if (depth > 3 || !data || typeof data !== 'object') return undefined;
  const preferred = ['jobs', 'results', 'data', 'items', 'listings', 'positions', 'hits', 'docs'];
  const obj = data as Record<string, unknown>;
  for (const key of preferred) if (Array.isArray(obj[key])) return obj[key] as unknown[];
  for (const value of Object.values(obj)) {
    const found = findArray(value, depth + 1);
    if (found?.length) return found;
  }
  return undefined;
}

function mapGeneric(item: Record<string, unknown>, map: Record<string, string>, ctx: AdapterContext): RawJob | null {
  const pick = (field: string, fallbacks: string[]): string | undefined => {
    if (map[field]) {
      const v = dig(item, map[field]);
      if (v !== undefined && v !== null) return String(v);
    }
    for (const f of fallbacks) {
      const v = dig(item, f);
      if (typeof v === 'string' && v) return v;
      if (typeof v === 'number') return String(v);
    }
    return undefined;
  };
  const title = pick('title', ['title', 'jobTitle', 'position', 'name', 'role', 'job_title']);
  const url = pick('url', ['url', 'link', 'applyUrl', 'apply_url', 'jobUrl', 'absolute_url', 'redirect_url', 'landing_page']);
  if (!title || !url) return null;
  const company = pick('company', ['company', 'company_name', 'companyName', 'organization', 'employer', 'hiringOrganization.name']) ?? ctx.platformName;
  const desc = pick('description', ['description', 'jobDescription', 'contents', 'body', 'summary', 'excerpt']);
  const salaryText = pick('salaryText', ['salary', 'salary_range', 'compensation']);
  const sal = parseSalary(salaryText);
  return {
    externalId: pick('externalId', ['id', 'slug', 'guid', 'reference', 'job_id']),
    title,
    company,
    companyLogo: pick('companyLogo', ['company_logo', 'companyLogo', 'logo']),
    location: pick('location', ['location', 'jobGeo', 'candidate_required_location', 'city', 'locations.0.name']),
    remote: /remote/i.test(`${pick('location', ['location']) ?? ''} ${title}`),
    employmentType: pick('employmentType', ['job_type', 'employmentType', 'type', 'contract_time']),
    salaryMin: num(pick('salaryMin', ['salary_min', 'minSalary', 'annualSalaryMin'])) ?? sal.min,
    salaryMax: num(pick('salaryMax', ['salary_max', 'maxSalary', 'annualSalaryMax'])) ?? sal.max,
    currency: pick('currency', ['currency', 'salaryCurrency']) ?? sal.currency,
    salaryText,
    description: desc ? stripHtml(desc).slice(0, 12000) : undefined,
    url,
    applyUrl: pick('applyUrl', ['apply_url', 'applyUrl', 'applicationLink']) ?? url,
    tags: String(pick('tags', ['tags', 'categories', 'industry']) ?? '')
      .split(/[,|]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12),
    postedAt: pick('postedAt', ['publication_date', 'pubDate', 'created_at', 'datePosted', 'postedAt', 'date']),
  };
}

/* ================================= registry ================================ */

export type AdapterDef = {
  id: string;
  label: string;
  needsKey: boolean;
  keyHint?: string;
  description: string;
  run: (q: SearchQuery, ctx: AdapterContext) => Promise<AdapterResult>;
};

export const ADAPTERS: Record<string, AdapterDef> = {
  remotive: { id: 'remotive', label: 'Remotive API', needsKey: false, description: 'Remote jobs, free public API, no key.', run: remotive },
  arbeitnow: { id: 'arbeitnow', label: 'Arbeitnow API', needsKey: false, description: 'EU + remote tech jobs, free public API.', run: arbeitnow },
  remoteok: { id: 'remoteok', label: 'RemoteOK API', needsKey: false, description: 'Remote tech jobs JSON feed.', run: remoteok },
  himalayas: { id: 'himalayas', label: 'Himalayas API', needsKey: false, description: 'Remote jobs with salary data.', run: himalayas },
  jobicy: { id: 'jobicy', label: 'Jobicy API', needsKey: false, description: 'Remote jobs, filter by geo/industry in config.', run: jobicy },
  themuse: { id: 'themuse', label: 'The Muse API', needsKey: false, description: 'Company profiles + job listings.', run: themuse },
  workingnomads: { id: 'workingnomads', label: 'Working Nomads API', needsKey: false, description: 'Curated remote listings.', run: workingnomads },
  weworkremotely: { id: 'weworkremotely', label: 'We Work Remotely RSS', needsKey: false, description: 'RSS feed; set config.feed for another category.', run: weworkremotely },
  adzuna: { id: 'adzuna', label: 'Adzuna API', needsKey: true, keyHint: 'APP_ID:APP_KEY', description: 'Aggregator covering 16 countries. Set config.country.', run: adzuna },
  usajobs: { id: 'usajobs', label: 'USAJobs API', needsKey: true, keyHint: 'EMAIL:API_KEY', description: 'US federal government jobs.', run: usajobs },
  custom: { id: 'custom', label: 'Generic (JSON / JSON-LD / links)', needsKey: false, description: 'Any URL. Auto-detects JSON feeds, schema.org JobPosting, or mines job links.', run: generic },
};

export const DEFAULT_PLATFORMS: { name: string; url: string; adapter: string; notes: string; enabled: boolean; config?: Record<string, unknown> }[] = [
  { name: 'Remotive', url: 'https://remotive.com/api/remote-jobs', adapter: 'remotive', notes: 'Free public API — remote roles worldwide.', enabled: true },
  { name: 'Arbeitnow', url: 'https://www.arbeitnow.com/api/job-board-api', adapter: 'arbeitnow', notes: 'Free public API — EU + remote, visa-sponsorship flags.', enabled: true },
  { name: 'Himalayas', url: 'https://himalayas.app/jobs/api', adapter: 'himalayas', notes: 'Free public API — remote jobs with salary ranges.', enabled: true },
  { name: 'Jobicy', url: 'https://jobicy.com/api/v2/remote-jobs', adapter: 'jobicy', notes: 'Free public API — set geo/industry in config.', enabled: true },
  { name: 'RemoteOK', url: 'https://remoteok.com/api', adapter: 'remoteok', notes: 'Free JSON feed — remote tech roles.', enabled: false },
  { name: 'We Work Remotely', url: 'https://weworkremotely.com/categories/remote-programming-jobs.rss', adapter: 'weworkremotely', notes: 'RSS. Change config.feed for design/devops/support.', enabled: false },
  { name: 'The Muse', url: 'https://www.themuse.com/api/public/jobs', adapter: 'themuse', notes: 'Free public API — includes company culture data.', enabled: false },
  { name: 'Working Nomads', url: 'https://www.workingnomads.com/api/exposed_jobs/', adapter: 'workingnomads', notes: 'Free public API — curated remote board.', enabled: false },
  { name: 'LinkedIn', url: 'https://www.linkedin.com/jobs/search/?keywords={query}', adapter: 'n8n', notes: 'No public API. Route through the n8n browser workflow (Playwright/Browserless) or paste a search URL.', enabled: false },
  { name: 'Indeed', url: 'https://www.indeed.com/jobs?q={query}', adapter: 'n8n', notes: 'No public API. Route through n8n scraping workflow.', enabled: false },
  { name: 'Rozee.pk', url: 'https://www.rozee.pk/search?q={query}', adapter: 'custom', notes: 'Pakistan\'s largest job board. Generic link miner, or n8n for full descriptions.', enabled: false },
  { name: 'Bayt', url: 'https://www.bayt.com/en/international/jobs/{query}-jobs/', adapter: 'custom', notes: 'MENA job board. Generic link miner, or n8n for full descriptions.', enabled: false },
];
