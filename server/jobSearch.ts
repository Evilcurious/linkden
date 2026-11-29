import {
  AIMode,
  AIProviderProfile,
  AIResearchBrief,
  GeneratedCV,
  JobPlatformConfig,
  MatchedJob,
  SearchMeta,
} from '../shared/types.js';
import { researchJobsWithAI } from './aiClient.js';

interface RawJob {
  id: string;
  title: string;
  company: string;
  location: string;
  workType: string;
  salary: string;
  platform: string;
  sourceMode: 'live-api' | 'ai-research' | 'smart-index';
  applyUrl: string;
  postedAt: string;
  description: string;
  requiredSkills: string[];
}

const SMART_JOB_INDEX: RawJob[] = [
  {
    id: 'sj-101',
    title: 'Senior Full-Stack Engineer (TypeScript & React)',
    company: 'Veridian Cloud',
    location: 'Remote (Global / US-Friendly)',
    workType: 'Remote',
    salary: '$155,000 - $185,000',
    platform: 'Smart Job Index',
    sourceMode: 'smart-index',
    applyUrl: 'https://careers.veridiancloud.example.com/jobs/senior-fullstack-ts',
    postedAt: '1 day ago',
    description:
      'Build high-throughput SaaS workflows using TypeScript, React, Next.js, Node.js, and PostgreSQL. Own end-to-end product architecture, GraphQL/REST APIs, Redis caching, and AWS cloud deployments.',
    requiredSkills: ['TypeScript', 'React', 'Next.js', 'Node.js', 'PostgreSQL', 'AWS', 'REST APIs', 'Docker'],
  },
  {
    id: 'sj-102',
    title: 'Staff Product Engineer — AI Workflows',
    company: 'PromptForge AI',
    location: 'San Francisco, CA / Remote',
    workType: 'Remote',
    salary: '$165,000 - $195,000',
    platform: 'Smart Job Index',
    sourceMode: 'smart-index',
    applyUrl: 'https://promptforge.example.com/apply/staff-product-engineer',
    postedAt: '2 days ago',
    description:
      'Design and ship LLM-powered developer and enterprise tools using TypeScript, React, Python, Node.js, and modern vector/document pipelines. Strong focus on UX polish and API latency.',
    requiredSkills: ['TypeScript', 'React', 'Python', 'Node.js', 'Tailwind CSS', 'PostgreSQL', 'CI/CD'],
  },
  {
    id: 'sj-103',
    title: 'Full-Stack Software Engineer (Next.js / GraphQL)',
    company: 'LumenPay FinTech',
    location: 'New York, NY (Hybrid)',
    workType: 'Hybrid',
    salary: '$140,000 - $168,000',
    platform: 'Smart Job Index',
    sourceMode: 'smart-index',
    applyUrl: 'https://lumenpay.example.com/careers/fullstack-nextjs',
    postedAt: '3 days ago',
    description:
      'Develop real-time merchant dashboards and payment APIs with Next.js, TypeScript, GraphQL, Node.js, and Dockerized microservices.',
    requiredSkills: ['Next.js', 'TypeScript', 'GraphQL', 'Node.js', 'React', 'Docker', 'PostgreSQL'],
  },
  {
    id: 'sj-104',
    title: 'Backend Platform Engineer (Node.js & AWS)',
    company: 'ScaleMesh Infrastructure',
    location: 'Remote',
    workType: 'Remote',
    salary: '$148,000 - $172,000',
    platform: 'Smart Job Index',
    sourceMode: 'smart-index',
    applyUrl: 'https://scalemesh.example.com/jobs/backend-platform',
    postedAt: '4 days ago',
    description:
      'Scale distributed APIs and event-driven systems using Node.js, TypeScript, PostgreSQL, Kubernetes, Terraform, and AWS.',
    requiredSkills: ['Node.js', 'TypeScript', 'PostgreSQL', 'AWS', 'Docker', 'Kubernetes', 'Terraform'],
  },
  {
    id: 'sj-105',
    title: 'Frontend Architect — Design Systems & React',
    company: 'CanvasFlow',
    location: 'Austin, TX / Remote',
    workType: 'Remote',
    salary: '$145,000 - $170,000',
    platform: 'Smart Job Index',
    sourceMode: 'smart-index',
    applyUrl: 'https://canvasflow.example.com/careers/frontend-architect',
    postedAt: '2 days ago',
    description:
      'Lead frontend architecture, component design systems, accessibility, and performance optimization with React, TypeScript, Next.js, and Tailwind CSS.',
    requiredSkills: ['React', 'TypeScript', 'Next.js', 'Tailwind CSS', 'CI/CD', 'GraphQL'],
  },
  {
    id: 'sj-201',
    title: 'Senior Data & Product Analyst',
    company: 'Northstar Commerce',
    location: 'London, UK (Hybrid / Remote)',
    workType: 'Hybrid',
    salary: '$105,000 - $128,000',
    platform: 'Smart Job Index',
    sourceMode: 'smart-index',
    applyUrl: 'https://northstar.example.com/jobs/senior-data-analyst',
    postedAt: '1 day ago',
    description:
      'Own product funnel analytics, A/B experimentation, cohort retention modeling, and executive KPI reporting in SQL, Snowflake, dbt, Python, and Power BI / Looker.',
    requiredSkills: ['SQL', 'Python', 'Snowflake', 'dbt', 'Power BI', 'A/B Testing', 'Looker'],
  },
  {
    id: 'sj-202',
    title: 'Business Intelligence & Revenue Analyst',
    company: 'ClearLedger SaaS',
    location: 'Remote (EMEA / US)',
    workType: 'Remote',
    salary: '$95,000 - $118,000',
    platform: 'Smart Job Index',
    sourceMode: 'smart-index',
    applyUrl: 'https://clearledger.example.com/apply/bi-revenue-analyst',
    postedAt: '3 days ago',
    description:
      'Build ARR/NRR dashboards, financial forecasting models, and automated BI reporting pipelines using SQL, Excel, Tableau, Power BI, and dbt.',
    requiredSkills: ['SQL', 'Excel', 'Power BI', 'Tableau', 'dbt', 'Statistics'],
  },
  {
    id: 'sj-203',
    title: 'Analytics Engineer (dbt + Snowflake)',
    company: 'MetricPulse',
    location: 'Remote',
    workType: 'Remote',
    salary: '$115,000 - $140,000',
    platform: 'Smart Job Index',
    sourceMode: 'smart-index',
    applyUrl: 'https://metricpulse.example.com/jobs/analytics-engineer',
    postedAt: '2 days ago',
    description:
      'Transform raw event streams into clean warehouse models with dbt, Snowflake, SQL, Python, and Looker.',
    requiredSkills: ['SQL', 'dbt', 'Snowflake', 'Python', 'Looker', 'CI/CD'],
  },
  {
    id: 'sj-301',
    title: 'Machine Learning / AI Application Engineer',
    company: 'SynapseWorks',
    location: 'Remote',
    workType: 'Remote',
    salary: '$155,000 - $190,000',
    platform: 'Smart Job Index',
    sourceMode: 'smart-index',
    applyUrl: 'https://synapseworks.example.com/careers/ai-app-engineer',
    postedAt: '1 day ago',
    description:
      'Productionize RAG systems, structured extraction agents, and eval harnesses using Python, FastAPI, TypeScript, Docker, and cloud GPUs.',
    requiredSkills: ['Python', 'TypeScript', 'FastAPI', 'LLMs', 'RAG', 'Docker', 'AWS'],
  },
  {
    id: 'sj-302',
    title: 'DevOps & Cloud Reliability Engineer',
    company: 'AegisCloud',
    location: 'Toronto / Remote',
    workType: 'Remote',
    salary: '$135,000 - $165,000',
    platform: 'Smart Job Index',
    sourceMode: 'smart-index',
    applyUrl: 'https://aegiscloud.example.com/jobs/devops-sre',
    postedAt: '5 days ago',
    description:
      'Manage multi-region Kubernetes clusters, Terraform IaC, GitHub Actions CI/CD, observability, and AWS security posture.',
    requiredSkills: ['AWS', 'Docker', 'Kubernetes', 'Terraform', 'CI/CD', 'Linux', 'Python'],
  },
  {
    id: 'sj-401',
    title: 'Senior Product Manager — B2B SaaS',
    company: 'OrbitFlow',
    location: 'Remote',
    workType: 'Remote',
    salary: '$140,000 - $170,000',
    platform: 'Smart Job Index',
    sourceMode: 'smart-index',
    applyUrl: 'https://orbitflow.example.com/jobs/senior-pm',
    postedAt: '2 days ago',
    description:
      'Lead roadmap strategy, customer discovery, PRDs, SQL/funnel metrics, and cross-functional launches for workflow automation products.',
    requiredSkills: ['Product Strategy', 'Roadmapping', 'SQL', 'A/B Testing', 'Agile', 'User Research'],
  },
  {
    id: 'sj-402',
    title: 'Senior UI/UX Product Designer',
    company: 'StudioMint',
    location: 'Remote / Hybrid',
    workType: 'Remote',
    salary: '$125,000 - $155,000',
    platform: 'Smart Job Index',
    sourceMode: 'smart-index',
    applyUrl: 'https://studiomint.example.com/careers/product-designer',
    postedAt: '3 days ago',
    description:
      'Craft intuitive SaaS interfaces, Figma design systems, interactive prototypes, and user research syntheses alongside engineering.',
    requiredSkills: ['Figma', 'Design Systems', 'UX Research', 'Prototyping', 'UI Design', 'Accessibility'],
  },
  {
    id: 'sj-501',
    title: 'Digital Marketing & Growth Lead',
    company: 'VelocityGrowth',
    location: 'Remote',
    workType: 'Remote',
    salary: '$90,000 - $115,000',
    platform: 'Smart Job Index',
    sourceMode: 'smart-index',
    applyUrl: 'https://velocitygrowth.example.com/jobs/growth-lead',
    postedAt: '4 days ago',
    description:
      'Drive paid acquisition, SEO, lifecycle CRM automation, conversion rate optimization, and attribution analytics.',
    requiredSkills: ['SEO', 'Google Ads', 'Meta Ads', 'HubSpot', 'Analytics', 'A/B Testing', 'Copywriting'],
  },
];

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 4500): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function extractSkillsFromText(text: string): string[] {
  const known = [
    'TypeScript', 'JavaScript', 'React', 'Next.js', 'Node.js', 'Python', 'Java', 'Go', 'Rust',
    'SQL', 'PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'Snowflake', 'dbt', 'GraphQL', 'REST APIs',
    'AWS', 'GCP', 'Azure', 'Docker', 'Kubernetes', 'Terraform', 'CI/CD', 'Tailwind CSS',
    'Power BI', 'Tableau', 'Looker', 'Excel', 'A/B Testing', 'Statistics', 'FastAPI', 'Django',
    'Figma', 'Design Systems', 'Product Strategy', 'SEO', 'HubSpot', 'LLMs', 'RAG', 'Git',
  ];
  const lower = text.toLowerCase();
  return known.filter((s) => lower.includes(s.toLowerCase())).slice(0, 8);
}

async function queryPlatform(
  platform: JobPlatformConfig,
  query: string,
  location: string,
): Promise<{ jobs: RawJob[]; error?: string }> {
  if (!platform.enabled) return { jobs: [] };
  if (platform.requiresKey && !platform.apiKey.trim()) {
    return { jobs: [], error: `${platform.name}: missing API key` };
  }

  try {
    if (platform.id === 'remotive') {
      const url = `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(query)}&limit=8`;
      const res = await fetchWithTimeout(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { jobs?: Array<Record<string, unknown>> };
      const jobs: RawJob[] = (data.jobs || []).slice(0, 6).map((j, idx) => {
        const desc = String(j.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        return {
          id: `remotive-${j.id ?? idx}`,
          title: String(j.title || 'Remote Role'),
          company: String(j.company_name || 'Company'),
          location: String(j.candidate_required_location || 'Remote'),
          workType: 'Remote',
          salary: String(j.salary || 'Competitive'),
          platform: 'Remotive',
          sourceMode: 'live-api',
          applyUrl: String(j.url || ''),
          postedAt: String(j.publication_date || 'Recent').slice(0, 10),
          description: desc.slice(0, 400),
          requiredSkills: extractSkillsFromText(`${j.title} ${desc}`),
        };
      });
      return { jobs };
    }

    if (platform.id === 'jsearch') {
      const host = platform.secondaryKey.trim() || 'jsearch.p.rapidapi.com';
      const q = `${query} ${location}`.trim();
      const url = `https://${host}/search?query=${encodeURIComponent(q)}&num_pages=1`;
      const res = await fetchWithTimeout(url, {
        headers: {
          'x-rapidapi-key': platform.apiKey.trim(),
          'x-rapidapi-host': host,
        },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { data?: Array<Record<string, unknown>> };
      const jobs: RawJob[] = (data.data || []).slice(0, 6).map((j, idx) => {
        const desc = String(j.job_description || '').slice(0, 400);
        const minSal = j.job_min_salary ? `$${j.job_min_salary}` : '';
        const maxSal = j.job_max_salary ? `$${j.job_max_salary}` : '';
        return {
          id: `jsearch-${j.job_id ?? idx}`,
          title: String(j.job_title || 'Role'),
          company: String(j.employer_name || 'Company'),
          location: [j.job_city, j.job_country].filter(Boolean).join(', ') || 'See listing',
          workType: j.job_is_remote ? 'Remote' : 'Onsite / Hybrid',
          salary: minSal && maxSal ? `${minSal} - ${maxSal}` : 'Not disclosed',
          platform: 'JSearch (RapidAPI)',
          sourceMode: 'live-api',
          applyUrl: String(j.job_apply_link || ''),
          postedAt: String(j.job_posted_at_datetime_utc || 'Recent').slice(0, 10),
          description: desc,
          requiredSkills: extractSkillsFromText(`${j.job_title} ${desc}`),
        };
      });
      return { jobs };
    }

    if (platform.id === 'adzuna') {
      const country = (platform.region || 'us').toLowerCase();
      const appId = platform.secondaryKey.trim();
      const appKey = platform.apiKey.trim();
      if (!appId) return { jobs: [], error: 'Adzuna requires App ID in Secondary Key' };
      const url = `https://api.adzuna.com/v1/api/jobs/${encodeURIComponent(country)}/search/1?app_id=${encodeURIComponent(appId)}&app_key=${encodeURIComponent(appKey)}&results_per_page=6&what=${encodeURIComponent(query)}`;
      const res = await fetchWithTimeout(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { results?: Array<Record<string, unknown>> };
      const jobs: RawJob[] = (data.results || []).slice(0, 6).map((j, idx) => {
        const desc = String(j.description || '').slice(0, 400);
        const comp = (j.company as { display_name?: string } | undefined)?.display_name || 'Company';
        const loc = (j.location as { display_name?: string } | undefined)?.display_name || country.toUpperCase();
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
          description: desc,
          requiredSkills: extractSkillsFromText(`${j.title} ${desc}`),
        };
      });
      return { jobs };
    }

    if (platform.id === 'serpapi') {
      const loc = location || platform.region || 'United States';
      const url = `https://serpapi.com/search.json?engine=google_jobs&q=${encodeURIComponent(query)}&location=${encodeURIComponent(loc)}&api_key=${encodeURIComponent(platform.apiKey.trim())}`;
      const res = await fetchWithTimeout(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { jobs_results?: Array<Record<string, unknown>> };
      const jobs: RawJob[] = (data.jobs_results || []).slice(0, 6).map((j, idx) => {
        const desc = String(j.description || '').slice(0, 400);
        const applyOpts = j.apply_options as Array<{ link?: string }> | undefined;
        return {
          id: `serp-${idx}`,
          title: String(j.title || 'Role'),
          company: String(j.company_name || 'Company'),
          location: String(j.location || loc),
          workType: String(j.location || '').toLowerCase().includes('remote') ? 'Remote' : 'Hybrid / Onsite',
          salary: 'See listing',
          platform: 'SerpAPI (Google Jobs)',
          sourceMode: 'live-api',
          applyUrl: String(applyOpts?.[0]?.link || j.share_link || ''),
          postedAt: 'Recent',
          description: desc,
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
        body: JSON.stringify({ keywords: query, location: location || platform.region || '' }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { jobs?: Array<Record<string, unknown>> };
      const jobs: RawJob[] = (data.jobs || []).slice(0, 6).map((j, idx) => {
        const desc = String(j.snippet || '').replace(/<[^>]+>/g, ' ').slice(0, 400);
        return {
          id: `jooble-${j.id ?? idx}`,
          title: String(j.title || 'Role'),
          company: String(j.company || 'Company'),
          location: String(j.location || 'See listing'),
          workType: String(j.location || '').toLowerCase().includes('remote') ? 'Remote' : 'Onsite / Hybrid',
          salary: String(j.salary || 'Not specified'),
          platform: 'Jooble',
          sourceMode: 'live-api',
          applyUrl: String(j.link || ''),
          postedAt: String(j.updated || 'Recent').slice(0, 10),
          description: desc,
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
      const url = `${platform.endpointUrl.trim()}${sep}q=${encodeURIComponent(query)}`;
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
      const jobs: RawJob[] = (arr as Array<Record<string, unknown>>).slice(0, 6).map((j, idx) => ({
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
        description: String(j.description || '').slice(0, 400),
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

  const reqSkills = job.requiredSkills.length > 0 ? job.requiredSkills : extractSkillsFromText(`${job.title} ${job.description}`);

  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];

  for (const skill of reqSkills) {
    const sl = skill.toLowerCase();
    if (cvSkillsLower.some((cs) => cs === sl || cs.includes(sl) || sl.includes(cs)) || cvTextBlob.includes(sl)) {
      matchedSkills.push(skill);
    } else {
      missingSkills.push(skill);
    }
  }

  const titleWords = job.title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !['and', 'the', 'for', 'with', 'senior', 'lead', 'staff'].includes(w));
  const titleMatches = titleWords.filter((w) => cvTextBlob.includes(w)).length;
  const titleRatio = titleWords.length > 0 ? titleMatches / titleWords.length : 0.4;

  const skillRatio = reqSkills.length > 0 ? matchedSkills.length / reqSkills.length : 0.5;

  let prefBonus = 4;
  const prefLower = `${cv.location} ${preferenceHint}`.toLowerCase();
  if (prefLower.includes('remote') && job.workType.toLowerCase().includes('remote')) {
    prefBonus = 10;
  } else if (prefLower.includes('hybrid') && job.workType.toLowerCase().includes('hybrid')) {
    prefBonus = 9;
  }

  const rawScore = Math.round(skillRatio * 60 + titleRatio * 30 + prefBonus);
  const matchScore = Math.max(42, Math.min(98, rawScore));

  let fitTier: MatchedJob['fitTier'] = 'Good Fit';
  if (matchScore >= 85) fitTier = 'Top Pick';
  else if (matchScore >= 72) fitTier = 'Strong Fit';
  else if (matchScore < 58) fitTier = 'Stretch Role';

  const matchedSummary =
    matchedSkills.length > 0
      ? `Strong alignment on ${matchedSkills.slice(0, 4).join(', ')}`
      : `Relevant role alignment with ${cv.headline}`;
  const gapSummary =
    missingSkills.length > 0
      ? `; consider highlighting or brushing up on ${missingSkills.slice(0, 2).join(', ')}.`
      : `; covers all listed core requirements.`;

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
  const query = (queryHint || cv.headline || cv.skills.slice(0, 3).join(' ') || 'Software Engineer').trim();
  const location = (locationHint || cv.location || '').trim();

  const enabledPlatforms = platforms.filter((p) => p.enabled);

  const platformPromise = Promise.all(
    enabledPlatforms.map((p) => queryPlatform(p, query, location)),
  );

  const aiResearchPromise: Promise<{
    researchedJobs: MatchedJob[];
    researchBrief?: AIResearchBrief;
  }> =
    aiMode === 'ai-research'
      ? researchJobsWithAI({ cv, provider, queryHint: query, skipExternalAI })
      : Promise.resolve({ researchedJobs: [], researchBrief: undefined });

  const [results, aiResearch] = await Promise.all([platformPromise, aiResearchPromise]);

  const liveJobs: RawJob[] = [];
  const errors: string[] = [];

  results.forEach((r) => {
    if (r.jobs.length > 0) liveJobs.push(...r.jobs);
    if (r.error) errors.push(r.error);
  });

  const combinedRaw: RawJob[] = [...liveJobs];
  const seenKeys = new Set(liveJobs.map((j) => `${j.title.toLowerCase()}::${j.company.toLowerCase()}`));

  for (const sj of SMART_JOB_INDEX) {
    const key = `${sj.title.toLowerCase()}::${sj.company.toLowerCase()}`;
    if (!seenKeys.has(key)) {
      combinedRaw.push(sj);
      seenKeys.add(key);
    }
  }

  const scoredStandard = combinedRaw.map((job) =>
    scoreJobAgainstCV(job, cv, `${queryHint || ''} ${locationHint || ''}`),
  );

  // Merge AI-Researched jobs when in AI Research mode
  const allMatched: MatchedJob[] = [...aiResearch.researchedJobs];
  for (const j of scoredStandard) {
    const key = `${j.title.toLowerCase()}::${j.company.toLowerCase()}`;
    if (!allMatched.some((m) => `${m.title.toLowerCase()}::${m.company.toLowerCase()}` === key)) {
      allMatched.push(j);
    }
  }

  const finalJobs = allMatched
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 10);

  const liveCount = finalJobs.filter((j) => j.sourceMode === 'live-api').length;
  const aiResearchCount = finalJobs.filter((j) => j.sourceMode === 'ai-research').length;
  const smartCount = finalJobs.filter((j) => j.sourceMode === 'smart-index').length;

  const meta: SearchMeta = {
    platformsQueried: enabledPlatforms.map((p) => p.name),
    liveResultsCount: liveCount,
    aiResearchCount,
    smartIndexCount: smartCount,
    aiModeUsed: aiMode,
    providerUsed: provider.name,
    researchBrief: aiResearch.researchBrief,
    notes:
      errors.length > 0
        ? `Live API notice: ${errors.join(' | ')}. Supplemented with ${aiResearchCount > 0 ? 'AI Job Research & ' : ''}Smart Job Index.`
        : liveCount === 0
          ? `${aiResearchCount > 0 ? 'AI Job Research + ' : ''}Smart Job Index active (enable/configure Job Platform API keys in Settings for external live feeds).`
          : undefined,
  };

  return {
    jobs: finalJobs,
    bestJobId: finalJobs[0]?.id ?? null,
    meta,
  };
}
