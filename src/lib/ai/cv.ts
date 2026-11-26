import { completeJson, hasProvider } from './client';
import { jobSummary, profileSummary } from './prompts';
import { getProfile, getJob, saveCv, getCv } from '../store';
import type { AnswerItem, Cv, CvReview, Job, Profile, ProfileData } from '../types';

/* ------------------------- deterministic CV rendering ---------------------- */

export function renderBaseCv(d: ProfileData): string {
  const out: string[] = [];
  out.push(`# ${d.fullName || 'Your Name'}`);
  if (d.headline) out.push(`**${d.headline}**`);
  const contact = [d.email, d.phone, [d.city, d.country].filter(Boolean).join(', '), ...(d.links ?? []).map((l) => l.url)].filter(Boolean);
  if (contact.length) out.push(contact.join(' · '));
  out.push('');
  if (d.summary) out.push('## Professional Summary', d.summary, '');
  if (d.skills?.length) out.push('## Core Skills', d.skills.join(' · '), '');
  if (d.experience?.length) {
    out.push('## Experience');
    for (const e of d.experience) {
      out.push(`### ${e.title} — ${e.company}`);
      out.push(`*${e.start ?? ''}${e.start || e.end ? ' – ' : ''}${e.current ? 'Present' : (e.end ?? '')}${e.location ? ` · ${e.location}` : ''}*`);
      for (const b of e.bullets ?? []) out.push(`- ${b}`);
      out.push('');
    }
  }
  if (d.projects?.length) {
    out.push('## Projects');
    for (const p of d.projects) {
      out.push(`### ${p.name}${p.role ? ` — ${p.role}` : ''}`);
      out.push(p.description);
      if (p.tech?.length) out.push(`*Stack: ${p.tech.join(', ')}*`);
      if (p.url) out.push(p.url);
      out.push('');
    }
  }
  if (d.education?.length) {
    out.push('## Education');
    for (const e of d.education) {
      out.push(`### ${e.degree}${e.field ? ` — ${e.field}` : ''}`);
      out.push(`${e.school}${e.start || e.end ? ` · ${e.start ?? ''} – ${e.end ?? ''}` : ''}${e.grade ? ` · ${e.grade}` : ''}`);
      out.push('');
    }
  }
  if (d.certifications?.length) {
    out.push('## Certifications');
    for (const c of d.certifications) out.push(`- ${c.name} — ${c.issuer}${c.year ? ` (${c.year})` : ''}`);
    out.push('');
  }
  const extras: string[] = [];
  if (d.languages?.length) extras.push(`**Languages:** ${d.languages.map((l) => `${l.name} (${l.level})`).join(', ')}`);
  if (d.awards?.length) extras.push(`**Awards:** ${d.awards.join('; ')}`);
  if (extras.length) out.push('## Additional', ...extras, '');
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/* --------------------------------- tailoring ------------------------------- */

export type TailorResult = { cv: Cv; coverLetter: string };

export async function tailorCv(opts: { jobId: string; profileId?: string; instructions?: string }): Promise<TailorResult> {
  const job = getJob(opts.jobId);
  if (!job) throw new Error(`Job ${opts.jobId} not found`);
  const profile = getProfile(opts.profileId);
  if (!profile) throw new Error('No candidate profile. Add one in Settings → Profile.');
  const d = profile.data;

  if (!hasProvider()) {
    const markdown = renderBaseCv(d);
    const review = heuristicReview(markdown, job, d);
    const cv = saveCv({
      profileId: profile.id,
      jobId: job.id,
      label: `${job.title} @ ${job.company}`,
      markdown,
      structured: { source: 'base-profile', tailored: false },
      review,
      score: review.score,
    });
    return { cv, coverLetter: baseCoverLetter(d, job) };
  }

  const out = await completeJson<{ cvMarkdown: string; coverLetter: string; changes: string[] }>({
    messages: [
      {
        role: 'system',
        content:
          'You are an expert CV writer who optimises for ATS parsers and human recruiters. ' +
          'Rewrite the candidate CV so it targets the specific job. Rules you must never break:\n' +
          '• NEVER invent employers, job titles, dates, degrees, certifications or skills the candidate does not have.\n' +
          '• You MAY re-order, re-word, merge and quantify existing bullets, and mirror the posting\'s terminology for things the candidate genuinely did.\n' +
          '• Keep it to one page for <8 years experience, two pages otherwise.\n' +
          '• Use plain ATS-safe markdown: # name, ## section headings, ### role — company, - bullets. No tables, no columns, no images, no emoji.\n' +
          '• Start every bullet with a strong past-tense verb; include a number/metric wherever the profile supports one.\n' +
          '• Put a "Core Skills" line near the top containing the posting\'s keywords that the candidate actually has.\n' +
          'Also write a 180-230 word cover letter: specific hook about the company, two evidence paragraphs, confident close. No clichés, no "I am writing to apply".\n' +
          'Return ONLY JSON: {"cvMarkdown":"...","coverLetter":"...","changes":["what you changed and why"]}',
      },
      {
        role: 'user',
        content:
          `CANDIDATE PROFILE:\n${profileSummary(d)}\n\nTARGET JOB:\n${jobSummary(job)}\n\n` +
          `Candidate's tone preference: ${d.toneOfVoice || 'professional, concise, confident'}\n` +
          (opts.instructions ? `Extra instructions from the candidate: ${opts.instructions}\n` : ''),
      },
    ],
    temperature: 0.35,
    maxTokens: 6000,
  });

  const markdown = (out.cvMarkdown || renderBaseCv(d)).trim();
  const review = await reviewCv(markdown, job, profile);
  const cv = saveCv({
    profileId: profile.id,
    jobId: job.id,
    label: `${job.title} @ ${job.company}`,
    markdown,
    structured: { tailored: true, changes: out.changes ?? [] },
    review,
    score: review.score,
  });
  return { cv, coverLetter: (out.coverLetter || baseCoverLetter(d, job)).trim() };
}

function baseCoverLetter(d: ProfileData, job: Job): string {
  const topSkills = (d.skills ?? []).slice(0, 4).join(', ');
  const latest = d.experience?.[0];
  return [
    `Dear ${job.company} hiring team,`,
    '',
    `Your opening for ${job.title} lines up closely with what I do: ${d.headline || 'building and shipping software'}${topSkills ? `, with daily hands-on work in ${topSkills}` : ''}.`,
    '',
    latest
      ? `At ${latest.company} I worked as ${latest.title}. ${(latest.bullets ?? [])[0] ?? ''} That experience maps directly onto the responsibilities in your posting.`
      : `My background covers ${topSkills || 'the core requirements of this role'}, and I am keen to apply it to the problems ${job.company} is solving.`,
    '',
    `I am ${d.noticePeriod ? `available in ${d.noticePeriod}` : 'available to start promptly'}${d.remotePreference === 'remote' ? ' and set up for fully remote work' : ''}. I would welcome a short conversation about how I can contribute.`,
    '',
    'Kind regards,',
    d.fullName || '',
    [d.email, d.phone].filter(Boolean).join(' · '),
  ].join('\n');
}

/* ---------------------------------- review --------------------------------- */

const ACTION_VERBS = /^(led|built|shipped|designed|launched|owned|drove|reduced|increased|improved|migrated|automated|scaled|delivered|implemented|architected|optimised|optimized|created|managed|mentored|cut|grew|saved|resolved|developed|established|negotiated|streamlined)\b/i;

export function heuristicReview(markdown: string, job: Job, d: ProfileData): CvReview {
  const issues: CvReview['issues'] = [];
  const strengths: string[] = [];
  const text = markdown.toLowerCase();
  const words = markdown.split(/\s+/).filter(Boolean).length;
  const bullets = markdown.split('\n').filter((l) => /^\s*[-*•]\s+/.test(l));

  let score = 62;

  if (d.email && markdown.includes(d.email)) { score += 5; strengths.push('Contact email present and parseable'); }
  else issues.push({ severity: 'high', issue: 'No email address on the CV', fix: 'Add your email to the contact line — ATS parsers reject CVs without one.' });

  if (d.phone && markdown.includes(d.phone)) score += 3;
  else issues.push({ severity: 'medium', issue: 'No phone number', fix: 'Add a phone number with country code.' });

  if (/##\s*(professional summary|summary|profile)/i.test(markdown)) { score += 4; strengths.push('Has a summary section'); }
  else issues.push({ severity: 'medium', issue: 'Missing professional summary', fix: 'Add a 2–3 line summary naming the target role.' });

  if (/##\s*(core skills|skills|technical skills)/i.test(markdown)) { score += 5; strengths.push('Dedicated skills section for keyword parsing'); }
  else issues.push({ severity: 'high', issue: 'No skills section', fix: 'Add a "Core Skills" line — most ATS keyword filters read this first.' });

  if (bullets.length >= 6) { score += 5; strengths.push(`${bullets.length} achievement bullets`); }
  else issues.push({ severity: 'medium', issue: 'Too few bullet points', fix: 'Aim for 3–5 bullets per recent role.' });

  const quantified = bullets.filter((b) => /\d/.test(b)).length;
  if (bullets.length && quantified / bullets.length >= 0.4) { score += 6; strengths.push(`${quantified} bullets carry a metric`); }
  else issues.push({ severity: 'high', issue: 'Few quantified results', fix: 'Add numbers: %, time saved, users served, revenue, latency. Even estimates beat none.' });

  const weakStarts = bullets.filter((b) => !ACTION_VERBS.test(b.replace(/^\s*[-*•]\s+/, ''))).length;
  if (bullets.length && weakStarts / bullets.length > 0.5) {
    issues.push({ severity: 'medium', issue: 'Bullets do not start with action verbs', fix: 'Rewrite as "Built…", "Reduced…", "Led…" instead of "Responsible for…".' });
  } else if (bullets.length) { score += 4; strengths.push('Bullets lead with strong action verbs'); }

  if (words > 1100) issues.push({ severity: 'medium', issue: `CV is long (${words} words)`, fix: 'Cut to ~700–900 words for two pages; recruiters skim for 7 seconds.' });
  else if (words < 250) issues.push({ severity: 'high', issue: `CV is very short (${words} words)`, fix: 'Expand your recent roles with concrete achievements.' });
  else { score += 4; strengths.push(`Length is recruiter-friendly (${words} words)`); }

  if (/\||<table|!\[/.test(markdown)) issues.push({ severity: 'high', issue: 'Tables or images detected', fix: 'Remove them — many ATS parsers drop table content entirely.' });

  const jobKeywords = extractKeywords(job);
  const matched = jobKeywords.filter((k) => text.includes(k.toLowerCase()));
  const missing = jobKeywords.filter((k) => !text.includes(k.toLowerCase()));
  const coverage = jobKeywords.length ? matched.length / jobKeywords.length : 0.5;
  score += Math.round(coverage * 14);
  if (coverage >= 0.6) strengths.push(`${Math.round(coverage * 100)}% of the posting's keywords are covered`);
  else if (missing.length) issues.push({ severity: 'high', issue: `Missing posting keywords: ${missing.slice(0, 6).join(', ')}`, fix: 'Work these into your skills line or bullets — only where genuinely true.' });

  const atsScore = Math.max(20, Math.min(99, score - (issues.filter((i) => i.severity === 'high').length * 3)));
  score = Math.max(20, Math.min(99, score));

  return {
    score,
    atsScore,
    verdict: score >= 85 ? 'Strong — ready to submit.' : score >= 70 ? 'Good — a few fixes would raise your callback odds.' : 'Needs work before you submit.',
    strengths: strengths.slice(0, 6),
    issues: issues.slice(0, 8),
    keywordCoverage: { matched: matched.slice(0, 20), missing: missing.slice(0, 15) },
    suggestions: [
      missing.length ? `Mirror these terms where true: ${missing.slice(0, 5).join(', ')}.` : 'Keyword coverage is solid.',
      'Save and upload as PDF unless the form explicitly asks for .docx.',
      `Name the file "${(d.fullName || 'candidate').replace(/\s+/g, '-')}-${job.title.split(' ').slice(0, 2).join('-')}-CV.pdf".`,
    ],
  };
}

export function extractKeywords(job: Job): string[] {
  const source = `${job.title} ${(job.tags ?? []).join(' ')} ${job.description ?? ''}`;
  const KNOWN = [
    'typescript', 'javascript', 'python', 'java', 'golang', 'go', 'rust', 'c++', 'c#', 'php', 'ruby', 'kotlin', 'swift',
    'react', 'next.js', 'nextjs', 'vue', 'angular', 'svelte', 'node.js', 'nodejs', 'express', 'nestjs', 'django', 'flask',
    'fastapi', 'spring', 'laravel', 'rails', '.net', 'graphql', 'rest', 'grpc', 'websocket',
    'postgresql', 'mysql', 'mongodb', 'redis', 'elasticsearch', 'sqlite', 'dynamodb', 'snowflake', 'bigquery',
    'aws', 'gcp', 'azure', 'docker', 'kubernetes', 'terraform', 'ansible', 'jenkins', 'github actions', 'ci/cd',
    'linux', 'nginx', 'kafka', 'rabbitmq', 'celery', 'airflow', 'spark', 'dbt',
    'machine learning', 'deep learning', 'nlp', 'llm', 'pytorch', 'tensorflow', 'pandas', 'numpy', 'scikit-learn',
    'tailwind', 'sass', 'figma', 'storybook', 'accessibility', 'jest', 'pytest', 'cypress', 'playwright', 'selenium',
    'agile', 'scrum', 'jira', 'product management', 'roadmap', 'stakeholder', 'a/b testing', 'analytics',
    'n8n', 'zapier', 'make', 'webhooks', 'oauth', 'microservices', 'serverless', 'observability', 'prometheus', 'grafana',
  ];
  const lower = source.toLowerCase();
  const found = KNOWN.filter((k) => lower.includes(k));
  const tagged = (job.tags ?? []).map((t) => t.toLowerCase()).filter((t) => t.length > 1 && t.length < 30);
  return [...new Set([...found, ...tagged])].slice(0, 26);
}

export async function reviewCv(markdown: string, job: Job, profile: Profile): Promise<CvReview> {
  const base = heuristicReview(markdown, job, profile.data);
  if (!hasProvider()) return base;
  try {
    const out = await completeJson<Partial<CvReview>>({
      messages: [
        {
          role: 'system',
          content:
            'You are an ATS auditor plus a hiring manager. Review this tailored CV against the job. ' +
            'Be specific and honest — flag anything fabricated-looking, vague or unquantified. ' +
            'score = overall fit-for-submission 0-100; atsScore = machine-parseability 0-100. ' +
            'Return ONLY JSON: {"score":n,"atsScore":n,"verdict":"one line","strengths":["..."],' +
            '"issues":[{"severity":"high|medium|low","issue":"...","fix":"..."}],' +
            '"keywordCoverage":{"matched":["..."],"missing":["..."]},"suggestions":["..."]}',
        },
        {
          role: 'user',
          content: `JOB:\n${jobSummary(job, 4000)}\n\nCANDIDATE (ground truth — flag anything in the CV not supported here):\n${profileSummary(profile.data)}\n\nCV:\n${markdown}`,
        },
      ],
      temperature: 0.15,
      maxTokens: 2500,
    });
    return {
      score: clamp(out.score ?? base.score),
      atsScore: clamp(out.atsScore ?? base.atsScore),
      verdict: out.verdict || base.verdict,
      strengths: (out.strengths ?? base.strengths).slice(0, 6).map(String),
      issues: (out.issues ?? base.issues).slice(0, 8).map((i) => ({
        severity: (['high', 'medium', 'low'].includes(i.severity) ? i.severity : 'medium') as 'high' | 'medium' | 'low',
        issue: String(i.issue ?? ''),
        fix: String(i.fix ?? ''),
      })),
      keywordCoverage: {
        matched: (out.keywordCoverage?.matched ?? base.keywordCoverage.matched).slice(0, 20).map(String),
        missing: (out.keywordCoverage?.missing ?? base.keywordCoverage.missing).slice(0, 15).map(String),
      },
      suggestions: (out.suggestions ?? base.suggestions).slice(0, 5).map(String),
    };
  } catch {
    return base;
  }
}

function clamp(n: unknown): number {
  const v = Math.round(Number(n));
  return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 60;
}

export async function improveCv(cvId: string, instructions: string): Promise<Cv> {
  const cv = getCv(cvId);
  if (!cv) throw new Error('CV not found');
  const job = cv.jobId ? getJob(cv.jobId) : undefined;
  const profile = getProfile(cv.profileId ?? undefined);
  if (!job || !profile) throw new Error('CV is missing its job or profile link');
  if (!hasProvider()) throw new Error('Add an AI provider in Settings to rewrite the CV.');
  const out = await completeJson<{ cvMarkdown: string; changes: string[] }>({
    messages: [
      {
        role: 'system',
        content:
          'Revise the CV per the candidate instructions. Never invent experience. Keep ATS-safe markdown. ' +
          'Return ONLY JSON: {"cvMarkdown":"...","changes":["..."]}',
      },
      {
        role: 'user',
        content: `INSTRUCTIONS: ${instructions}\n\nJOB:\n${jobSummary(job, 3000)}\n\nGROUND-TRUTH PROFILE:\n${profileSummary(profile.data)}\n\nCURRENT CV:\n${cv.markdown}`,
      },
    ],
    temperature: 0.3,
    maxTokens: 6000,
  });
  const markdown = (out.cvMarkdown || cv.markdown).trim();
  const review = await reviewCv(markdown, job, profile);
  return saveCv({
    id: cv.id,
    markdown,
    structured: { ...(cv.structured ?? {}), changes: out.changes ?? [], revised: true },
    review,
    score: review.score,
  });
}

/* ---------------------------- screening answers ---------------------------- */

export const COMMON_QUESTIONS: AnswerItem[] = [
  { question: 'Full name', answer: '', fieldHint: 'name', kind: 'text' },
  { question: 'Email address', answer: '', fieldHint: 'email', kind: 'text' },
  { question: 'Phone number', answer: '', fieldHint: 'tel', kind: 'text' },
  { question: 'Location / City', answer: '', fieldHint: 'address-level2', kind: 'text' },
  { question: 'LinkedIn profile', answer: '', fieldHint: 'linkedin', kind: 'text' },
  { question: 'Portfolio / GitHub', answer: '', fieldHint: 'github', kind: 'text' },
  { question: 'Years of relevant experience', answer: '', fieldHint: 'experience', kind: 'number' },
  { question: 'Are you legally authorised to work in this location?', answer: '', fieldHint: 'work authorization', kind: 'boolean' },
  { question: 'Will you now or in the future require visa sponsorship?', answer: '', fieldHint: 'sponsorship', kind: 'boolean' },
  { question: 'Expected salary', answer: '', fieldHint: 'salary', kind: 'text' },
  { question: 'Notice period / earliest start date', answer: '', fieldHint: 'notice', kind: 'text' },
  { question: 'Are you willing to relocate?', answer: '', fieldHint: 'relocate', kind: 'boolean' },
  { question: 'Why do you want to work here?', answer: '', fieldHint: 'motivation', kind: 'textarea' },
  { question: 'Highest level of education', answer: '', fieldHint: 'education', kind: 'text' },
];

export function answersFromProfile(d: ProfileData, job: Job): AnswerItem[] {
  const link = (re: RegExp) => (d.links ?? []).find((l) => re.test(l.url) || re.test(l.label))?.url ?? '';
  const edu = d.education?.[0];
  const custom = (re: RegExp) => (d.customAnswers ?? []).find((c) => re.test(c.question))?.answer;
  const items: AnswerItem[] = [
    { question: 'Full name', answer: d.fullName, fieldHint: 'name', kind: 'text', confidence: 1 },
    { question: 'First name', answer: d.fullName.split(' ')[0] ?? '', fieldHint: 'given-name', kind: 'text', confidence: 1 },
    { question: 'Last name', answer: d.fullName.split(' ').slice(1).join(' '), fieldHint: 'family-name', kind: 'text', confidence: 1 },
    { question: 'Email address', answer: d.email, fieldHint: 'email', kind: 'text', confidence: 1 },
    { question: 'Phone number', answer: d.phone, fieldHint: 'tel', kind: 'text', confidence: 1 },
    { question: 'Street address', answer: d.address, fieldHint: 'street-address', kind: 'text', confidence: 1 },
    { question: 'City', answer: d.city, fieldHint: 'address-level2', kind: 'text', confidence: 1 },
    { question: 'Postal code', answer: d.postalCode, fieldHint: 'postal-code', kind: 'text', confidence: 1 },
    { question: 'Country', answer: d.country, fieldHint: 'country', kind: 'text', confidence: 1 },
    { question: 'LinkedIn profile', answer: link(/linkedin/i), fieldHint: 'linkedin', kind: 'text', confidence: 0.95 },
    { question: 'GitHub profile', answer: link(/github/i), fieldHint: 'github', kind: 'text', confidence: 0.95 },
    { question: 'Portfolio / website', answer: link(/portfolio|website|personal|\.dev|\.me/i) || (d.links ?? [])[0]?.url || '', fieldHint: 'url', kind: 'text', confidence: 0.9 },
    { question: 'Years of relevant experience', answer: String(d.yearsExperience ?? ''), fieldHint: 'experience', kind: 'number', confidence: 0.95 },
    { question: 'Current job title', answer: d.experience?.[0]?.title ?? d.headline, fieldHint: 'organization-title', kind: 'text', confidence: 0.95 },
    { question: 'Current company', answer: d.experience?.[0]?.company ?? '', fieldHint: 'organization', kind: 'text', confidence: 0.95 },
    // Boolean-shaped answer first so a Yes/No select can be resolved, then the
    // nuance as a separate long-text field for forms that ask for detail.
    { question: 'Are you legally authorised to work in this location?', answer: custom(/authoris|authoriz|eligible|right to work/i) ?? (d.requiresSponsorship ? 'No' : 'Yes'), fieldHint: 'work authorization', kind: 'boolean', confidence: d.workAuthorization ? 0.8 : 0.55 },
    { question: 'Work authorisation details', answer: d.workAuthorization, fieldHint: 'work authorisation details', kind: 'textarea', confidence: 0.95 },
    { question: 'Will you now or in the future require visa sponsorship?', answer: d.requiresSponsorship ? 'Yes' : 'No', fieldHint: 'sponsorship', kind: 'boolean', confidence: 0.95 },
    { question: 'Expected salary', answer: d.salaryExpectation ? `${d.salaryExpectation} ${d.salaryCurrency}`.trim() : '', fieldHint: 'salary', kind: 'text', confidence: 0.9 },
    { question: 'Notice period / earliest start date', answer: d.noticePeriod || d.availabilityDate || '', fieldHint: 'notice', kind: 'text', confidence: 0.9 },
    { question: 'Are you willing to relocate?', answer: d.willingToRelocate ? 'Yes' : 'No', fieldHint: 'relocate', kind: 'boolean', confidence: 0.95 },
    { question: 'Preferred work arrangement', answer: d.remotePreference, fieldHint: 'remote', kind: 'select', options: ['remote', 'hybrid', 'onsite', 'any'], confidence: 0.95 },
    { question: 'Highest level of education', answer: edu ? `${edu.degree}${edu.field ? ` in ${edu.field}` : ''} — ${edu.school}` : '', fieldHint: 'education', kind: 'text', confidence: 0.95 },
    { question: 'Gender', answer: d.gender || 'Prefer not to say', fieldHint: 'sex', kind: 'select', confidence: 0.9 },
    { question: 'Pronouns', answer: d.pronouns || '', fieldHint: 'pronouns', kind: 'text', confidence: 0.9 },
    { question: 'Date of birth', answer: d.dateOfBirth || '', fieldHint: 'bday', kind: 'date', confidence: 0.9 },
    { question: 'Nationality', answer: d.nationality || '', fieldHint: 'nationality', kind: 'text', confidence: 0.9 },
    { question: 'Veteran status', answer: d.veteranStatus || 'Prefer not to say', fieldHint: 'veteran', kind: 'select', confidence: 0.85 },
    { question: 'Disability status', answer: d.disabilityStatus || 'Prefer not to say', fieldHint: 'disability', kind: 'select', confidence: 0.85 },
    { question: 'Race / ethnicity', answer: d.raceEthnicity || 'Prefer not to say', fieldHint: 'ethnicity', kind: 'select', confidence: 0.85 },
    { question: 'Driving licence', answer: d.drivingLicence || '', fieldHint: 'licence', kind: 'text', confidence: 0.9 },
    { question: 'Willingness to travel', answer: d.travelWillingness || '', fieldHint: 'travel', kind: 'text', confidence: 0.9 },
    { question: 'Languages spoken', answer: (d.languages ?? []).map((l) => `${l.name} (${l.level})`).join(', '), fieldHint: 'language', kind: 'text', confidence: 0.95 },
    { question: 'Key skills', answer: (d.skills ?? []).join(', '), fieldHint: 'skills', kind: 'textarea', confidence: 0.95 },
    { question: 'Why do you want to work here?', answer: '', fieldHint: 'motivation', kind: 'textarea', confidence: 0.5 },
    { question: 'Cover letter', answer: '', fieldHint: 'cover letter', kind: 'textarea', confidence: 0.5 },
    ...(d.customAnswers ?? []).map((c) => ({ question: c.question, answer: c.answer, fieldHint: c.question.toLowerCase(), kind: 'textarea' as const, confidence: 1 })),
  ];
  return items.filter((a) => a.answer !== '' || a.fieldHint === 'motivation' || a.fieldHint === 'cover letter');
}

export async function generateAnswers(opts: { jobId: string; profileId?: string; questions?: string[]; coverLetter?: string }): Promise<AnswerItem[]> {
  const job = getJob(opts.jobId);
  if (!job) throw new Error('Job not found');
  const profile = getProfile(opts.profileId);
  if (!profile) throw new Error('No profile configured');
  const base = answersFromProfile(profile.data, job);
  const motivation = baseCoverLetter(profile.data, job).split('\n').filter(Boolean).slice(1, 3).join(' ');
  for (const a of base) {
    if (a.fieldHint === 'motivation') { a.answer = motivation; a.confidence = 0.7; }
    if (a.fieldHint === 'cover letter') { a.answer = opts.coverLetter ?? baseCoverLetter(profile.data, job); a.confidence = 0.9; }
  }

  const extraQuestions = opts.questions?.length
    ? opts.questions
    : inferQuestions(job);

  if (!extraQuestions.length || !hasProvider()) return base;

  try {
    const out = await completeJson<{ answers: AnswerItem[] }>({
      messages: [
        {
          role: 'system',
          content:
            'You fill in a job application form for the candidate. Answer each question truthfully using ONLY the profile. ' +
            'If the profile does not contain the answer, set answer to "" and confidence below 0.4 so the candidate fills it manually — never guess facts. ' +
            'For "why this company" style questions write 60-110 specific words referencing the posting. ' +
            'Return ONLY JSON: {"answers":[{"question","answer","kind":"text|textarea|select|boolean|number|date","confidence":0..1}]}',
        },
        {
          role: 'user',
          content: `PROFILE:\n${profileSummary(profile.data)}\n\nJOB:\n${jobSummary(job, 4000)}\n\nQUESTIONS:\n${extraQuestions.map((q, i) => `${i + 1}. ${q}`).join('\n')}`,
        },
      ],
      temperature: 0.25,
      maxTokens: 3000,
    });
    const generated = (out.answers ?? []).filter((a) => a.question).map((a) => ({
      question: String(a.question),
      answer: String(a.answer ?? ''),
      kind: (a.kind ?? 'textarea') as AnswerItem['kind'],
      fieldHint: String(a.question).toLowerCase().slice(0, 60),
      confidence: Math.max(0, Math.min(1, Number(a.confidence ?? 0.6))),
    }));
    const seen = new Set(base.map((b) => b.question.toLowerCase()));
    return [...base, ...generated.filter((g) => !seen.has(g.question.toLowerCase()))];
  } catch {
    return base;
  }
}

/** Guess the screening questions a posting is likely to ask, from its text. */
export function inferQuestions(job: Job): string[] {
  const text = `${job.description ?? ''}`.toLowerCase();
  const q: string[] = ['Why do you want to work here?'];
  if (/sponsor|visa|authoriz|authoris|right to work/.test(text)) q.push('Do you have the right to work in this location without sponsorship?');
  if (/salary|compensation|pay range|expectation/.test(text)) q.push('What are your salary expectations?');
  if (/notice|start date|available|join/.test(text)) q.push('When can you start?');
  if (/relocat/.test(text)) q.push('Are you willing to relocate?');
  if (/travel/.test(text)) q.push('Are you able to travel as required by this role?');
  if (/portfolio|github|sample|work example/.test(text)) q.push('Please share links to relevant work samples.');
  if (/cover letter/.test(text)) q.push('Cover letter');
  if (/referral|hear about/.test(text)) q.push('How did you hear about this role?');
  if (/english|language/.test(text)) q.push('What is your proficiency in the required languages?');
  return q;
}
