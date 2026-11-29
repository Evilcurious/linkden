import {
  AIMode,
  AIProviderProfile,
  AIResearchBrief,
  GeneratedCV,
  JobPlatformConfig,
  MatchedJob,
  SearchMeta,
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

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 6000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      headers: {
        'User-Agent': 'LinkDenCareerStudio/1.0',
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
  ];
  const lower = text.toLowerCase();
  return known.filter((s) => lower.includes(s.toLowerCase())).slice(0, 10);
}

function buildSearchTerms(cv: GeneratedCV, query: string): string[] {
  const words = `${query} ${cv.skills.slice(0, 4).join(' ')}`
    .toLowerCase()
    .replace(/[^a-z0-9+#.\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !['senior', 'junior', 'lead', 'staff', 'and', 'for', 'the', 'with'].includes(w));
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
): Promise<{ jobs: RawJob[]; error?: string }> {
  if (!platform.enabled) return { jobs: [] };
  if (platform.requiresKey && !platform.apiKey.trim()) {
    return { jobs: [], error: `${platform.name}: missing API key (skipped)` };
  }

  const terms = buildSearchTerms(cv, query);
  const shortQuery =
    query
      .replace(/senior|junior|lead|staff/gi, '')
      .trim()
      .split(/\s+/)
      .slice(0, 3)
      .join(' ') || cv.skills[0] || 'developer';

  try {
    if (platform.id === 'remotive') {
      const url = `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(shortQuery)}&limit=15`;
      let res = await fetchWithTimeout(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      let data = (await res.json()) as { jobs?: Array<Record<string, unknown>> };
      let list = data.jobs || [];

      // If strict query had 0 hits, try primary skill keyword on Remotive
      if (list.length === 0 && cv.skills[0]) {
        res = await fetchWithTimeout(
          `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(cv.skills[0])}&limit=15`,
        );
        if (res.ok) {
          data = (await res.json()) as { jobs?: Array<Record<string, unknown>> };
          list = data.jobs || [];
        }
      }

      const jobs: RawJob[] = list.slice(0, 10).map((j, idx) => {
        const desc = stripHtml(j.description);
        return {
          id: `remotive-${j.id ?? idx}`,
          title: String(j.title || 'Remote Role'),
          company: String(j.company_name || 'Company'),
          location: String(j.candidate_required_location || 'Remote'),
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
      const jobs: RawJob[] = filtered.slice(0, 10).map((j, idx) => {
        const desc = stripHtml(j.description);
        const tags = Array.isArray(j.tags) ? j.tags.map(String) : [];
        return {
          id: `arbeitnow-${j.slug ?? idx}`,
          title: String(j.title || 'Role'),
          company: String(j.company_name || 'Company'),
          location: String(j.location || (j.remote ? 'Remote' : 'Global')),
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
      const jobs: RawJob[] = filtered.slice(0, 10).map((j, idx) => {
        const desc = stripHtml(j.description);
        const tags = Array.isArray(j.tags) ? j.tags.map(String) : [];
        const minSal = j.salary_min ? `$${j.salary_min}` : '';
        const maxSal = j.salary_max ? `$${j.salary_max}` : '';
        return {
          id: `remoteok-${j.id ?? idx}`,
          title: String(j.position || 'Remote Role'),
          company: String(j.company || 'Company'),
          location: String(j.location || 'Remote'),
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
      const res = await fetchWithTimeout('https://www.themuse.com/api/public/jobs?page=1');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { results?: Array<Record<string, unknown>> };
      const filtered = (data.results || []).filter((j) =>
        matchesSearchTerms(`${j.name || ''} ${j.contents || ''}`, terms),
      );
      const jobs: RawJob[] = filtered.slice(0, 8).map((j, idx) => {
        const desc = stripHtml(j.contents);
        const comp = (j.company as { name?: string } | undefined)?.name || 'Company';
        const locs = Array.isArray(j.locations)
          ? (j.locations as Array<{ name?: string }>).map((l) => l.name).filter(Boolean).join(', ')
          : 'See listing';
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

    if (platform.id === 'jsearch') {
      const host = platform.secondaryKey.trim() || 'jsearch.p.rapidapi.com';
      const q = `${shortQuery} ${location}`.trim();
      const url = `https://${host}/search?query=${encodeURIComponent(q)}&num_pages=1`;
      const res = await fetchWithTimeout(url, {
        headers: {
          'x-rapidapi-key': platform.apiKey.trim(),
          'x-rapidapi-host': host,
        },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { data?: Array<Record<string, unknown>> };
      const jobs: RawJob[] = (data.data || []).slice(0, 10).map((j, idx) => {
        const desc = stripHtml(j.job_description);
        const minSal = j.job_min_salary ? `$${j.job_min_salary}` : '';
        const maxSal = j.job_max_salary ? `$${j.job_max_salary}` : '';
        return {
          id: `jsearch-${j.job_id ?? idx}`,
          title: String(j.job_title || 'Role'),
          company: String(j.employer_name || 'Company'),
          location: [j.job_city, j.job_country].filter(Boolean).join(', ') || 'See listing',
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
      const loc = location || platform.region || 'United States';
      const url = `https://serpapi.com/search.json?engine=google_jobs&q=${encodeURIComponent(shortQuery)}&location=${encodeURIComponent(loc)}&api_key=${encodeURIComponent(platform.apiKey.trim())}`;
      const res = await fetchWithTimeout(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { jobs_results?: Array<Record<string, unknown>> };
      const jobs: RawJob[] = (data.jobs_results || []).slice(0, 10).map((j, idx) => {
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
      const q = `(site:linkedin.com/jobs/view OR site:boards.greenhouse.io OR site:jobs.lever.co OR site:indeed.com/viewjob) "${shortQuery}" ${location || ''}`.trim();
      const res = await fetchWithTimeout('https://google.serper.dev/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-KEY': platform.apiKey.trim(),
        },
        body: JSON.stringify({ q, num: 10 }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { organic?: Array<Record<string, unknown>> };
      const jobs: RawJob[] = (data.organic || []).slice(0, 10).map((r, idx) => {
        const titleStr = String(r.title || 'Job Opening');
        const parts = titleStr.split(/\s[-|–]\s/);
        const link = String(r.link || '');
        const sourceTag = link.includes('linkedin.com')
          ? 'LinkedIn (Google)'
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
          location: location || 'See listing',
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
      const q = `hiring "${shortQuery}" ${cv.skills.slice(0, 3).join(' ')} job site:linkedin.com/jobs OR site:boards.greenhouse.io OR site:jobs.lever.co`;
      const res = await fetchWithTimeout('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: platform.apiKey.trim(),
          query: q,
          max_results: 10,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { results?: Array<Record<string, unknown>> };
      const jobs: RawJob[] = (data.results || []).slice(0, 10).map((r, idx) => {
        const titleStr = String(r.title || 'Job Opening');
        const parts = titleStr.split(/\s[-|–]\s/);
        const url = String(r.url || '');
        const content = stripHtml(r.content);
        return {
          id: `tavily-${idx}`,
          title: parts[0] || titleStr,
          company: parts[1] || 'See job page',
          location: location || 'See listing',
          workType: content.toLowerCase().includes('remote') ? 'Remote' : 'Hybrid / Onsite',
          salary: 'See listing',
          platform: url.includes('linkedin.com') ? 'LinkedIn (Tavily)' : 'Web Search (Tavily)',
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
      const country = (platform.region || 'us').toLowerCase();
      const appId = platform.secondaryKey.trim();
      const appKey = platform.apiKey.trim();
      if (!appId) return { jobs: [], error: 'Adzuna requires App ID in Secondary Key' };
      const url = `https://api.adzuna.com/v1/api/jobs/${encodeURIComponent(country)}/search/1?app_id=${encodeURIComponent(appId)}&app_key=${encodeURIComponent(appKey)}&results_per_page=10&what=${encodeURIComponent(shortQuery)}`;
      const res = await fetchWithTimeout(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { results?: Array<Record<string, unknown>> };
      const jobs: RawJob[] = (data.results || []).slice(0, 10).map((j, idx) => {
        const desc = stripHtml(j.description);
        const comp =
          (j.company as { display_name?: string } | undefined)?.display_name || 'Company';
        const loc =
          (j.location as { display_name?: string } | undefined)?.display_name ||
          country.toUpperCase();
        return {
          id: `adzuna-${j.id ?? idx}`,
          title: String(j.title || 'Role'),
          company: comp,
          location: loc,
          workType: loc.toLowerCase().includes('remote') ? 'Remote' : 'Hybrid / Onsite',
          salary:
            j.salary_min && j.salary_max
              ? `${Math.round(Number(j.salary_min))} - ${Math.round(Number(j.salary_max))}`
              : 'Competitive',
          platform: 'Adzuna',
          sourceMode: 'live-api',
          applyUrl: String(j.redirect_url || ''),
          postedAt: String(j.created || 'Recent').slice(0, 10),
          description: desc.slice(0, 420),
          requiredSkills: extractSkillsFromText(`${j.title} ${desc}`),
        };
      });
      return { jobs };
    }

    if (platform.id === 'jooble') {
      const url = `https://jooble.org/api/${encodeURIComponent(platform.apiKey.trim())}`;
      const res = await fetchWithTimeout(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keywords: shortQuery,
          location: location || platform.region || '',
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { jobs?: Array<Record<string, unknown>> };
      const jobs: RawJob[] = (data.jobs || []).slice(0, 10).map((j, idx) => {
        const desc = stripHtml(j.snippet);
        return {
          id: `jooble-${j.id ?? idx}`,
          title: String(j.title || 'Role'),
          company: String(j.company || 'Company'),
          location: String(j.location || 'See listing'),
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
      const url = `${platform.endpointUrl.trim()}${sep}q=${encodeURIComponent(shortQuery)}`;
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
        .slice(0, 10)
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
  const titleRatio = titleWords.length > 0 ? titleMatches / titleWords.length : 0.35;

  const skillRatio = reqSkills.length > 0 ? matchedSkills.length / reqSkills.length : 0.45;

  let prefBonus = 4;
  const prefLower = `${cv.location} ${preferenceHint}`.toLowerCase();
  if (prefLower.includes('remote') && job.workType.toLowerCase().includes('remote')) {
    prefBonus = 10;
  } else if (prefLower.includes('hybrid') && job.workType.toLowerCase().includes('hybrid')) {
    prefBonus = 9;
  }

  const rawScore = Math.round(skillRatio * 58 + titleRatio * 32 + prefBonus);
  const matchScore = Math.max(35, Math.min(98, rawScore));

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
      : `; covers listed technical requirements.`;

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
  skipExternalAI?: boolean;
}): Promise<{ jobs: MatchedJob[]; bestJobId: string | null; meta: SearchMeta }> {
  const { cv, platforms, provider, aiMode, queryHint, locationHint, skipExternalAI } = params;
  const query = (
    queryHint ||
    cv.headline ||
    cv.skills.slice(0, 3).join(' ') ||
    'Software Engineer'
  ).trim();
  const location = (locationHint || cv.location || '').trim();

  const enabledPlatforms = platforms.filter((p) => p.enabled);

  const platformPromise = Promise.all(
    enabledPlatforms.map((p) => queryPlatform(p, query, location, cv)),
  );

  const briefPromise: Promise<AIResearchBrief | undefined> =
    aiMode === 'ai-research'
      ? buildJobResearchBrief({ cv, provider, queryHint: query, skipExternalAI })
      : Promise.resolve(undefined);

  const [results, researchBrief] = await Promise.all([platformPromise, briefPromise]);

  const rawJobs: RawJob[] = [];
  const errors: string[] = [];

  results.forEach((r) => {
    if (r.jobs.length > 0) rawJobs.push(...r.jobs);
    if (r.error) errors.push(r.error);
  });

  // Deduplicate by title + company
  const uniqueMap = new Map<string, RawJob>();
  for (const job of rawJobs) {
    const key = `${job.title.toLowerCase()}::${job.company.toLowerCase()}`;
    if (!uniqueMap.has(key)) uniqueMap.set(key, job);
  }

  const finalJobs = Array.from(uniqueMap.values())
    .map((job) => scoreJobAgainstCV(job, cv, `${queryHint || ''} ${locationHint || ''}`))
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 15);

  const liveCount = finalJobs.filter((j) => j.sourceMode === 'live-api').length;
  const webSearchCount = finalJobs.filter((j) => j.sourceMode === 'web-search').length;

  const meta: SearchMeta = {
    platformsQueried: enabledPlatforms.map((p) => p.name),
    liveResultsCount: liveCount,
    webSearchCount,
    aiModeUsed: aiMode,
    providerUsed: provider.name,
    platformErrors: errors.length > 0 ? errors : undefined,
    researchBrief,
    notes:
      finalJobs.length > 0
        ? `Showing ${finalJobs.length} real online job postings fetched from live platforms.`
        : 'No live job results were returned from the enabled platforms (check network connectivity or add API keys in Settings → Job Platform APIs).',
  };

  return {
    jobs: finalJobs,
    bestJobId: finalJobs[0]?.id ?? null,
    meta,
  };
}
