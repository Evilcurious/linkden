import { PROVIDER_CATALOG } from '../shared/providers.js';
import {
  AIMode,
  AIProviderProfile,
  AIProviderType,
  AIResearchBrief,
  ApplyKit,
  CandidatePreset,
  DirectBoardLink,
  GeneratedCV,
  MatchedJob,
  SearchScope,
} from '../shared/types.js';

const CURATED_FALLBACK_MODELS: Record<AIProviderType, string[]> = {
  'smart-builtin': ['smart-local-engine'],
  openai: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1', 'o3-mini'],
  anthropic: [
    'claude-3-7-sonnet-latest',
    'claude-3-5-sonnet-latest',
    'claude-3-5-haiku-latest',
  ],
  gemini: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
  openrouter: [
    'openai/gpt-4o-mini',
    'anthropic/claude-3.5-sonnet',
    'google/gemini-2.5-flash',
    'deepseek/deepseek-chat',
    'meta-llama/llama-3.3-70b-instruct',
  ],
  groq: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'mixtral-8x7b-32768'],
  deepseek: ['deepseek-chat', 'deepseek-reasoner'],
  mistral: ['mistral-small-latest', 'mistral-large-latest', 'codestral-latest'],
  xai: ['grok-2-latest', 'grok-beta'],
  fireworks: ['accounts/fireworks/models/llama-v3p3-70b-instruct'],
  cerebras: ['llama-3.3-70b', 'llama3.1-8b'],
  nvidia: ['meta/llama-3.3-70b-instruct'],
  ollama: ['llama3.2', 'qwen2.5:14b', 'mistral', 'deepseek-r1:8b'],
  lmstudio: ['local-model'],
  custom: ['gpt-4o-mini', 'custom-model'],
};

export function getDefaultBaseUrl(providerType: AIProviderType): string {
  return PROVIDER_CATALOG[providerType]?.baseUrl || '';
}

function parseCustomHeaders(raw?: string): Record<string, string> {
  if (!raw || !raw.trim()) return {};
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v === 'string' && k.trim()) {
        out[k.trim()] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export async function fetchModelsForProvider(profile: {
  providerType: AIProviderType;
  apiKey: string;
  baseUrl: string;
  customHeaders?: string;
}): Promise<{ models: string[]; source: 'live' | 'fallback'; message: string }> {
  const { providerType, apiKey, baseUrl, customHeaders } = profile;
  const entry = PROVIDER_CATALOG[providerType];

  if (providerType === 'smart-builtin') {
    return {
      models: ['smart-local-engine'],
      source: 'live',
      message: 'Local Smart Engine ready (no API key needed).',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  const extraHeaders = parseCustomHeaders(customHeaders);

  try {
    if (providerType === 'gemini') {
      if (!apiKey.trim()) {
        return {
          models: CURATED_FALLBACK_MODELS.gemini,
          source: 'fallback',
          message: 'Enter a Gemini API key to fetch live models. Showing defaults.',
        };
      }
      const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey.trim())}`;
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
      };
      const models = (data.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => String(m.name || '').replace(/^models\//, ''))
        .filter(Boolean)
        .sort();
      if (models.length === 0) throw new Error('No models returned');
      return {
        models,
        source: 'live',
        message: `Fetched ${models.length} live models from Google Gemini.`,
      };
    }

    if (providerType === 'anthropic') {
      if (!apiKey.trim()) {
        return {
          models: CURATED_FALLBACK_MODELS.anthropic,
          source: 'fallback',
          message: 'Enter an Anthropic API key to fetch live models. Showing defaults.',
        };
      }
      const res = await fetch('https://api.anthropic.com/v1/models', {
        headers: {
          'x-api-key': apiKey.trim(),
          'anthropic-version': '2023-06-01',
          ...extraHeaders,
        },
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { data?: Array<{ id?: string }> };
      const models = (data.data || []).map((m) => String(m.id || '')).filter(Boolean);
      if (models.length === 0) throw new Error('No models returned');
      return {
        models,
        source: 'live',
        message: `Fetched ${models.length} live Claude models from Anthropic.`,
      };
    }

    const effectiveBase = (baseUrl || entry?.baseUrl || '').replace(/\/$/, '');
    if (!effectiveBase) {
      return {
        models: CURATED_FALLBACK_MODELS[providerType] || ['custom-model'],
        source: 'fallback',
        message: 'Provide an API Base URL to fetch models.',
      };
    }

    if (!apiKey.trim() && !entry?.optionalKey && providerType !== 'openrouter') {
      return {
        models: CURATED_FALLBACK_MODELS[providerType] || ['custom-model'],
        source: 'fallback',
        message: 'Enter an API key to fetch live models. Showing defaults.',
      };
    }

    const headers: Record<string, string> = {
      ...extraHeaders,
    };
    if (apiKey.trim()) {
      headers.Authorization = `Bearer ${apiKey.trim()}`;
    }

    const modelsUrl = effectiveBase.endsWith('/models') ? effectiveBase : `${effectiveBase}/models`;
    const res = await fetch(modelsUrl, { headers, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      data?: Array<{ id?: string }>;
      models?: Array<{ id?: string; name?: string }>;
    };

    const rawList = Array.isArray(data.data)
      ? data.data.map((m) => String(m.id || ''))
      : Array.isArray(data.models)
        ? data.models.map((m) => String(m.id || m.name || ''))
        : [];

    const models = Array.from(new Set(rawList.filter(Boolean))).sort();
    if (models.length === 0) throw new Error('Empty model list');

    return {
      models,
      source: 'live',
      message: `Fetched ${models.length} live models from ${effectiveBase}.`,
    };
  } catch (err) {
    const fallback = CURATED_FALLBACK_MODELS[providerType] || ['gpt-4o-mini'];
    return {
      models: fallback,
      source: 'fallback',
      message: `Could not reach endpoint (${err instanceof Error ? err.message : 'network'}). Loaded ${fallback.length} suggested models—you can also enter any model ID manually.`,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function callLLM(
  provider: AIProviderProfile,
  systemPrompt: string,
  userPrompt: string,
): Promise<{ text: string | null; error?: string }> {
  const entry = PROVIDER_CATALOG[provider.providerType];
  if (provider.providerType === 'smart-builtin') {
    return { text: null };
  }
  if (!provider.apiKey.trim() && !entry?.optionalKey) {
    return {
      text: null,
      error: `${provider.name}: API key is empty (used Local Smart Engine instead).`,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  const extraHeaders = parseCustomHeaders(provider.customHeaders);

  try {
    if (provider.providerType === 'anthropic') {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': provider.apiKey.trim(),
          'anthropic-version': '2023-06-01',
          ...extraHeaders,
        },
        body: JSON.stringify({
          model: provider.model || 'claude-3-5-sonnet-latest',
          max_tokens: 2200,
          temperature: provider.temperature ?? 0.4,
          system: systemPrompt,
          messages: [{ role: 'user', content: userPrompt }],
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        return { text: null, error: `${provider.name}: HTTP ${res.status}` };
      }
      const data = (await res.json()) as {
        content?: Array<{ type?: string; text?: string }>;
      };
      return {
        text: data.content?.find((c) => c.type === 'text')?.text?.trim() || null,
      };
    }

    if (provider.providerType === 'gemini') {
      const model = provider.model || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(provider.apiKey.trim())}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...extraHeaders },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }],
            },
          ],
          generationConfig: { temperature: provider.temperature ?? 0.4 },
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        return { text: null, error: `${provider.name}: HTTP ${res.status}` };
      }
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      return {
        text: data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null,
      };
    }

    const base = (provider.baseUrl || entry?.baseUrl || '').replace(/\/$/, '');
    if (!base) {
      return { text: null, error: `${provider.name}: missing API Base URL` };
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...extraHeaders,
    };
    if (provider.apiKey.trim()) {
      headers.Authorization = `Bearer ${provider.apiKey.trim()}`;
    }

    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: provider.model || entry?.model || 'gpt-4o-mini',
        temperature: provider.temperature ?? 0.4,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      return { text: null, error: `${provider.name}: HTTP ${res.status}` };
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return {
      text: data.choices?.[0]?.message?.content?.trim() || null,
    };
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.name === 'AbortError'
          ? 'request timed out'
          : err.message
        : 'connection failed';
    return { text: null, error: `${provider.name}: ${msg}` };
  } finally {
    clearTimeout(timer);
  }
}

function tryParseJson<T>(raw: string | null): T | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export type ChatIntent = 'cv_and_jobs' | 'jobs_only' | 'cv_only' | 'apply' | 'general';

export function detectUserIntent(message: string): ChatIntent {
  const m = message.toLowerCase();
  if (
    m.includes('i want to apply') ||
    m.includes('apply for this job') ||
    m.includes('apply page') ||
    m.includes('copy paste') ||
    m.includes('copy-paste') ||
    m.includes('application details')
  ) {
    return 'apply';
  }
  const wantsCV =
    m.includes('cv') ||
    m.includes('resume') ||
    m.includes('curriculum vitae') ||
    m.includes('create it cv');
  const wantsJobs =
    m.includes('job') ||
    m.includes('jobs') ||
    m.includes('role') ||
    m.includes('position') ||
    m.includes('suited') ||
    m.includes('research') ||
    m.includes('find best');

  if (wantsCV && wantsJobs) return 'cv_and_jobs';
  if (wantsJobs) return 'jobs_only';
  if (wantsCV) return 'cv_only';
  return 'general';
}

function extractField(text: string, labels: string[]): string {
  for (const label of labels) {
    const regex = new RegExp(`(?:^|\\n)\\s*(?:[-*]\\s*)?${label}\\s*[:\\-]\\s*(.+)`, 'i');
    const match = text.match(regex);
    if (match?.[1]?.trim()) return match[1].trim();
  }
  return '';
}

function parseExperienceBlock(rawExp: string, fallbackRole: string): GeneratedCV['experience'] {
  if (!rawExp.trim()) {
    return [
      {
        role: fallbackRole || 'Specialist / Engineer',
        company: 'Recent Organization',
        period: 'Recent',
        bullets: [
          'Delivered measurable improvements across core projects, cross-functional workflows, and stakeholder priorities.',
        ],
      },
    ];
  }

  const blocks = rawExp
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);

  return blocks.map((block) => {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const header = lines[0] || '';
    const parts = header.split('|').map((p) => p.trim());
    const bullets = lines
      .slice(1)
      .map((l) => l.replace(/^[-•*]\s*/, '').trim())
      .filter(Boolean);
    return {
      role: parts[0] || fallbackRole || 'Role',
      company: parts[1] || 'Company',
      period: parts[2] || 'Present',
      bullets:
        bullets.length > 0
          ? bullets
          : ['Led key deliverables and collaborated across teams to achieve project goals.'],
    };
  });
}

function smartFallbackCV(userText: string, preset?: CandidatePreset | null): GeneratedCV {
  const nameFromText = extractField(userText, ['Name', 'Full Name']);
  const roleFromText = extractField(userText, ['Target Role', 'Role', 'Headline', 'Title']);
  const locFromText = extractField(userText, ['Location / Work Preference', 'Location', 'Work Preference']);
  const skillsFromText = extractField(userText, ['Key Skills', 'Skills', 'Tech Stack']);
  const expFromText = extractField(userText, ['Work Experience', 'Experience']);
  const eduFromText = extractField(userText, ['Education & Certifications', 'Education']);
  const notesFromText = extractField(userText, ['Extra Notes / Salary Expectation', 'Extra Notes', 'Notes']);
  const emailFromText = userText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/)?.[0] || '';

  const fullName = nameFromText || preset?.fullName || 'Candidate Profile';
  const headline = roleFromText || preset?.targetRole || 'Software & Technology Professional';
  const location = locFromText || preset?.location || 'Remote / Flexible';

  const knownKeywords = [
    'TypeScript', 'JavaScript', 'React', 'Next.js', 'Node.js', 'Python', 'SQL', 'PostgreSQL',
    'AWS', 'Docker', 'Kubernetes', 'GraphQL', 'REST APIs', 'Tailwind CSS', 'Power BI',
    'Tableau', 'Snowflake', 'dbt', 'Excel', 'Figma', 'CI/CD', 'Git', 'LLMs', 'A/B Testing',
    'Sales Management', 'B2B Sales', 'B2C Sales', 'Business Development', 'Lead Generation',
    'Account Management', 'Key Accounts', 'CRM', 'Salesforce', 'HubSpot', 'Negotiation',
    'Revenue Growth', 'Team Leadership', 'Pipeline Management', 'FMCG', 'Retail Sales',
    'Digital Marketing', 'SEO', 'Google Ads', 'Operations', 'Supply Chain', 'Finance',
    'Accounting', 'HR', 'Recruitment', 'Customer Success', 'Project Management',
  ];
  const detectedFromText = knownKeywords.filter((k) =>
    userText.toLowerCase().includes(k.toLowerCase()),
  );

  const parsedSkills = skillsFromText
    ? skillsFromText
        .split(/[,;|]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const skills = Array.from(
    new Set([
      ...parsedSkills,
      ...detectedFromText,
      ...(parsedSkills.length === 0 && detectedFromText.length === 0 ? preset?.skills || [] : []),
    ]),
  ).slice(0, 14);

  const rawExperience = expFromText || preset?.experience || '';
  const experience = parseExperienceBlock(rawExperience, headline);

  const eduText = eduFromText || preset?.education || 'Bachelor’s Degree in Relevant Field';
  const education = eduText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [deg, rest] = line.split('—').map((s) => s.trim());
      return {
        degree: deg || line,
        institution: rest || 'Accredited University',
        year: line.match(/(19|20)\d{2}/)?.[0] || '',
      };
    });

  const certs = (preset?.certifications || '')
    .split(/[,;\n]+/)
    .map((c) => c.trim())
    .filter(Boolean);

  const summary =
    preset?.summary && !nameFromText && !roleFromText
      ? preset.summary
      : `Results-driven ${headline} experienced in ${skills.slice(0, 5).join(', ') || 'modern workflows'}. Proven track record delivering high-impact projects, collaborating cross-functionally, and driving measurable outcomes.${notesFromText ? ` ${notesFromText}` : ''}`;

  return {
    fullName,
    headline,
    email: emailFromText || preset?.email || 'candidate@example.com',
    phone: preset?.phone || '+1 (555) 010-2030',
    location,
    linkedin: preset?.linkedin || 'https://linkedin.com/in/candidate',
    portfolio: preset?.portfolio || '',
    summary,
    skills: skills.length > 0 ? skills : ['Communication', 'Problem Solving', 'Project Delivery'],
    experience,
    education,
    certifications: certs,
    atsKeywords: skills.slice(0, 10),
  };
}

export async function generateCVFromInput(params: {
  userText: string;
  preset?: CandidatePreset | null;
  existingCV?: GeneratedCV | null;
  provider: AIProviderProfile;
  aiMode: AIMode;
}): Promise<{ cv: GeneratedCV; usedExternalAI: boolean; aiError?: string }> {
  const { userText, preset, existingCV, provider, aiMode } = params;

  const presetContext = preset
    ? `Active Candidate Preset (${preset.presetName}):
Name: ${preset.fullName}
Target Role: ${preset.targetRole}
Location: ${preset.location} (${preset.workPreference})
Experience: ${preset.yearsOfExperience} years (${preset.experienceLevel})
Skills: ${preset.skills.join(', ')}
Summary: ${preset.summary}
Work History:\n${preset.experience}
Education: ${preset.education}
Certifications: ${preset.certifications}
Notes: ${preset.customNotes}`
    : 'No active candidate preset.';

  const modeNote =
    aiMode === 'ats-coach'
      ? 'Apply strict ATS keyword optimization, strong action verbs, and quantifiable impact metrics in every bullet.'
      : 'Keep the CV clean, balanced, and tailored for modern hiring teams and ATS scanners.';

  const systemPrompt = `You are an expert executive resume writer and ATS specialist.
${modeNote}
Convert the candidate details into a clean, ATS-optimized JSON CV matching this exact schema:
{
  "fullName": "string",
  "headline": "string",
  "email": "string",
  "phone": "string",
  "location": "string",
  "linkedin": "string",
  "portfolio": "string",
  "summary": "string",
  "skills": ["string"],
  "experience": [{"role": "string", "company": "string", "period": "string", "bullets": ["string"]}],
  "education": [{"degree": "string", "institution": "string", "year": "string"}],
  "certifications": ["string"],
  "atsKeywords": ["string"]
}
Return ONLY valid JSON with no markdown commentary.`;

  const userPrompt = `User Chat Input:\n${userText}\n\n${presetContext}\n\n${
    existingCV ? `Existing CV JSON (update/refine if needed):\n${JSON.stringify(existingCV)}` : ''
  }`;

  const llmRes = await callLLM(provider, systemPrompt, userPrompt);
  const parsed = tryParseJson<GeneratedCV>(llmRes.text);
  if (parsed && parsed.fullName && Array.isArray(parsed.skills)) {
    return { cv: parsed, usedExternalAI: true };
  }

  return {
    cv: smartFallbackCV(userText, preset),
    usedExternalAI: false,
    aiError: llmRes.error,
  };
}

export function buildDirectBoardLinks(
  cv: GeneratedCV,
  queryHint?: string,
  searchScope: SearchScope = 'worldwide',
): DirectBoardLink[] {
  const role = (queryHint || cv.headline || cv.skills.slice(0, 2).join(' ') || 'Sales Manager').trim();
  const rawLoc = (cv.location || 'Worldwide').trim();
  const cleanLoc = rawLoc.replace(/\(.*?\)/g, '').split('/')[0].trim() || 'Worldwide';
  const primarySkill = cv.skills[0] || '';
  const rozeeQuery = `${role} ${cleanLoc}`.trim();

  const links: DirectBoardLink[] = [
    {
      label: `LinkedIn Worldwide: ${role}`,
      platform: 'LinkedIn Global',
      url: `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(role)}&location=Worldwide`,
    },
    {
      label: `Google Jobs Worldwide: ${role}`,
      platform: 'Google Jobs',
      url: `https://www.google.com/search?q=${encodeURIComponent(`${role} jobs worldwide remote`)}&ibp=htl;jobs`,
    },
    {
      label: `Indeed Global: ${role}`,
      platform: 'Indeed Global',
      url: `https://www.indeed.com/jobs?q=${encodeURIComponent(role)}`,
    },
    {
      label: `Rozee.pk: ${role} (${cleanLoc})`,
      platform: 'Rozee.pk',
      url: `https://www.rozee.pk/job/jsearch/q/${encodeURIComponent(rozeeQuery)}/`,
    },
    {
      label: `Indeed Pakistan: ${role} (${cleanLoc})`,
      platform: 'Indeed Pakistan',
      url: `https://pk.indeed.com/jobs?q=${encodeURIComponent(role)}&l=${encodeURIComponent(cleanLoc)}`,
    },
    {
      label: `Mustakbil.com: ${role}`,
      platform: 'Mustakbil',
      url: `https://www.mustakbil.com/jobs/search?keywords=${encodeURIComponent(role)}&location=${encodeURIComponent(cleanLoc)}`,
    },
    {
      label: `LinkedIn Local (${cleanLoc})`,
      platform: 'LinkedIn Local',
      url: `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(role)}&location=${encodeURIComponent(cleanLoc)}`,
    },
    {
      label: `Google All-Boards (${searchScope === 'worldwide' ? 'Worldwide' : cleanLoc})`,
      platform: 'Google Multi-Site',
      url: `https://www.google.com/search?q=${encodeURIComponent(`(site:linkedin.com/jobs OR site:indeed.com OR site:rozee.pk OR site:boards.greenhouse.io OR site:jobs.lever.co) "${role}" ${searchScope === 'worldwide' ? '' : `"${cleanLoc}"`} ${primarySkill ? `"${primarySkill}"` : ''}`.trim())}`,
    },
  ];

  return links;
}

export async function buildJobResearchBrief(params: {
  cv: GeneratedCV;
  provider: AIProviderProfile;
  queryHint?: string;
  searchScope?: SearchScope;
  skipExternalAI?: boolean;
}): Promise<AIResearchBrief> {
  const { cv, provider, queryHint, searchScope = 'worldwide', skipExternalAI } = params;
  const topSkills = cv.skills.slice(0, 6);
  const role = queryHint || cv.headline || 'Sales Manager';
  const cleanLoc = (cv.location || 'Worldwide').replace(/\(.*?\)/g, '').split('/')[0].trim() || 'Worldwide';
  const directBoardLinks = buildDirectBoardLinks(cv, role, searchScope);

  if (!skipExternalAI && provider.providerType !== 'smart-builtin') {
    const systemPrompt = `You are a Global Job Market Researcher. Do NOT invent fake job URLs. Give target global & regional companies hiring for this role, exact Boolean search queries across Worldwide LinkedIn, Indeed, Rozee.pk, Greenhouse/Lever, salary range, and strategy.
Return ONLY valid JSON:
{
  "targetCompanies": ["string"],
  "booleanSearchQueries": ["string"],
  "marketSalaryRange": "string",
  "strategyTip": "string"
}`;

    const userPrompt = `Candidate CV:\nHeadline: ${cv.headline}\nLocation: ${cv.location}\nSearch Scope: ${searchScope}\nSkills: ${cv.skills.join(', ')}\nSummary: ${cv.summary}\nQuery Hint: ${role}`;
    const llmRes = await callLLM(provider, systemPrompt, userPrompt);
    const parsed = tryParseJson<{
      targetCompanies?: string[];
      booleanSearchQueries?: string[];
      marketSalaryRange?: string;
      strategyTip?: string;
    }>(llmRes.text);

    if (parsed?.targetCompanies && parsed?.booleanSearchQueries) {
      return {
        targetCompanies: parsed.targetCompanies,
        booleanSearchQueries: parsed.booleanSearchQueries,
        directBoardLinks,
        marketSalaryRange: parsed.marketSalaryRange || 'Varies by country & seniority',
        strategyTip: parsed.strategyTip || 'Tailor your headline and top 3 skills to each posting.',
      };
    }
  }

  const primarySkill = topSkills[0] || 'Core Domain';
  const secondarySkill = topSkills[1] || 'Leadership';

  return {
    targetCompanies: [
      'Global Remote-First Tech & SaaS Leaders',
      'Multinational Enterprises (US / UK / EU / UAE / APAC)',
      'Fast-Growing Regional Companies (Rozee.pk / LinkedIn)',
      'Direct ATS Career Portals (Greenhouse & Lever)',
    ],
    booleanSearchQueries: [
      `(site:linkedin.com/jobs OR site:indeed.com OR site:rozee.pk) "${role}" (${topSkills.slice(0, 3).map((s) => `"${s}"`).join(' OR ')})`,
      `site:boards.greenhouse.io OR site:jobs.lever.co "${role}" "${primarySkill}"`,
      `site:pk.indeed.com OR site:uk.indeed.com OR site:indeed.com "${role}" "${secondarySkill}"`,
    ],
    directBoardLinks,
    marketSalaryRange: 'Varies by country (Global Remote USD vs Regional Market Bands)',
    strategyTip: `Lead applications with measurable achievements in "${primarySkill}" and "${secondarySkill}". All platforms worldwide are searched and previously shown jobs are automatically excluded so you never see duplicates.`,
  };
}

export async function generateApplyKitForJob(params: {
  cv: GeneratedCV;
  job: MatchedJob;
  preset?: CandidatePreset | null;
  provider: AIProviderProfile;
}): Promise<{ applyKit: ApplyKit; usedExternalAI: boolean }> {
  const { cv, job, preset, provider } = params;

  const systemPrompt = `You are a career application coach. Generate copy-paste ready answers for a job application form.
Return ONLY valid JSON matching:
{
  "fields": [
    {"id": "string", "label": "string", "value": "string", "category": "contact"|"pitch"|"experience"|"screening"}
  ],
  "tailoredBullets": ["string"],
  "tips": ["string"]
}`;

  const userPrompt = `Candidate CV:\n${JSON.stringify(cv)}\n\nTarget Job:\n${JSON.stringify(job)}\n\nSalary/Work Info: ${preset?.salaryExpectation || 'Competitive'}, ${preset?.yearsOfExperience || '4+'} years experience.`;

  const llmRes = await callLLM(provider, systemPrompt, userPrompt);
  const parsed = tryParseJson<{
    fields?: ApplyKit['fields'];
    tailoredBullets?: string[];
    tips?: string[];
  }>(llmRes.text);

  if (parsed?.fields && parsed.fields.length >= 4) {
    return {
      applyKit: {
        jobId: job.id,
        jobTitle: job.title,
        company: job.company,
        applyUrl: job.applyUrl,
        fields: parsed.fields,
        tailoredBullets: parsed.tailoredBullets || [],
        tips: parsed.tips || [],
      },
      usedExternalAI: true,
    };
  }

  const overlap = job.matchedSkills.length > 0 ? job.matchedSkills.join(', ') : cv.skills.slice(0, 5).join(', ');
  const topBullet = cv.experience[0]?.bullets[0] || `Delivered high-impact ${cv.headline} projects end-to-end.`;
  const secondBullet =
    cv.experience[0]?.bullets[1] ||
    cv.experience[1]?.bullets[0] ||
    `Collaborated closely with product and engineering teams to hit ambitious delivery targets.`;
  const years = preset?.yearsOfExperience || '5';
  const salary = preset?.salaryExpectation || job.salary || 'Open / Market Competitive';

  const applyKit: ApplyKit = {
    jobId: job.id,
    jobTitle: job.title,
    company: job.company,
    applyUrl: job.applyUrl,
    fields: [
      { id: 'full-name', label: 'Full Name', value: cv.fullName, category: 'contact' },
      { id: 'email', label: 'Email Address', value: cv.email, category: 'contact' },
      { id: 'phone', label: 'Phone Number', value: cv.phone, category: 'contact' },
      { id: 'location', label: 'Location', value: cv.location, category: 'contact' },
      { id: 'linkedin', label: 'LinkedIn URL', value: cv.linkedin, category: 'contact' },
      ...(cv.portfolio
        ? [{ id: 'portfolio', label: 'Portfolio / GitHub URL', value: cv.portfolio, category: 'contact' as const }]
        : []),
      {
        id: 'headline',
        label: 'Application Headline / Target Role',
        value: `${cv.headline} | ${overlap.split(',').slice(0, 3).join(' · ')}`,
        category: 'pitch',
      },
      {
        id: 'summary',
        label: 'Tailored Professional Summary / Bio',
        value: `${cv.summary} Specifically aligned with ${job.company}'s ${job.title} role through hands-on expertise in ${overlap}.`,
        category: 'pitch',
      },
      {
        id: 'cover-letter',
        label: `Why ${job.company}? / Short Cover Letter`,
        value: `Dear ${job.company} Hiring Team,\n\nI am excited to apply for the ${job.title} position (${job.matchScore}% profile alignment). Over ${years} years in ${cv.headline} roles, I have built deep production experience across ${overlap}. Most recently, I ${topBullet.charAt(0).toLowerCase() + topBullet.slice(1)}\n\nI would love to bring this execution focus to ${job.company} and contribute immediately to your roadmap.\n\nBest regards,\n${cv.fullName}`,
        category: 'pitch',
      },
      {
        id: 'experience-highlights',
        label: 'Key Experience Highlights (Paste into Resume / Experience Box)',
        value: `• ${topBullet}\n• ${secondBullet}\n• Core Stack & Tools: ${cv.skills.join(', ')}`,
        category: 'experience',
      },
      {
        id: 'q-years',
        label: `Screening Q: Years of relevant experience`,
        value: `${years} years of hands-on experience in ${cv.headline} and ${overlap}.`,
        category: 'screening',
      },
      {
        id: 'q-salary',
        label: 'Screening Q: Desired Compensation',
        value: `${salary} (flexible depending on total compensation & benefits).`,
        category: 'screening',
      },
      {
        id: 'q-availability',
        label: 'Screening Q: Availability / Notice Period',
        value: 'Available to start within 2 weeks (or sooner if needed).',
        category: 'screening',
      },
    ],
    tailoredBullets: [
      `Emphasize ${overlap} in the top third of your application.`,
      topBullet,
      secondBullet,
    ],
    tips: [
      job.missingSkills.length > 0
        ? `Optional boost: mention familiarity or quick ramp-up readiness for ${job.missingSkills.join(', ')}.`
        : 'Your CV covers every core listed skill for this role!',
      `Double-check your email (${cv.email}) and LinkedIn link before submitting on ${job.company}'s portal.`,
    ],
  };

  return { applyKit, usedExternalAI: false };
}

export async function generateChatNarrative(params: {
  intent: ChatIntent;
  userText: string;
  cv?: GeneratedCV | null;
  jobs?: MatchedJob[];
  applyKit?: ApplyKit | null;
  researchBrief?: AIResearchBrief;
  platformErrors?: string[];
  excludedDuplicatesCount?: number;
  searchScope?: SearchScope;
  provider: AIProviderProfile;
  aiMode: AIMode;
  aiError?: string;
}): Promise<string> {
  const {
    intent,
    userText,
    cv,
    jobs,
    applyKit,
    researchBrief,
    platformErrors,
    excludedDuplicatesCount = 0,
    searchScope = 'worldwide',
    provider,
    aiMode,
    aiError,
  } = params;

  const fallbackNote = aiError
    ? `\n\n> **AI Provider Notice (${aiError}):** Used Local Smart Engine fallback.`
    : '';
  const dedupeNote =
    excludedDuplicatesCount > 0
      ? ` *(Skipped ${excludedDuplicatesCount} previously shown job${excludedDuplicatesCount === 1 ? '' : 's'} so nothing repeats.)*`
      : '';

  if (intent === 'general') {
    const modePrompt =
      aiMode === 'ai-research'
        ? 'You are in AI Job Research Mode—give actionable worldwide job market insights, company targets, and search strategies.'
        : aiMode === 'ats-coach'
          ? 'You are in Strict ATS Coach Mode—focus on resume keywords, measurable bullets, and recruiter screening.'
          : 'You are LinkDen Career Studio AI, a helpful career coach, CV architect, and global job search assistant.';

    const llmRes = await callLLM(
      provider,
      `${modePrompt} Be concise, practical, and action-oriented.`,
      `${userText}\n\nCurrent CV context: ${cv ? `${cv.fullName} - ${cv.headline}` : 'None yet'}.`,
    );
    if (llmRes.text) return llmRes.text;

    const errNotice = llmRes.error
      ? `\n\n> **AI Provider Notice (${llmRes.error}):** Check your API key / Base URL / Model in Settings.`
      : '';

    return `I'm ready to help! (Active AI: **${provider.name}** · Mode: **${aiMode}** · Scope: **${searchScope === 'worldwide' ? 'Worldwide (All Countries)' : 'Candidate Location'}**)\n- Click **Jobs** or **Find Worldwide Jobs** below to auto-fill a complete CV + Global Job Search prompt.\n- Every search queries all enabled platforms worldwide (**Rozee.pk, Indeed, LinkedIn, Mustakbil, Remotive, Arbeitnow, RemoteOK, The Muse, Himalayas, Jobicy**, plus **JSearch, SerpAPI, Serper, Tavily, Adzuna, Jooble**) and **never repeats jobs** already shown in this chat.\n- Click **"I Want to Apply"** on any job card to get copy-paste answers for the application page.${errNotice}`;
  }

  if (intent === 'apply' && applyKit) {
    return `I've prepared your **Copy-Paste Application Kit** for **${applyKit.jobTitle}** at **${applyKit.company}**.\n\nUse the **Copy** buttons below for each field on the application page, or click **Copy All Fields**.${fallbackNote}`;
  }

  if (intent === 'cv_only' && cv) {
    return `I've built an ATS-optimized CV for **${cv.fullName}** (**${cv.headline}**) using **${provider.name}**, highlighting **${cv.skills.slice(0, 6).join(', ')}**.\n\nDownload it anytime as **Word (.docx)**, **Excel (.xlsx)**, or **JSON (.json)**, or click **Find Worldwide Jobs** to search all platforms across all countries!${fallbackNote}`;
  }

  if (intent === 'cv_and_jobs' || intent === 'jobs_only') {
    if (jobs && jobs.length > 0) {
      const top = jobs[0];
      const runnerUp = jobs[1];
      const researchNote = researchBrief
        ? `\n### Global Job Research & Direct Links\n- **Target Employers:** ${researchBrief.targetCompanies.join(', ')}\n- **Strategy Tip:** ${researchBrief.strategyTip}`
        : '';

      return `### Best Suited Job Recommendation (${searchScope === 'worldwide' ? 'Worldwide · All Countries' : 'Targeted Location'})\n**Top Pick:** **${top.title}** at **${top.company}** (**${top.matchScore}% Match — ${top.fitTier}** · via **${top.platform}** · ${top.location})\n- **Why it suits you best:** ${top.matchReason}\n- **Matched Skills:** ${top.matchedSkills.join(', ') || 'Role & domain alignment'}\n${runnerUp ? `\n**Runner-up:** **${runnerUp.title}** at **${runnerUp.company}** (${runnerUp.matchScore}% Match · ${runnerUp.location} · via ${runnerUp.platform})\n` : ''}${researchNote}\n\nFound **${jobs.length} fresh, non-repeated jobs** for **${cv?.fullName || 'your profile'}**.${dedupeNote} Export to **Excel (.xlsx)**, **JSON (.json)**, or **Word (.docx)** below, or click **"More Unique Jobs"** for another batch!${fallbackNote}`;
    }

    const errList =
      platformErrors && platformErrors.length > 0
        ? `\n\n**Platform Connection Details:**\n${platformErrors.map((e) => `- ${e}`).join('\n')}`
        : '';

    return `I prepared the ATS CV for **${cv?.fullName || 'your profile'}** (**${cv?.headline || ''}**), and queried all enabled platforms worldwide—**no fake data is shown**.${dedupeNote}\n\nLive external job sites could not be reached from this environment (or all matches were already shown in this chat). Use the **Direct Worldwide & Local Board Links** below (LinkedIn Worldwide, Google Jobs Worldwide, Indeed Global, Rozee.pk, Indeed Pakistan, Mustakbil) or run locally on your laptop.${errList}${fallbackNote}`;
  }

  return `Done! Check the cards below.${fallbackNote}`;
}
