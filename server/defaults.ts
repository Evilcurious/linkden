import {
  AIProviderProfile,
  AppSettings,
  AutoPromptPreset,
  CandidatePreset,
  JobPlatformConfig,
} from '../shared/types.js';

export const DEFAULT_AI_PROVIDERS: AIProviderProfile[] = [
  {
    id: 'ai-smart-builtin',
    name: 'Local Smart Engine',
    providerType: 'smart-builtin',
    apiKey: '',
    baseUrl: '',
    model: 'smart-local-engine',
    availableModels: ['smart-local-engine'],
    temperature: 0.4,
    customHeaders: '',
  },
  {
    id: 'ai-openai-default',
    name: 'OpenAI',
    providerType: 'openai',
    apiKey: '',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    availableModels: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1'],
    temperature: 0.4,
    customHeaders: '',
  },
  {
    id: 'ai-openrouter-default',
    name: 'OpenRouter',
    providerType: 'openrouter',
    apiKey: '',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/gpt-4o-mini',
    availableModels: [
      'openai/gpt-4o-mini',
      'anthropic/claude-3.5-sonnet',
      'google/gemini-2.5-flash',
      'deepseek/deepseek-chat',
    ],
    temperature: 0.4,
    customHeaders: '',
  },
];

export const DEFAULT_JOB_PLATFORMS: JobPlatformConfig[] = [
  {
    id: 'rozee',
    name: 'Rozee.pk (Pakistan Jobs)',
    enabled: true,
    requiresKey: false,
    apiKey: '',
    secondaryKey: '',
    endpointUrl: 'https://www.rozee.pk/job/jsearch/q',
    region: 'Pakistan',
    description:
      'Live job search on Rozee.pk (Lahore, Karachi, Islamabad & nationwide Pakistan roles — no key needed).',
  },
  {
    id: 'indeed_pk',
    name: 'Indeed Pakistan (pk.indeed.com)',
    enabled: true,
    requiresKey: false,
    apiKey: '',
    secondaryKey: '',
    endpointUrl: 'https://pk.indeed.com/jobs',
    region: 'Pakistan',
    description:
      'Searches Indeed Pakistan listings by role and city (Lahore, Karachi, Islamabad — no key needed).',
  },
  {
    id: 'mustakbil',
    name: 'Mustakbil.com (Pakistan Jobs)',
    enabled: true,
    requiresKey: false,
    apiKey: '',
    secondaryKey: '',
    endpointUrl: 'https://www.mustakbil.com/jobs/search',
    region: 'Pakistan',
    description:
      'Searches Mustakbil.com Pakistan jobs across tech, sales, finance & management (no key needed).',
  },
  {
    id: 'jsearch',
    name: 'JSearch (LinkedIn, Indeed, Glassdoor)',
    enabled: false,
    requiresKey: true,
    apiKey: '',
    secondaryKey: 'jsearch.p.rapidapi.com',
    endpointUrl: 'https://jsearch.p.rapidapi.com/search',
    region: 'us',
    description:
      'Real LinkedIn, Indeed, Glassdoor & ZipRecruiter job listings via RapidAPI key.',
  },
  {
    id: 'serpapi',
    name: 'SerpAPI (Google Jobs)',
    enabled: false,
    requiresKey: true,
    apiKey: '',
    secondaryKey: '',
    endpointUrl: 'https://serpapi.com/search.json',
    region: 'United States',
    description:
      'Real Google Jobs results aggregating LinkedIn, Greenhouse, Lever & company boards.',
  },
  {
    id: 'serper',
    name: 'Serper.dev (Google Search Jobs)',
    enabled: false,
    requiresKey: true,
    apiKey: '',
    secondaryKey: '',
    endpointUrl: 'https://google.serper.dev/search',
    region: 'us',
    description:
      'Real Google Search API querying LinkedIn, Greenhouse, Lever & Indeed job pages.',
  },
  {
    id: 'tavily',
    name: 'Tavily AI Job Search',
    enabled: false,
    requiresKey: true,
    apiKey: '',
    secondaryKey: '',
    endpointUrl: 'https://api.tavily.com/search',
    region: 'Global',
    description:
      'AI-powered real web search for live open positions across LinkedIn & company career sites.',
  },
  {
    id: 'adzuna',
    name: 'Adzuna Jobs API',
    enabled: false,
    requiresKey: true,
    apiKey: '',
    secondaryKey: '',
    endpointUrl: 'https://api.adzuna.com/v1/api/jobs',
    region: 'us',
    description: 'Requires Adzuna App Key (Primary) and App ID (Secondary Key).',
  },
  {
    id: 'jooble',
    name: 'Jooble API',
    enabled: false,
    requiresKey: true,
    apiKey: '',
    secondaryKey: '',
    endpointUrl: 'https://jooble.org/api',
    region: 'Remote',
    description: 'Global job aggregator API supporting keyword and location search.',
  },
  {
    id: 'remotive',
    name: 'Remotive (Live Remote Jobs)',
    enabled: true,
    requiresKey: false,
    apiKey: '',
    secondaryKey: '',
    endpointUrl: 'https://remotive.com/api/remote-jobs',
    region: 'Remote',
    description: 'Real public remote tech, product, data & marketing jobs (no key required).',
  },
  {
    id: 'arbeitnow',
    name: 'Arbeitnow (Live Tech & Remote)',
    enabled: true,
    requiresKey: false,
    apiKey: '',
    secondaryKey: '',
    endpointUrl: 'https://www.arbeitnow.com/api/job-board-api',
    region: 'Global / Remote',
    description: 'Real live job board feed with direct apply URLs (no key required).',
  },
  {
    id: 'remoteok',
    name: 'RemoteOK (Live Remote Feed)',
    enabled: true,
    requiresKey: false,
    apiKey: '',
    secondaryKey: '',
    endpointUrl: 'https://remoteok.com/api',
    region: 'Remote',
    description: 'Real live remote job listings from RemoteOK (no key required).',
  },
  {
    id: 'themuse',
    name: 'The Muse (Live Company Jobs)',
    enabled: true,
    requiresKey: false,
    apiKey: '',
    secondaryKey: '',
    endpointUrl: 'https://www.themuse.com/api/public/jobs',
    region: 'Global',
    description: 'Real public company career postings from The Muse (no key required).',
  },
  {
    id: 'himalayas',
    name: 'Himalayas (Worldwide Remote Jobs)',
    enabled: true,
    requiresKey: false,
    apiKey: '',
    secondaryKey: '',
    endpointUrl: 'https://himalayas.app/jobs/api',
    region: 'Worldwide',
    description: 'Worldwide remote roles across engineering, sales, marketing, product & ops (no key needed).',
  },
  {
    id: 'jobicy',
    name: 'Jobicy (Global Remote Feed)',
    enabled: true,
    requiresKey: false,
    apiKey: '',
    secondaryKey: '',
    endpointUrl: 'https://jobicy.com/api/v2/remote-jobs',
    region: 'Worldwide',
    description: 'Global remote positions across all countries and industries (no key needed).',
  },
  {
    id: 'custom',
    name: 'Custom Job Search API',
    enabled: false,
    requiresKey: true,
    apiKey: '',
    secondaryKey: 'Authorization',
    endpointUrl: '',
    region: 'Global',
    description: 'Any REST endpoint returning JSON jobs array (supports Bearer/header auth).',
  },
];

export const DEFAULT_CANDIDATE_PRESETS: CandidatePreset[] = [
  {
    id: 'preset-fullstack',
    presetName: 'Full-Stack Software Engineer',
    fullName: 'Aarav Mehta',
    email: 'aarav.mehta@example.com',
    phone: '+1 (415) 555-0194',
    location: 'San Francisco, CA (Open to Remote)',
    linkedin: 'https://linkedin.com/in/aaravmehta-dev',
    portfolio: 'https://github.com/aaravmehta',
    targetRole: 'Senior Full-Stack Engineer',
    experienceLevel: 'Senior (5+ years)',
    yearsOfExperience: '6',
    workPreference: 'Remote',
    salaryExpectation: '$145,000 - $175,000',
    summary:
      'Product-minded Full-Stack Engineer with 6 years of experience building scalable TypeScript, React, Next.js, and Node.js applications, cloud APIs, and AI-assisted workflows.',
    skills: [
      'TypeScript',
      'React',
      'Next.js',
      'Node.js',
      'PostgreSQL',
      'Python',
      'GraphQL',
      'Docker',
      'AWS',
      'Tailwind CSS',
      'CI/CD',
      'REST APIs',
    ],
    experience: `Senior Full-Stack Engineer | NovaCloud Systems | 2022 - Present
- Architected multi-tenant SaaS dashboard in React, TypeScript, and Node.js serving 85k+ monthly users.
- Reduced API p95 latency by 42% through PostgreSQL query tuning and Redis caching.
- Led integration of LLM document extraction pipelines and automated CI/CD deployments on AWS.

Full-Stack Developer | BrightStack Labs | 2019 - 2022
- Built customer analytics portals and REST/GraphQL microservices using Next.js and Express.
- Collaborated with product and design teams to ship 14+ major feature releases with 99.95% uptime.`,
    education: 'B.S. in Computer Science — University of California, Davis (2019)',
    certifications: 'AWS Certified Developer – Associate',
    customNotes: 'Available with 2 weeks notice. Authorized to work globally for remote teams.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'preset-data-analyst',
    presetName: 'Data & Business Intelligence Analyst',
    fullName: 'Zara Khan',
    email: 'zara.khan@example.com',
    phone: '+44 7700 900412',
    location: 'London, UK / Remote',
    linkedin: 'https://linkedin.com/in/zarakhan-data',
    portfolio: 'https://zarakhan-analytics.example.com',
    targetRole: 'Senior Data Analyst',
    experienceLevel: 'Mid-Senior (4+ years)',
    yearsOfExperience: '4',
    workPreference: 'Hybrid',
    salaryExpectation: '$95,000 - $120,000',
    summary:
      'Analytical Data & BI Specialist with 4+ years turning complex product, revenue, and funnel datasets into executive dashboards, SQL pipelines, and growth experiments.',
    skills: [
      'SQL',
      'Python',
      'Power BI',
      'Tableau',
      'Excel',
      'dbt',
      'Snowflake',
      'A/B Testing',
      'Statistics',
      'Looker',
    ],
    experience: `Data Analyst | FinPulse Europe | 2022 - Present
- Built automated Snowflake + dbt reporting models tracking $40M ARR cohorts and churn risk.
- Partnered with Growth & Product teams on 30+ A/B experiments, lifting onboarding conversion by 14%.

Junior Business Analyst | MetroRetail Group | 2020 - 2022
- Automated weekly Excel & Power BI executive KPI packs, saving 12 hours/week of manual reporting.`,
    education: 'M.Sc. in Business Analytics — Imperial College London (2020)',
    certifications: 'Microsoft Certified: Power BI Data Analyst Associate',
    customNotes: 'Strong preference for fintech, SaaS, or e-commerce analytics roles.',
    updatedAt: new Date().toISOString(),
  },
];

export const DEFAULT_AUTO_PROMPTS: AutoPromptPreset[] = [
  {
    id: 'jobs',
    label: 'Jobs',
    badge: 'Auto CV + Real Jobs',
    description:
      'Inserts the complete CV creation, real online job search, suitability ranking & export prompt—just add your CV details.',
    promptTemplate: `Create an ATS-friendly professional CV from my candidate details below, search all real online job platforms (and run AI job research) for matching open roles, tell me which job is best suited for me with match scores and reasoning, and prepare the results in Excel, JSON, and Word formats.

My CV Details:
- Name: 
- Target Role: 
- Location / Work Preference: 
- Years of Experience: 
- Key Skills: 
- Work Experience: 
- Education & Certifications: 
- Extra Notes / Salary Expectation: `,
  },
  {
    id: 'find-jobs-only',
    label: 'Find Worldwide Jobs',
    badge: 'All Countries',
    description: 'Search all platforms worldwide (all countries + local boards) for fresh non-repeated jobs.',
    promptTemplate: `Search all enabled platforms worldwide across all countries for fresh, non-repeated jobs best suited for my profile below. Rank them by match score, explain which job fits me best and why, and make them downloadable in Excel, JSON, and Word formats.

Candidate Summary / Role & Skills:
`,
  },
  {
    id: 'more-unique-jobs',
    label: 'More Unique Jobs',
    badge: 'No Repeats',
    description: 'Fetch a brand new batch of matching jobs without repeating any previously shown job.',
    promptTemplate: `Find more unique, non-repeated worldwide jobs for my current CV across all enabled platforms and countries, excluding everything already shown in this chat.`,
  },
  {
    id: 'create-cv',
    label: 'Create CV Only',
    badge: 'ATS Resume',
    description: 'Turn rough notes into a polished ATS-friendly CV ready for Word, JSON, and Excel export.',
    promptTemplate: `Build a polished, ATS-optimized CV from the details below. Improve bullet points with measurable impact and highlight top ATS keywords.

Candidate Details:
`,
  },
  {
    id: 'apply-helper',
    label: 'I Want to Apply',
    badge: 'Copy-Paste Kit',
    description: 'Generate tailored copy-paste answers and fields for a job application page.',
    promptTemplate: `I want to apply for this job. Please prepare all copy-paste details for the application page (tailored headline, summary, cover letter, experience bullets, and screening Q&A) based on my CV.

Job Title & Company (or job details):
`,
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  ai: {
    provider: 'smart-builtin',
    apiKey: '',
    model: 'smart-local-engine',
    baseUrl: '',
    temperature: 0.4,
  },
  aiProviders: DEFAULT_AI_PROVIDERS,
  activeAiProviderId: DEFAULT_AI_PROVIDERS[0].id,
  defaultAiMode: 'ai-research',
  jobPlatforms: DEFAULT_JOB_PLATFORMS,
  candidatePresets: DEFAULT_CANDIDATE_PRESETS,
  activeCandidatePresetId: DEFAULT_CANDIDATE_PRESETS[0].id,
  autoPrompts: DEFAULT_AUTO_PROMPTS,
};
