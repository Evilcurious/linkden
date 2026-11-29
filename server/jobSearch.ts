import {
  AIMode,
  AIProviderProfile,
  AIResearchBrief,
  GeneratedCV,
  JobPlatformConfig,
  MatchedJob,
  SearchMeta,
  SearchScope,
} from '../shared/types.js';
import { buildJobResearchBrief } from './aiClient.js';

interface RawJob {
  id: string;
  title: string;
  company: string;
  location: string;
  workType: string;
  salary: string;
  platform: string;
  sourceMode: 'live-api' | 'web-search';
  applyUrl: string;
  postedAt: string;
  description: string;
  requiredSkills: string[];
}

export function normalizeUrlKey(url: string): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const keepParams = new URLSearchParams();
    for (const [k, v] of parsed.searchParams.entries()) {
      if (!k.toLowerCase().startsWith('utm_') && k.toLowerCase() !== 'ref') {
        keepParams.append(k, v);
      }
    }
    const qs = keepParams.toString();
    return `${parsed.hostname.toLowerCase()}${parsed.pathname.replace(/\/+$/, '').toLowerCase()}${qs ? `?${qs}` : ''}`;
  } catch {
    return trimmed.toLowerCase();
  }
}

export function getJobDedupeKeys(job: {
  title: string;
  company: string;
  applyUrl?: string;
}): string[] {
  const normTitle = job.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const normCompany = job.company.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const keys = [`tc::${normTitle}::${normCompany}`];
  const urlKey = normalizeUrlKey(job.applyUrl || '');
  if (urlKey) keys.push(`url::${urlKey}`);
  return keys;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 6500,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/json,application/xhtml+xml,*/*',
        ...(init.headers || {}),
      },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function stripHtml(raw: unknown): string {
  return String(raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractSkillsFromText(text: string): string[] {
  const known = [
    'TypeScript', 'JavaScript', 'React', 'Next.js', 'Node.js', 'Python', 'Java', 'Go', 'Rust',
    'SQL', 'PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'Snowflake', 'dbt', 'GraphQL', 'REST APIs',
    'AWS', 'GCP', 'Azure', 'Docker', 'Kubernetes', 'Terraform', 'CI/CD', 'Tailwind CSS',
    'Power BI', 'Tableau', 'Looker', 'Excel', 'A/B Testing', 'Statistics', 'FastAPI', 'Django',
    'Figma', 'Design Systems', 'Product Strategy', 'SEO', 'HubSpot', 'LLMs', 'RAG', 'Git',
    'C#', '.NET', 'PHP', 'Laravel', 'Ruby', 'Rails', 'Vue', 'Angular', 'Flutter', 'React Native',
    'Sales Management', 'B2B Sales', 'B2C Sales', 'Business Development', 'Lead Generation',
    'Account Management', 'Key Accounts', 'CRM', 'Salesforce', 'Negotiation', 'Revenue Growth',
    'Team Leadership', 'Pipeline Management', 'FMCG', 'Retail Sales', 'Digital Marketing',
    'Google Ads', 'Meta Ads', 'Operations', 'Supply Chain', 'Finance', 'Accounting', 'HR',
    'Recruitment', 'Customer Success', 'Project Management', 'Communication',
  ];
  const lower = text.toLowerCase();
  return known.filter((s) => lower.includes(s.toLowerCase())).slice(0, 10);
}

function parseJsonLdJobPostings(
  html: string,
  platformName: string,
  defaultLoc: string,
): RawJob[] {
  const jobs: RawJob[] = [];
  const scriptRegex =
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;

  while ((match = scriptRegex.exec(html)) !== null) {
    try {
      const json = JSON.parse(match[1].trim()) as unknown;
      const items = Array.isArray(json)
        ? json
        : (json as { '@graph'?: unknown[] })['@graph'] || [json];

      for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        if (rec['@type'] !== 'JobPosting') continue;

        const title = stripHtml(rec.title);
        if (!title) continue;

        const org = rec.hiringOrganization as { name?: string } | undefined;
        const jobLoc = rec.jobLocation as
          | { address?: { addressLocality?: string; addressCountry?: string } }
          | Array<{ address?: { addressLocality?: string; addressCountry?: string } }>
          | undefined;
        const locObj = Array.isArray(jobLoc) ? jobLoc[0] : jobLoc;
        const locStr = [
          locObj?.address?.addressLocality,
          locObj?.address?.addressCountry,
        ]
          .filter(Boolean)
          .join(', ');

        const desc = stripHtml(rec.description);
        const baseSal = rec.baseSalary as
          | { currency?: string; value?: { minValue?: number; maxValue?: number; value?: number } }
          | undefined;
        const salVal = baseSal?.value;
        const salary =
          salVal?.minValue && salVal?.maxValue
            ? `${baseSal?.currency || ''} ${salVal.minValue} - ${salVal.maxValue}`.trim()
            : salVal?.value
              ? `${baseSal?.currency || ''} ${salVal.value}`.trim()
              : 'See listing';

        jobs.push({
          id: `${platformName.toLowerCase()}-ld-${jobs.length}`,
          title,
          company: stripHtml(org?.name || 'Hiring Company'),
          location: locStr || defaultLoc,
          workType: String(rec.jobLocationType || '').toLowerCase().includes('telecommute')
            ? 'Remote'
            : 'Onsite / Hybrid',
          salary,
          platform: platformName,
          sourceMode: 'live-api',
          applyUrl: String(rec.url || ''),
          postedAt: String(rec.datePosted || 'Recent').slice(0, 10),
          description: desc.slice(0, 420) || `${title} opening on ${platformName}.`,
          requiredSkills: extractSkillsFromText(`${title} ${desc}`),
        });
      }
    } catch {
      // ignore malformed JSON-LD blocks
    }
  }
  return jobs;
}

function parseRozeeHtmlLinks(html: string, defaultLoc: string): RawJob[] {
  const jobs: RawJob[] = [];
  const seen = new Set<string>();
  const linkRegex =
    /<a[^>]+href=["'](https?:\/\/(?:www\.)?rozee\.pk\/[^"']*?-\d+[^"']*|\/[^"']*?-jobs-[^"']*?)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;

  while ((m = linkRegex.exec(html)) !== null && jobs.length < 15) {
    const rawHref = m[1];
    const title = stripHtml(m[2]);
    if (!title || title.length < 4 || title.length > 120) continue;
    const url = rawHref.startsWith('http') ? rawHref : `https://www.rozee.pk${rawHref}`;
    if (seen.has(url)) continue;
    seen.add(url);

    jobs.push({
      id: `rozee-html-${jobs.length}`,
      title,
      company: 'See Rozee.pk listing',
      location: defaultLoc || 'Pakistan',
      workType: 'Onsite / Hybrid',
      salary: 'See listing',
      platform: 'Rozee.pk',
      sourceMode: 'live-api',
      applyUrl: url,
      postedAt: 'Recent',
      description: `${title} — live listing on Rozee.pk (${defaultLoc || 'Pakistan'}).`,
      requiredSkills: extractSkillsFromText(title),
    });
  }
  return jobs;
}

function buildSearchTerms(cv: GeneratedCV, query: string): string[] {
  const words = `${query} ${cv.skills.slice(0, 6).join(' ')}`
    .toLowerCase()
    .replace(/[^a-z0-9+#.\s-]/g, ' ')
    .split(/\s+/)
    .filter(
      (w) =>
        w.length >= 2 &&
        !['senior', 'junior', 'lead', 'staff', 'and', 'for', 'the', 'with', 'in'].includes(w),
    );
  return Array.from(new Set(words));
}

function matchesSearchTerms(text: string, terms: string[]): boolean {
  if (terms.length === 0) return true;
  const lower = text.toLowerCase();
  return terms.some((t) => lower.includes(t));
}

async function queryPlatform(
  platform: JobPlatformConfig,
  query: string,
  location: string,
  cv: GeneratedCV,
  searchScope: SearchScope,
): Promise<{ jobs: RawJob[]; error?: string }> {
  if (!platform.enabled) return { jobs: [] };
  if (platform.requiresKey && !platform.apiKey.trim()) {
    return { jobs: [], error: `${platform.name}: missing API key (skipped)` };
  }

  const terms = buildSearchTerms(cv, query);
  const cleanRole = query.replace(/\(.*?\)/g, '').trim() || cv.skills[0] || 'Manager';
  const cleanLoc = location.replace(/\(.*?\)/g, '').split('/')[0].trim();

  try {
    if (platform.id === 'rozee') {
      const searchStr = searchScope === 'worldwide' ? cleanRole : `${cleanRole} ${cleanLoc}`.trim();
      const url = `https://www.rozee.pk/job/jsearch/q/${encodeURIComponent(searchStr)}/`;
      const res = await fetchWithTimeout(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      let jobs = parseJsonLdJobPostings(html, 'Rozee.pk', cleanLoc || 'Pakistan');
      if (jobs.length === 0) {
        jobs = parseRozeeHtmlLinks(html, cleanLoc || 'Pakistan');
      }
      return {
        jobs: jobs.slice(0, 12).map((j) => ({
          ...j,
          applyUrl: j.applyUrl || url,
        })),
      };
    }

    if (platform.id === 'indeed_pk') {
      const loc = cleanLoc || 'Pakistan';
      const url = `https://pk.indeed.com/jobs?q=${encodeURIComponent(cleanRole)}&l=${encodeURIComponent(loc)}`;
      const res = await fetchWithTimeout(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      const jobs = parseJsonLdJobPostings(html, 'Indeed Pakistan', loc);
      return {
        jobs: jobs.slice(0, 12).map((j) => ({
          ...j,
          applyUrl: j.applyUrl || url,
        })),
      };
    }

    if (platform.id === 'mustakbil') {
      const loc = cleanLoc || 'Pakistan';
      const url = `https://www.mustakbil.com/jobs/search?keywords=${encodeURIComponent(cleanRole)}&location=${encodeURIComponent(loc)}`;
      const res = await fetchWithTimeout(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      const jobs = parseJsonLdJobPostings(html, 'Mustakbil.com', loc);
      return {
        jobs: jobs.slice(0, 12).map((j) => ({
          ...j,
          applyUrl: j.applyUrl || url,
        })),
      };
    }

    if (platform.id === 'remotive') {
      const url = `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(cleanRole)}&limit=25`;
      let res = await fetchWithTimeout(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      let data = (await res.json()) as { jobs?: Array<Record<string, unknown>> };
      let list = data.jobs || [];

      if (list.length < 5) {
        res = await fetchWithTimeout('https://remotive.com/api/remote-jobs?limit=40');
        if (res.ok) {
          data = (await res.json()) as { jobs?: Array<Record<string, unknown>> };
          const extra = (data.jobs || []).filter((j) =>
            matchesSearchTerms(`${j.title || ''} ${j.category || ''} ${j.description || ''}`, terms),
          );
          list = [...list, ...extra];
        }
      }

      const jobs: RawJob[] = list.slice(0, 18).map((j, idx) => {
        const desc = stripHtml(j.description);
        return {
          id: `remotive-${j.id ?? idx}`,
          title: String(j.title || 'Remote Role'),
          company: String(j.company_name || 'Company'),
          location: String(j.candidate_required_location || 'Worldwide'),
          workType: 'Remote',
          salary: String(j.salary || 'Not disclosed'),
          platform: 'Remotive',
          sourceMode: 'live-api',
          applyUrl: String(j.url || ''),
          postedAt: String(j.publication_date || 'Recent').slice(0, 10),
          description: desc.slice(0, 420),
          requiredSkills: extractSkillsFromText(`${j.title} ${desc}`),
        };
      });
      return { jobs };
    }

    if (platform.id === 'arbeitnow') {
      const res = await fetchWithTimeout('https://www.arbeitnow.com/api/job-board-api');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { data?: Array<Record<string, unknown>> };
      const filtered = (data.data || []).filter((j) =>
        matchesSearchTerms(
          `${j.title || ''} ${j.description || ''} ${(Array.isArray(j.tags) ? j.tags.join(' ') : '')}`,
          terms,
        ),
      );
      const jobs: RawJob[] = filtered.slice(0, 18).map((j, idx) => {
        const desc = stripHtml(j.description);
        const tags = Array.isArray(j.tags) ? j.tags.map(String) : [];
        return {
          id: `arbeitnow-${j.slug ?? idx}`,
          title: String(j.title || 'Role'),
          company: String(j.company_name || 'Company'),
          location: String(j.location || (j.remote ? 'Remote / Europe' : 'Global')),
          workType: j.remote ? 'Remote' : 'Hybrid / Onsite',
          salary: 'See listing',
          platform: 'Arbeitnow',
          sourceMode: 'live-api',
          applyUrl: String(j.url || ''),
          postedAt: j.created_at
            ? new Date(Number(j.created_at) * 1000).toISOString().slice(0, 10)
            : 'Recent',
          description: desc.slice(0, 420),
          requiredSkills: Array.from(
            new Set([...tags, ...extractSkillsFromText(`${j.title} ${desc}`)]),
          ).slice(0, 10),
        };
      });
      return { jobs };
    }

    if (platform.id === 'remoteok') {
      const res = await fetchWithTimeout('https://remoteok.com/api');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as Array<Record<string, unknown>>;
      const items = Array.isArray(data) ? data.slice(1) : [];
      const filtered = items.filter((j) =>
        matchesSearchTerms(
          `${j.position || ''} ${j.description || ''} ${(Array.isArray(j.tags) ? j.tags.join(' ') : '')}`,
          terms,
        ),
      );
      const jobs: RawJob[] = filtered.slice(0, 18).map((j, idx) => {
        const desc = stripHtml(j.description);
        const tags = Array.isArray(j.tags) ? j.tags.map(String) : [];
        const minSal = j.salary_min ? `$${j.salary_min}` : '';
        const maxSal = j.salary_max ? `$${j.salary_max}` : '';
        return {
          id: `remoteok-${j.id ?? idx}`,
          title: String(j.position || 'Remote Role'),
          company: String(j.company || 'Company'),
          location: String(j.location || 'Worldwide'),
          workType: 'Remote',
          salary: minSal && maxSal ? `${minSal} - ${maxSal}` : 'See listing',
          platform: 'RemoteOK',
          sourceMode: 'live-api',
          applyUrl: String(j.apply_url || j.url || ''),
          postedAt: String(j.date || 'Recent').slice(0, 10),
          description: desc.slice(0, 420),
          requiredSkills: Array.from(
            new Set([...tags, ...extractSkillsFromText(`${j.position} ${desc}`)]),
          ).slice(0, 10),
        };
      });
      return { jobs };
    }

    if (platform.id === 'themuse') {
      const pages = [1, 2];
      const pageResults = await Promise.all(
        pages.map((page) =>
          fetchWithTimeout(`https://www.themuse.com/api/public/jobs?page=${page}`).then((r) =>
            r.ok ? (r.json() as Promise<{ results?: Array<Record<string, unknown>> }>) : { results: [] },
          ),
        ),
      );
      const allMuse = pageResults.flatMap((p) => p.results || []);
      const filtered = allMuse.filter((j) =>
        matchesSearchTerms(`${j.name || ''} ${j.contents || ''}`, terms),
      );
      const jobs: RawJob[] = filtered.slice(0, 15).map((j, idx) => {
        const desc = stripHtml(j.contents);
        const comp = (j.company as { name?: string } | undefined)?.name || 'Company';
        const locs = Array.isArray(j.locations)
          ? (j.locations as Array<{ name?: string }>).map((l) => l.name).filter(Boolean).join(', ')
          : 'Worldwide';
        const refs = j.refs as { landing_page?: string } | undefined;
        return {
          id: `themuse-${j.id ?? idx}`,
          title: String(j.name || 'Role'),
          company: comp,
          location: locs || 'Global',
          workType: locs.toLowerCase().includes('remote') ? 'Remote' : 'Hybrid / Onsite',
          salary: 'See listing',
          platform: 'The Muse',
          sourceMode: 'live-api',
          applyUrl: String(refs?.landing_page || ''),
          postedAt: String(j.publication_date || 'Recent').slice(0, 10),
          description: desc.slice(0, 420),
          requiredSkills: extractSkillsFromText(`${j.name} ${desc}`),
        };
      });
      return { jobs };
    }

    if (platform.id === 'himalayas') {
      const res = await fetchWithTimeout('https://himalayas.app/jobs/api?limit=35');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { jobs?: Array<Record<string, unknown>> };
      const filtered = (data.jobs || []).filter((j) =>
        matchesSearchTerms(
          `${j.title || ''} ${j.description || ''} ${(Array.isArray(j.categories) ? j.categories.join(' ') : '')}`,
          terms,
        ),
      );
      const jobs: RawJob[] = filtered.slice(0, 18).map((j, idx) => {
        const desc = stripHtml(j.description || j.excerpt);
        const locList = Array.isArray(j.locationRestrictions)
          ? j.locationRestrictions.map(String).join(', ')
          : 'Worldwide';
        const minSal = j.minSalary ? `$${j.minSalary}` : '';
        const maxSal = j.maxSalary ? `$${j.maxSalary}` : '';
        return {
          id: `himalayas-${j.guid ?? idx}`,
          title: String(j.title || 'Remote Role'),
          company: String(j.companyName || 'Company'),
          location: locList || 'Worldwide',
          workType: 'Remote',
          salary: minSal && maxSal ? `${minSal} - ${maxSal}` : 'See listing',
          platform: 'Himalayas',
          sourceMode: 'live-api',
          applyUrl: String(j.applicationLink || j.guid || ''),
          postedAt: j.pubDate
            ? new Date(Number(j.pubDate) * 1000).toISOString().slice(0, 10)
            : 'Recent',
          description: desc.slice(0, 420),
          requiredSkills: extractSkillsFromText(`${j.title} ${desc}`),
        };
      });
      return { jobs };
    }

    if (platform.id === 'jobicy') {
      const res = await fetchWithTimeout(
        `https://jobicy.com/api/v2/remote-jobs?count=30&tag=${encodeURIComponent(cleanRole.split(/\s+/)[0] || '')}`,
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { jobs?: Array<Record<string, unknown>> };
      const list = data.jobs || [];
      const filtered = list.filter((j) =>
        matchesSearchTerms(`${j.jobTitle || ''} ${j.jobExcerpt || ''} ${j.jobDescription || ''}`, terms),
      );
      const useList = filtered.length > 0 ? filtered : list;
      const jobs: RawJob[] = useList.slice(0, 15).map((j, idx) => {
        const desc = stripHtml(j.jobExcerpt || j.jobDescription);
        return {
          id: `jobicy-${j.id ?? idx}`,
          title: String(j.jobTitle || 'Global Remote Role'),
          company: String(j.companyName || 'Company'),
          location: String(j.jobGeo || 'Worldwide'),
          workType: 'Remote',
          salary:
            j.annualSalaryMin && j.annualSalaryMax
              ? `${j.salaryCurrency || 'USD'} ${j.annualSalaryMin} - ${j.annualSalaryMax}`
              : 'See listing',
          platform: 'Jobicy',
          sourceMode: 'live-api',
          applyUrl: String(j.url || ''),
          postedAt: String(j.pubDate || 'Recent').slice(0, 10),
          description: desc.slice(0, 420),
          requiredSkills: extractSkillsFromText(`${j.jobTitle} ${desc}`),
        };
      });
      return { jobs };
    }

    if (platform.id === 'jsearch') {
      const host = platform.secondaryKey.trim() || 'jsearch.p.rapidapi.com';
      const q = searchScope === 'worldwide' ? cleanRole : `${cleanRole} ${cleanLoc}`.trim();
      const url = `https://${host}/search?query=${encodeURIComponent(q)}&num_pages=2`;
      const res = await fetchWithTimeout(url, {
        headers: {
          'x-rapidapi-key': platform.apiKey.trim(),
          'x-rapidapi-host': host,
        },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { data?: Array<Record<string, unknown>> };
      const jobs: RawJob[] = (data.data || []).slice(0, 18).map((j, idx) => {
        const desc = stripHtml(j.job_description);
        const minSal = j.job_min_salary ? `$${j.job_min_salary}` : '';
        const maxSal = j.job_max_salary ? `$${j.job_max_salary}` : '';
        return {
          id: `jsearch-${j.job_id ?? idx}`,
          title: String(j.job_title || 'Role'),
          company: String(j.employer_name || 'Company'),
          location: [j.job_city, j.job_country].filter(Boolean).join(', ') || 'Global',
          workType: j.job_is_remote ? 'Remote' : 'Onsite / Hybrid',
          salary: minSal && maxSal ? `${minSal} - ${maxSal}` : 'Not disclosed',
          platform: String(j.job_publisher || 'JSearch (LinkedIn/Indeed)'),
          sourceMode: 'live-api',
          applyUrl: String(j.job_apply_link || ''),
          postedAt: String(j.job_posted_at_datetime_utc || 'Recent').slice(0, 10),
          description: desc.slice(0, 420),
          requiredSkills: extractSkillsFromText(`${j.job_title} ${desc}`),
        };
      });
      return { jobs };
    }

    if (platform.id === 'serpapi') {
      const loc = searchScope === 'worldwide' ? 'Worldwide' : cleanLoc || platform.region || 'United States';
      const url = `https://serpapi.com/search.json?engine=google_jobs&q=${encodeURIComponent(cleanRole)}&location=${encodeURIComponent(loc)}&api_key=${encodeURIComponent(platform.apiKey.trim())}`;
      const res = await fetchWithTimeout(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { jobs_results?: Array<Record<string, unknown>> };
      const jobs: RawJob[] = (data.jobs_results || []).slice(0, 15).map((j, idx) => {
        const desc = stripHtml(j.description);
        const applyOpts = j.apply_options as Array<{ link?: string; title?: string }> | undefined;
        return {
          id: `serp-${idx}`,
          title: String(j.title || 'Role'),
          company: String(j.company_name || 'Company'),
          location: String(j.location || loc),
          workType: String(j.location || '').toLowerCase().includes('remote')
            ? 'Remote'
            : 'Hybrid / Onsite',
          salary: 'See listing',
          platform: applyOpts?.[0]?.title
            ? `Google Jobs (${applyOpts[0].title})`
            : 'Google Jobs (SerpAPI)',
          sourceMode: 'live-api',
          applyUrl: String(applyOpts?.[0]?.link || j.share_link || ''),
          postedAt: 'Recent',
          description: desc.slice(0, 420),
          requiredSkills: extractSkillsFromText(`${j.title} ${desc}`),
        };
      });
      return { jobs };
    }

    if (platform.id === 'serper') {
      const q = `(site:linkedin.com/jobs OR site:indeed.com OR site:pk.indeed.com OR site:rozee.pk OR site:mustakbil.com OR site:bayt.com OR site:boards.greenhouse.io OR site:jobs.lever.co) "${cleanRole}" ${searchScope === 'worldwide' ? '' : cleanLoc || ''}`.trim();
      const res = await fetchWithTimeout('https://google.serper.dev/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-KEY': platform.apiKey.trim(),
        },
        body: JSON.stringify({ q, num: 20 }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { organic?: Array<Record<string, unknown>> };
      const jobs: RawJob[] = (data.organic || []).slice(0, 20).map((r, idx) => {
        const titleStr = String(r.title || 'Job Opening');
        const parts = titleStr.split(/\s[-|–]\s/);
        const link = String(r.link || '');
        const sourceTag = link.includes('rozee.pk')
          ? 'Rozee.pk (Google)'
          : link.includes('indeed.com')
            ? 'Indeed (Google)'
            : link.includes('linkedin.com')
              ? 'LinkedIn (Google)'
              : link.includes('mustakbil.com')
                ? 'Mustakbil (Google)'
                : link.includes('bayt.com')
                  ? 'Bayt (Google)'
                  : link.includes('greenhouse.io')
                    ? 'Greenhouse (Google)'
                    : link.includes('lever.co')
                      ? 'Lever (Google)'
                      : 'Google Search';
        const snippet = stripHtml(r.snippet);
        return {
          id: `serper-${idx}`,
          title: parts[0] || titleStr,
          company: parts[1] || 'See job page',
          location: searchScope === 'worldwide' ? 'Worldwide' : cleanLoc || 'See listing',
          workType: snippet.toLowerCase().includes('remote') ? 'Remote' : 'Hybrid / Onsite',
          salary: 'See listing',
          platform: sourceTag,
          sourceMode: 'web-search',
          applyUrl: link,
          postedAt: 'Recent',
          description: snippet.slice(0, 420),
          requiredSkills: extractSkillsFromText(`${titleStr} ${snippet}`),
        };
      });
      return { jobs };
    }

    if (platform.id === 'tavily') {
      const q = `hiring "${cleanRole}" ${searchScope === 'worldwide' ? 'worldwide remote' : cleanLoc || ''} jobs site:linkedin.com/jobs OR site:indeed.com OR site:rozee.pk OR site:mustakbil.com`;
      const res = await fetchWithTimeout('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: platform.apiKey.trim(),
          query: q,
          max_results: 15,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { results?: Array<Record<string, unknown>> };
      const jobs: RawJob[] = (data.results || []).slice(0, 15).map((r, idx) => {
        const titleStr = String(r.title || 'Job Opening');
        const parts = titleStr.split(/\s[-|–]\s/);
        const url = String(r.url || '');
        const content = stripHtml(r.content);
        const src = url.includes('rozee.pk')
          ? 'Rozee.pk (Tavily)'
          : url.includes('indeed.com')
            ? 'Indeed (Tavily)'
            : url.includes('linkedin.com')
              ? 'LinkedIn (Tavily)'
              : 'Web Search (Tavily)';
        return {
          id: `tavily-${idx}`,
          title: parts[0] || titleStr,
          company: parts[1] || 'See job page',
          location: searchScope === 'worldwide' ? 'Worldwide' : cleanLoc || 'See listing',
          workType: content.toLowerCase().includes('remote') ? 'Remote' : 'Hybrid / Onsite',
          salary: 'See listing',
          platform: src,
          sourceMode: 'web-search',
          applyUrl: url,
          postedAt: 'Recent',
          description: content.slice(0, 420),
          requiredSkills: extractSkillsFromText(`${titleStr} ${content}`),
        };
      });
      return { jobs };
    }

    if (platform.id === 'adzuna') {
      const countries =
        searchScope === 'worldwide'
          ? ['us', 'gb', 'ca', 'au', 'de', 'sg']
          : [(platform.region || 'us').toLowerCase()];
      const appId = platform.secondaryKey.trim();
      const appKey = platform.apiKey.trim();
      if (!appId) return { jobs: [], error: 'Adzuna requires App ID in Secondary Key' };

      const countryResults = await Promise.all(
        countries.map(async (country) => {
          try {
            const url = `https://api.adzuna.com/v1/api/jobs/${encodeURIComponent(country)}/search/1?app_id=${encodeURIComponent(appId)}&app_key=${encodeURIComponent(appKey)}&results_per_page=8&what=${encodeURIComponent(cleanRole)}`;
            const res = await fetchWithTimeout(url);
            if (!res.ok) return [];
            const data = (await res.json()) as { results?: Array<Record<string, unknown>> };
            return (data.results || []).map((j, idx) => {
              const desc = stripHtml(j.description);
              const comp =
                (j.company as { display_name?: string } | undefined)?.display_name || 'Company';
              const loc =
                (j.location as { display_name?: string } | undefined)?.display_name ||
                country.toUpperCase();
              return {
                id: `adzuna-${country}-${j.id ?? idx}`,
                title: String(j.title || 'Role'),
                company: comp,
                location: `${loc} (${country.toUpperCase()})`,
                workType: loc.toLowerCase().includes('remote') ? 'Remote' : 'Hybrid / Onsite',
                salary:
                  j.salary_min && j.salary_max
                    ? `${Math.round(Number(j.salary_min))} - ${Math.round(Number(j.salary_max))}`
                    : 'Competitive',
                platform: `Adzuna ${country.toUpperCase()}`,
                sourceMode: 'live-api' as const,
                applyUrl: String(j.redirect_url || ''),
                postedAt: String(j.created || 'Recent').slice(0, 10),
                description: desc.slice(0, 420),
                requiredSkills: extractSkillsFromText(`${j.title} ${desc}`),
              };
            });
          } catch {
            return [];
          }
        }),
      );
      return { jobs: countryResults.flat() };
    }

    if (platform.id === 'jooble') {
      const url = `https://jooble.org/api/${encodeURIComponent(platform.apiKey.trim())}`;
      const res = await fetchWithTimeout(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keywords: cleanRole,
          location: searchScope === 'worldwide' ? '' : cleanLoc || platform.region || '',
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { jobs?: Array<Record<string, unknown>> };
      const jobs: RawJob[] = (data.jobs || []).slice(0, 15).map((j, idx) => {
        const desc = stripHtml(j.snippet);
        return {
          id: `jooble-${j.id ?? idx}`,
          title: String(j.title || 'Role'),
          company: String(j.company || 'Company'),
          location: String(j.location || 'Worldwide'),
          workType: String(j.location || '').toLowerCase().includes('remote')
            ? 'Remote'
            : 'Onsite / Hybrid',
          salary: String(j.salary || 'Not specified'),
          platform: 'Jooble',
          sourceMode: 'live-api',
          applyUrl: String(j.link || ''),
          postedAt: String(j.updated || 'Recent').slice(0, 10),
          description: desc.slice(0, 420),
          requiredSkills: extractSkillsFromText(`${j.title} ${desc}`),
        };
      });
      return { jobs };
    }

    if (platform.id === 'custom' && platform.endpointUrl.trim()) {
      const headerName = platform.secondaryKey.trim() || 'Authorization';
      const headerVal =
        headerName.toLowerCase() === 'authorization' && !platform.apiKey.startsWith('Bearer ')
          ? `Bearer ${platform.apiKey.trim()}`
          : platform.apiKey.trim();
      const sep = platform.endpointUrl.includes('?') ? '&' : '?';
      const url = `${platform.endpointUrl.trim()}${sep}q=${encodeURIComponent(cleanRole)}`;
      const res = await fetchWithTimeout(url, {
        headers: platform.apiKey ? { [headerName]: headerVal } : {},
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const raw = (await res.json()) as unknown;
      const arr = Array.isArray(raw)
        ? raw
        : ((raw as { jobs?: unknown[]; data?: unknown[]; results?: unknown[] }).jobs ||
           (raw as { data?: unknown[] }).data ||
           (raw as { results?: unknown[] }).results ||
           []);
      const jobs: RawJob[] = (arr as Array<Record<string, unknown>>)
        .slice(0, 15)
        .map((j, idx) => ({
          id: `custom-${j.id ?? idx}`,
          title: String(j.title || j.job_title || 'Role'),
          company: String(j.company || j.employer || 'Company'),
          location: String(j.location || 'Remote'),
          workType: String(j.workType || 'Remote'),
          salary: String(j.salary || 'Competitive'),
          platform: platform.name,
          sourceMode: 'live-api',
          applyUrl: String(j.applyUrl || j.url || ''),
          postedAt: String(j.postedAt || 'Recent'),
          description: stripHtml(j.description).slice(0, 420),
          requiredSkills: Array.isArray(j.requiredSkills)
            ? j.requiredSkills.map(String)
            : extractSkillsFromText(`${j.title} ${j.description}`),
        }));
      return { jobs };
    }
  } catch (err) {
    return {
      jobs: [],
      error: `${platform.name}: ${err instanceof Error ? err.message : 'unreachable'}`,
    };
  }

  return { jobs: [] };
}

function scoreJobAgainstCV(job: RawJob, cv: GeneratedCV, preferenceHint = ''): MatchedJob {
  const cvSkillsLower = cv.skills.map((s) => s.toLowerCase());
  const cvTextBlob = [
    cv.headline,
    cv.summary,
    cv.skills.join(' '),
    cv.experience.map((e) => `${e.role} ${e.bullets.join(' ')}`).join(' '),
    cv.atsKeywords.join(' '),
    preferenceHint,
  ]
    .join(' ')
    .toLowerCase();

  const reqSkills =
    job.requiredSkills.length > 0
      ? job.requiredSkills
      : extractSkillsFromText(`${job.title} ${job.description}`);

  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];

  for (const skill of reqSkills) {
    const sl = skill.toLowerCase();
    if (
      cvSkillsLower.some((cs) => cs === sl || cs.includes(sl) || sl.includes(cs)) ||
      cvTextBlob.includes(sl)
    ) {
      matchedSkills.push(skill);
    } else {
      missingSkills.push(skill);
    }
  }

  const titleWords = job.title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(
      (w) =>
        w.length > 2 &&
        !['and', 'the', 'for', 'with', 'senior', 'lead', 'staff', 'remote'].includes(w),
    );
  const titleMatches = titleWords.filter((w) => cvTextBlob.includes(w)).length;
  const titleRatio = titleWords.length > 0 ? titleMatches / titleWords.length : 0.4;

  const skillRatio = reqSkills.length > 0 ? matchedSkills.length / reqSkills.length : 0.5;

  let prefBonus = 6;
  const locLower = `${cv.location} ${preferenceHint}`.toLowerCase();
  if (locLower.includes('remote') && job.workType.toLowerCase().includes('remote')) {
    prefBonus = 10;
  } else if (
    locLower.split(/[^a-z]+/).some((city) => city.length > 3 && job.location.toLowerCase().includes(city))
  ) {
    prefBonus = 10;
  }

  const rawScore = Math.round(skillRatio * 55 + titleRatio * 35 + prefBonus);
  const matchScore = Math.max(40, Math.min(98, rawScore));

  let fitTier: MatchedJob['fitTier'] = 'Good Fit';
  if (matchScore >= 85) fitTier = 'Top Pick';
  else if (matchScore >= 70) fitTier = 'Strong Fit';
  else if (matchScore < 55) fitTier = 'Stretch Role';

  const matchedSummary =
    matchedSkills.length > 0
      ? `Matches your skills in ${matchedSkills.slice(0, 5).join(', ')}`
      : `Aligns with your target role (${cv.headline})`;
  const gapSummary =
    missingSkills.length > 0
      ? `; posting also mentions ${missingSkills.slice(0, 3).join(', ')}.`
      : `; covers listed requirements.`;

  return {
    ...job,
    requiredSkills: reqSkills,
    matchScore,
    fitTier,
    matchedSkills,
    missingSkills,
    matchReason: `${matchedSummary}${gapSummary}`,
  };
}

export async function searchAndMatchJobs(params: {
  cv: GeneratedCV;
  platforms: JobPlatformConfig[];
  provider: AIProviderProfile;
  aiMode: AIMode;
  queryHint?: string;
  locationHint?: string;
  searchScope?: SearchScope;
  excludeJobKeys?: string[];
  skipExternalAI?: boolean;
}): Promise<{
  jobs: MatchedJob[];
  bestJobId: string | null;
  meta: SearchMeta;
  newlyShownKeys: string[];
}> {
  const {
    cv,
    platforms,
    provider,
    aiMode,
    queryHint,
    locationHint,
    searchScope = 'worldwide',
    excludeJobKeys = [],
    skipExternalAI,
  } = params;

  const query = (
    queryHint ||
    cv.headline ||
    cv.skills.slice(0, 3).join(' ') ||
    'Sales Manager'
  ).trim();
  const location = (locationHint || cv.location || '').trim();

  const enabledPlatforms = platforms.filter((p) => p.enabled);

  const platformPromise = Promise.all(
    enabledPlatforms.map((p) => queryPlatform(p, query, location, cv, searchScope)),
  );

  const briefPromise: Promise<AIResearchBrief | undefined> =
    aiMode === 'ai-research'
      ? buildJobResearchBrief({ cv, provider, queryHint: query, searchScope, skipExternalAI })
      : Promise.resolve(undefined);

  const [results, researchBrief] = await Promise.all([platformPromise, briefPromise]);

  const rawJobs: RawJob[] = [];
  const errors: string[] = [];

  results.forEach((r) => {
    if (r.jobs.length > 0) rawJobs.push(...r.jobs);
    if (r.error) errors.push(r.error);
  });

  const excludedSet = new Set(excludeJobKeys);
  const seenInBatch = new Set<string>();
  const freshJobs: RawJob[] = [];
  let excludedDuplicatesCount = 0;

  for (const job of rawJobs) {
    const keys = getJobDedupeKeys(job);
    const alreadyInBatch = keys.some((k) => seenInBatch.has(k));
    if (alreadyInBatch) continue;

    const alreadyShownEarlier = keys.some((k) => excludedSet.has(k));
    if (alreadyShownEarlier) {
      excludedDuplicatesCount += 1;
      continue;
    }

    keys.forEach((k) => seenInBatch.add(k));
    freshJobs.push(job);
  }

  const finalJobs = freshJobs
    .map((job) => scoreJobAgainstCV(job, cv, `${queryHint || ''} ${locationHint || ''}`))
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 18);

  const newlyShownKeys = finalJobs.flatMap((j) => getJobDedupeKeys(j));
  const liveCount = finalJobs.filter((j) => j.sourceMode === 'live-api').length;
  const webSearchCount = finalJobs.filter((j) => j.sourceMode === 'web-search').length;

  const meta: SearchMeta = {
    platformsQueried: enabledPlatforms.map((p) => p.name),
    liveResultsCount: liveCount,
    webSearchCount,
    excludedDuplicatesCount,
    searchScope,
    aiModeUsed: aiMode,
    providerUsed: provider.name,
    platformErrors: errors.length > 0 ? errors : undefined,
    researchBrief,
    notes:
      finalJobs.length > 0
        ? `Showing ${finalJobs.length} fresh non-repeated jobs across ${searchScope === 'worldwide' ? 'all countries worldwide' : location || 'target region'}.`
        : 'Use the direct Worldwide & Regional job links below, or run locally on your laptop to fetch live postings.',
  };

  return {
    jobs: finalJobs,
    bestJobId: finalJobs[0]?.id ?? null,
    meta,
    newlyShownKeys,
  };
}
