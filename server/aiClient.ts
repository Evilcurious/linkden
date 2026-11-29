import {
  AIMode,
  AIProviderProfile,
  AIProviderType,
  AIResearchBrief,
  ApplyKit,
  CandidatePreset,
  GeneratedCV,
  MatchedJob,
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
  deepseek: ['deepseek-chat', 'deepseek-reasoner'],
  groq: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'mixtral-8x7b-32768'],
  ollama: ['llama3.2', 'qwen2.5:14b', 'mistral', 'deepseek-r1:8b'],
  'openai-compatible': ['gpt-4o-mini', 'custom-model'],
};

export function getDefaultBaseUrl(providerType: AIProviderType): string {
  switch (providerType) {
    case 'openai':
      return 'https://api.openai.com/v1';
    case 'openrouter':
      return 'https://openrouter.ai/api/v1';
    case 'deepseek':
      return 'https://api.deepseek.com/v1';
    case 'groq':
      return 'https://api.groq.com/openai/v1';
    case 'ollama':
      return 'http://localhost:11434/v1';
    case 'openai-compatible':
      return 'https://api.openai.com/v1';
    default:
      return '';
  }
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

  if (providerType === 'smart-builtin') {
    return {
      models: ['smart-local-engine'],
      source: 'live',
      message: 'Built-in engine ready (no API key needed).',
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

    const effectiveBase = (baseUrl || getDefaultBaseUrl(providerType)).replace(/\/$/, '');
    if (!effectiveBase) {
      return {
        models: CURATED_FALLBACK_MODELS[providerType] || ['custom-model'],
        source: 'fallback',
        message: 'Provide a Base URL to fetch models.',
      };
    }

    if (!apiKey.trim() && providerType !== 'ollama' && providerType !== 'openrouter') {
      return {
        models: CURATED_FALLBACK_MODELS[providerType] || ['custom-model'],
        source: 'fallback',
        message: 'Enter an API key to fetch live models from this endpoint. Showing defaults.',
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
      message: `Could not reach endpoint (${err instanceof Error ? err.message : 'network'}). Loaded ${fallback.length} suggested models—you can also type any custom Model ID.`,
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
  if (provider.providerType === 'smart-builtin') {
    return { text: null };
  }
  if (!provider.apiKey.trim() && provider.providerType !== 'ollama') {
    return {
      text: null,
      error: `${provider.name}: API key is empty (used Built-in Smart Engine instead).`,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 11000);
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

    const base = (provider.baseUrl || getDefaultBaseUrl(provider.providerType)).replace(/\/$/, '');
    if (!base) {
      return { text: null, error: `${provider.name}: missing Base URL` };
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
        model: provider.model || 'gpt-4o-mini',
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

export async function researchJobsWithAI(params: {
  cv: GeneratedCV;
  provider: AIProviderProfile;
  queryHint?: string;
  skipExternalAI?: boolean;
}): Promise<{ researchedJobs: MatchedJob[]; researchBrief: AIResearchBrief }> {
  const { cv, provider, queryHint, skipExternalAI } = params;
  const topSkills = cv.skills.slice(0, 6);
  const role = queryHint || cv.headline || 'Software Engineer';

  if (!skipExternalAI && provider.providerType !== 'smart-builtin') {
    const systemPrompt = `You are an AI Job Market Researcher. Based on the candidate's CV, research and propose 3 realistic, high-fit target job roles & companies along with Boolean job search queries and market salary guidance.
Return ONLY valid JSON matching:
{
  "researchBrief": {
    "targetCompanies": ["string"],
    "booleanSearchQueries": ["string"],
    "marketSalaryRange": "string",
    "strategyTip": "string"
  },
  "jobs": [
    {
      "title": "string",
      "company": "string",
      "location": "string",
      "workType": "Remote"|"Hybrid"|"Onsite",
      "salary": "string",
      "applyUrl": "string",
      "description": "string",
      "requiredSkills": ["string"]
    }
  ]
}`;

    const userPrompt = `Candidate CV:\nHeadline: ${cv.headline}\nLocation: ${cv.location}\nSkills: ${cv.skills.join(', ')}\nSummary: ${cv.summary}\nQuery Hint: ${role}`;

    const llmRes = await callLLM(provider, systemPrompt, userPrompt);
    const parsed = tryParseJson<{
      researchBrief?: AIResearchBrief;
      jobs?: Array<Partial<MatchedJob>>;
    }>(llmRes.text);

    if (parsed?.jobs && parsed.jobs.length > 0 && parsed.researchBrief) {
      const mapped: MatchedJob[] = parsed.jobs.slice(0, 4).map((j, idx) => {
        const reqSkills =
          Array.isArray(j.requiredSkills) && j.requiredSkills.length > 0
            ? j.requiredSkills
            : topSkills;
        const matched = reqSkills.filter((s) =>
          cv.skills.some((cs) => cs.toLowerCase() === s.toLowerCase()),
        );
        const missing = reqSkills.filter((s) => !matched.includes(s));
        const score = Math.min(
          97,
          Math.max(
            76,
            Math.round((matched.length / Math.max(1, reqSkills.length)) * 30 + 68),
          ),
        );

        return {
          id: `ai-res-${Date.now()}-${idx}`,
          title: String(j.title || role),
          company: String(j.company || 'Target Tech Company'),
          location: String(j.location || cv.location || 'Remote'),
          workType: String(j.workType || 'Remote'),
          salary: String(j.salary || 'Market Competitive'),
          platform: `AI Research (${provider.name})`,
          sourceMode: 'ai-research',
          applyUrl: String(
            j.applyUrl ||
              `https://www.google.com/search?q=${encodeURIComponent(`${j.title || role} ${j.company || ''} careers`)}`,
          ),
          postedAt: 'AI Researched',
          description: String(
            j.description ||
              `Targeted ${role} opportunity aligned with ${topSkills.slice(0, 3).join(', ')}.`,
          ),
          requiredSkills: reqSkills,
          matchScore: score,
          fitTier: score >= 85 ? 'Top Pick' : 'Strong Fit',
          matchedSkills: matched.length > 0 ? matched : topSkills.slice(0, 4),
          missingSkills: missing.slice(0, 2),
          matchReason: `AI Research match for ${cv.headline}: aligns closely with ${matched.slice(0, 4).join(', ') || topSkills.slice(0, 3).join(', ')}.`,
        };
      });

      return {
        researchedJobs: mapped,
        researchBrief: parsed.researchBrief,
      };
    }
  }

  const primarySkill = topSkills[0] || 'Core Domain';
  const secondarySkill = topSkills[1] || 'Cloud & Systems';
  const tertiarySkill = topSkills[2] || 'APIs';
  const isRemote = cv.location.toLowerCase().includes('remote') || !cv.location;

  const searchQ1 = `"${role}" (${topSkills.slice(0, 3).map((s) => `"${s}"`).join(' OR ')}) ${isRemote ? 'Remote' : `"${cv.location}"`}`;
  const searchQ2 = `site:jobs.lever.co OR site:boards.greenhouse.io "${role}" "${primarySkill}"`;
  const searchQ3 = `site:linkedin.com/jobs "${role}" "${secondarySkill}"`;

  const researchedJobs: MatchedJob[] = [
    {
      id: `ai-res-1`,
      title: `${role} — Core Product & ${primarySkill}`,
      company: 'Kestrel AI Systems',
      location: isRemote ? 'Remote (Global)' : `${cv.location} / Remote`,
      workType: isRemote ? 'Remote' : 'Hybrid',
      salary: '$145,000 - $178,000',
      platform: 'AI Job Research',
      sourceMode: 'ai-research',
      applyUrl: `https://www.google.com/search?q=${encodeURIComponent(`${role} ${primarySkill} ${secondarySkill} jobs`)}`,
      postedAt: 'AI Researched',
      description: `High-growth product engineering team seeking a ${role} with strong production experience in ${topSkills.slice(0, 5).join(', ')}.`,
      requiredSkills: topSkills.slice(0, 6),
      matchScore: 95,
      fitTier: 'Top Pick',
      matchedSkills: topSkills.slice(0, 5),
      missingSkills: [],
      matchReason: `AI Research Top Match: directly tailored to your ${role} background and ${topSkills.slice(0, 4).join(', ')} stack.`,
    },
    {
      id: `ai-res-2`,
      title: `Lead ${role} (${secondarySkill} & Architecture)`,
      company: 'StrataFlow Technologies',
      location: 'Remote / Flexible',
      workType: 'Remote',
      salary: '$150,000 - $185,000',
      platform: 'AI Job Research',
      sourceMode: 'ai-research',
      applyUrl: `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(`${role} ${primarySkill}`)}`,
      postedAt: 'AI Researched',
      description: `Lead customer-facing architecture and scalable delivery pipelines utilizing ${primarySkill}, ${secondarySkill}, and ${tertiarySkill}.`,
      requiredSkills: [...topSkills.slice(0, 4), 'System Design'],
      matchScore: 89,
      fitTier: 'Top Pick',
      matchedSkills: topSkills.slice(0, 4),
      missingSkills: ['System Design'],
      matchReason: `Strong seniority and skill overlap across ${topSkills.slice(0, 3).join(', ')}.`,
    },
  ];

  const researchBrief: AIResearchBrief = {
    targetCompanies: [
      'Stripe',
      'Linear',
      'Vercel',
      'Datadog',
      'Notion',
      'Series B–C Remote SaaS Teams',
    ],
    booleanSearchQueries: [searchQ1, searchQ2, searchQ3],
    marketSalaryRange: '$130,000 – $180,000 (varies by region & seniority)',
    strategyTip: `Lead your applications with "${primarySkill}" and "${secondarySkill}" impact metrics; use the Greenhouse/Lever search query above to find direct hiring manager postings before aggregators.`,
  };

  return { researchedJobs, researchBrief };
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
  provider: AIProviderProfile;
  aiMode: AIMode;
  aiError?: string;
}): Promise<string> {
  const { intent, userText, cv, jobs, applyKit, researchBrief, provider, aiMode, aiError } = params;

  const fallbackNote = aiError
    ? `\n\n> **Provider Notice (${aiError}):** Automatically used Built-in Smart Engine so your workflow completed without delay.`
    : '';

  if (intent === 'general') {
    const modePrompt =
      aiMode === 'ai-research'
        ? 'You are in AI Job Research Mode—give actionable job market insights, company targets, and search strategies.'
        : aiMode === 'ats-coach'
          ? 'You are in Strict ATS Coach Mode—focus on resume keywords, measurable bullets, and recruiter screening.'
          : 'You are LinkDen Career Studio AI, a helpful career coach, CV architect, and job search assistant.';

    const llmRes = await callLLM(
      provider,
      `${modePrompt} Be concise, practical, and action-oriented.`,
      `${userText}\n\nCurrent CV context: ${cv ? `${cv.fullName} - ${cv.headline}` : 'None yet'}.`,
    );
    if (llmRes.text) return llmRes.text;

    const errNotice = llmRes.error
      ? `\n\n> **Provider Notice (${llmRes.error}):** Check your API key / Base URL / Model in Settings or switch to Built-in Smart Engine.`
      : '';

    return `I'm ready to help! (Active AI: **${provider.name}** · Mode: **${aiMode}**)\n- Click the **"Jobs"** auto-prompt chip below the chat to insert the full CV + Job Search prompt, add your details (or click **Insert Preset**), and hit Send.\n- Toggle **AI Research Jobs** anytime so the AI also researches targeted roles, companies, and boolean queries alongside your Job Platform APIs.\n- Click **"I Want to Apply"** on any job card to get copy-paste answers for the application page.${errNotice}`;
  }

  if (intent === 'apply' && applyKit) {
    return `I've prepared your **Copy-Paste Application Kit** for **${applyKit.jobTitle}** at **${applyKit.company}**.\n\nUse the **Copy** buttons below for each field on the application page (Contact info, Tailored Summary, Cover Letter, Experience Bullets, and Screening Q&A), or click **Copy All Fields**.${fallbackNote}`;
  }

  if (intent === 'cv_only' && cv) {
    return `I've built an ATS-optimized CV for **${cv.fullName}** (**${cv.headline}**) using **${provider.name}** (${aiMode} mode), highlighting **${cv.skills.slice(0, 6).join(', ')}**.\n\nDownload it anytime as **Word (.docx)**, **Excel (.xlsx)**, or **JSON (.json)**, or ask me to research & find best-suited jobs for this CV!${fallbackNote}`;
  }

  if ((intent === 'cv_and_jobs' || intent === 'jobs_only') && jobs && jobs.length > 0) {
    const top = jobs[0];
    const runnerUp = jobs[1];
    const researchNote = researchBrief
      ? `\n### AI Job Research Insights\n- **Market Salary Benchmark:** ${researchBrief.marketSalaryRange}\n- **Recommended Companies to Target:** ${researchBrief.targetCompanies.join(', ')}\n- **Strategy Tip:** ${researchBrief.strategyTip}`
      : '';

    return `### Best Suited Job Recommendation\n**Top Pick:** **${top.title}** at **${top.company}** (**${top.matchScore}% Match — ${top.fitTier}**)\n- **Why it suits you best:** ${top.matchReason}\n- **Matched Skills:** ${top.matchedSkills.join(', ') || 'Role & domain alignment'}\n${runnerUp ? `\n**Runner-up:** **${runnerUp.title}** at **${runnerUp.company}** (${runnerUp.matchScore}% Match)\n` : ''}${researchNote}\n\nI found **${jobs.length} ranked jobs** for **${cv?.fullName || 'your profile'}**. Download everything in **Excel (.xlsx)**, **JSON (.json)**, or **Word (.docx)** below, or click **"I Want to Apply"** on any job!${fallbackNote}`;
  }

  return `Done! Check the cards below for your updated CV and job matches.${fallbackNote}`;
}
