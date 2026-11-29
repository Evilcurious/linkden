import {
  AISettings,
  ApplyKit,
  CandidatePreset,
  GeneratedCV,
  MatchedJob,
} from '../shared/types.js';

async function callLLM(ai: AISettings, systemPrompt: string, userPrompt: string): Promise<string | null> {
  if (ai.provider === 'smart-builtin' || !ai.apiKey.trim()) {
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18000);

  try {
    if (ai.provider === 'openai' || ai.provider === 'custom') {
      const base = (ai.baseUrl || 'https://api.openai.com/v1').replace(/\/$/, '');
      const res = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ai.apiKey.trim()}`,
        },
        body: JSON.stringify({
          model: ai.model || 'gpt-4o-mini',
          temperature: ai.temperature ?? 0.4,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      return data.choices?.[0]?.message?.content?.trim() || null;
    }

    if (ai.provider === 'anthropic') {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': ai.apiKey.trim(),
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: ai.model || 'claude-3-5-sonnet-latest',
          max_tokens: 2200,
          temperature: ai.temperature ?? 0.4,
          system: systemPrompt,
          messages: [{ role: 'user', content: userPrompt }],
        }),
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        content?: Array<{ type?: string; text?: string }>;
      };
      return data.content?.find((c) => c.type === 'text')?.text?.trim() || null;
    }

    if (ai.provider === 'gemini') {
      const model = ai.model || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(ai.apiKey.trim())}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }],
            },
          ],
          generationConfig: { temperature: ai.temperature ?? 0.4 },
        }),
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
    }
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
  return null;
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
  ai: AISettings;
}): Promise<{ cv: GeneratedCV; usedExternalAI: boolean }> {
  const { userText, preset, existingCV, ai } = params;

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

  const systemPrompt = `You are an expert executive resume writer and ATS specialist.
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

  const raw = await callLLM(ai, systemPrompt, userPrompt);
  const parsed = tryParseJson<GeneratedCV>(raw);
  if (parsed && parsed.fullName && Array.isArray(parsed.skills)) {
    return { cv: parsed, usedExternalAI: true };
  }

  return { cv: smartFallbackCV(userText, preset), usedExternalAI: false };
}

export async function generateApplyKitForJob(params: {
  cv: GeneratedCV;
  job: MatchedJob;
  preset?: CandidatePreset | null;
  ai: AISettings;
}): Promise<{ applyKit: ApplyKit; usedExternalAI: boolean }> {
  const { cv, job, preset, ai } = params;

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

  const raw = await callLLM(ai, systemPrompt, userPrompt);
  const parsed = tryParseJson<{
    fields?: ApplyKit['fields'];
    tailoredBullets?: string[];
    tips?: string[];
  }>(raw);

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

  // Rich built-in copy-paste generator
  const overlap = job.matchedSkills.length > 0 ? job.matchedSkills.join(', ') : cv.skills.slice(0, 5).join(', ');
  const topBullet = cv.experience[0]?.bullets[0] || `Delivered high-impact ${cv.headline} projects end-to-end.`;
  const secondBullet = cv.experience[0]?.bullets[1] || cv.experience[1]?.bullets[0] || `Collaborated closely with product and engineering teams to hit ambitious delivery targets.`;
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
  ai: AISettings;
}): Promise<string> {
  const { intent, userText, cv, jobs, applyKit, ai } = params;

  if (intent === 'general') {
    const aiReply = await callLLM(
      ai,
      'You are LinkDen Career Studio AI, a helpful career coach, CV architect, and job search assistant. Be concise, practical, and action-oriented.',
      `${userText}\n\nCurrent CV context: ${cv ? `${cv.fullName} - ${cv.headline}` : 'None yet'}.`,
    );
    if (aiReply) return aiReply;
    return `I'm ready to help! You can:\n- Click the **"Jobs"** auto-prompt chip below the chat to insert the full CV + Job Search prompt, add your details (or click **Load Preset**), and hit Send.\n- Export your generated CV and matched jobs anytime in **Excel (.xlsx)**, **JSON (.json)**, or **Word (.docx)**.\n- Click **"I Want to Apply"** on any job card to get copy-paste answers for the application page.`;
  }

  if (intent === 'apply' && applyKit) {
    return `I've prepared your **Copy-Paste Application Kit** for **${applyKit.jobTitle}** at **${applyKit.company}**.\n\nUse the **Copy** buttons below for each field on the application page (Contact info, Tailored Summary, Cover Letter, Experience Bullets, and Screening Q&A), or click **Copy All Fields**.`;
  }

  if (intent === 'cv_only' && cv) {
    return `I've built an ATS-optimized CV for **${cv.fullName}** (**${cv.headline}**), highlighting **${cv.skills.slice(0, 6).join(', ')}**.\n\nYou can preview it right here, download it as **Word (.docx)**, **Excel (.xlsx)**, or **JSON (.json)**, or ask me to find best-suited jobs for this CV!`;
  }

  if ((intent === 'cv_and_jobs' || intent === 'jobs_only') && jobs && jobs.length > 0) {
    const top = jobs[0];
    const runnerUp = jobs[1];
    return `### Best Suited Job Recommendation\n**Top Pick:** **${top.title}** at **${top.company}** (**${top.matchScore}% Match — ${top.fitTier}**)\n- **Why it suits you best:** ${top.matchReason}\n- **Matched Skills:** ${top.matchedSkills.join(', ') || 'Role & domain alignment'}\n${runnerUp ? `\n**Runner-up:** **${runnerUp.title}** at **${runnerUp.company}** (${runnerUp.matchScore}% Match)\n` : ''}\nI found **${jobs.length} ranked jobs** for **${cv?.fullName || 'your profile'}**. You can download everything in **Excel (.xlsx)**, **JSON (.json)**, or **Word (.docx)** below, or click **"I Want to Apply"** on any job to get copy-paste application page details!`;
  }

  return 'Done! Check the cards below for your updated CV and job matches.';
}
