import { NextRequest } from 'next/server';
import { get, run } from '@/lib/db';
import { saveProfile, savePlatform, listJobs, upsertJob, getProfile, createApplication, updateApplication, addEvent, updateJob } from '@/lib/store';
import { patchSettings } from '@/lib/secrets';
import { DEFAULT_PLATFORMS } from '@/lib/jobs/adapters';
import { DEMO_JOBS } from '@/lib/jobs/demo';
import { heuristicMatch } from '@/lib/ai/match';
import { renderBaseCv, heuristicReview, answersFromProfile } from '@/lib/ai/cv';
import { saveCv } from '@/lib/store';
import { EMPTY_PROFILE, type ProfileData } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SAMPLE_PROFILE: ProfileData = {
  ...EMPTY_PROFILE,
  fullName: 'Ayesha Rahman',
  headline: 'Full-Stack Engineer · TypeScript, Node.js, React',
  email: 'ayesha.rahman@example.com',
  phone: '+92 300 1234567',
  city: 'Lahore',
  country: 'Pakistan',
  address: 'House 12, Street 4, Gulberg III',
  postalCode: '54660',
  nationality: 'Pakistani',
  summary:
    'Full-stack engineer with 6 years building multi-tenant SaaS products. I own features end to end — Next.js interfaces, Node/TypeScript APIs, PostgreSQL data models and the AWS pipeline that ships them. Most recent focus: workflow automation and LLM-assisted tooling.',
  yearsExperience: 6,
  skills: ['TypeScript', 'JavaScript', 'React', 'Next.js', 'Node.js', 'PostgreSQL', 'Redis', 'Docker', 'AWS', 'Terraform', 'GraphQL', 'REST', 'Jest', 'Playwright', 'CI/CD', 'n8n', 'Python'],
  softSkills: ['Technical mentoring', 'Written communication', 'Cross-functional collaboration'],
  languages: [{ name: 'English', level: 'Professional' }, { name: 'Urdu', level: 'Native' }],
  experience: [
    {
      company: 'Systems Limited',
      title: 'Senior Software Engineer',
      location: 'Lahore, Pakistan',
      start: '2022-03',
      current: true,
      bullets: [
        'Led the rebuild of a multi-tenant logistics dashboard in Next.js and TypeScript, cutting p95 page load from 4.1s to 1.2s for 18,000 monthly users.',
        'Designed PostgreSQL schema and query layer for shipment tracking; reduced average API latency 62% by adding covering indexes and materialised views.',
        'Built an n8n + LLM triage pipeline that auto-classifies 3,000 support tickets a week, removing roughly 25 hours of manual work per month.',
        'Mentored three engineers, introduced Playwright end-to-end tests and raised critical-path coverage from 21% to 78%.',
      ],
      tech: ['TypeScript', 'Next.js', 'Node.js', 'PostgreSQL', 'AWS', 'n8n', 'Playwright'],
    },
    {
      company: 'TkXel',
      title: 'Software Engineer',
      location: 'Lahore, Pakistan',
      start: '2019-07',
      end: '2022-02',
      bullets: [
        'Shipped 14 client-facing React applications and the shared component library they were built on.',
        'Migrated a legacy Express monolith to containerised services on AWS ECS with zero-downtime deploys.',
        'Automated release pipelines in GitHub Actions, cutting deploy time from 40 minutes to 7.',
      ],
      tech: ['React', 'Node.js', 'Docker', 'AWS', 'GitHub Actions'],
    },
  ],
  education: [
    { school: 'FAST NUCES', degree: 'BS', field: 'Computer Science', start: '2015', end: '2019', grade: 'CGPA 3.71 / 4.00' },
  ],
  projects: [
    {
      name: 'Flowkit',
      role: 'Creator',
      url: 'https://github.com/example/flowkit',
      description: 'Open-source n8n node pack for LLM document extraction — 640 GitHub stars, used in production by four companies.',
      tech: ['TypeScript', 'n8n', 'OpenAI API'],
    },
  ],
  certifications: [{ name: 'AWS Certified Solutions Architect – Associate', issuer: 'Amazon Web Services', year: '2023' }],
  awards: ['Employee of the Quarter, Systems Limited (Q2 2024)'],
  links: [
    { label: 'LinkedIn', url: 'https://linkedin.com/in/example-ayesha' },
    { label: 'GitHub', url: 'https://github.com/example-ayesha' },
    { label: 'Portfolio', url: 'https://ayesha.dev' },
  ],
  targetRoles: ['Senior Full-Stack Engineer', 'Backend Engineer', 'AI Automation Engineer'],
  targetIndustries: ['B2B SaaS', 'Developer tools', 'Logistics tech'],
  preferredLocations: ['Remote', 'Lahore', 'Europe'],
  remotePreference: 'remote',
  willingToRelocate: true,
  employmentTypes: ['Full-time', 'Contract'],
  salaryExpectation: '70000',
  salaryCurrency: 'USD',
  noticePeriod: '30 days',
  workAuthorization: 'Pakistani citizen; requires sponsorship for EU/US roles',
  requiresSponsorship: true,
  availabilityDate: '2026-01-01',
  travelWillingness: 'Up to 20%',
  drivingLicence: 'Valid Pakistani licence',
  customAnswers: [{ question: 'How did you hear about this role?', answer: 'Through Jober automated discovery' }],
  toneOfVoice: 'professional, concise, confident',
  extraNotes: 'Prefers async-first teams. Open to a 4-hour overlap with European hours.',
};

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const reset = Boolean(body.reset);

  if (reset) {
    for (const table of ['application_events', 'applications', 'cvs', 'jobs', 'mail_messages', 'messages', 'conversations', 'sync_runs']) {
      run(`DELETE FROM ${table}`);
    }
  }

  // 1. platforms
  const { listPlatforms } = await import('@/lib/store');
  const existing = listPlatforms();
  let platformsAdded = 0;
  for (const p of DEFAULT_PLATFORMS) {
    if (existing.some((e) => e.name.toLowerCase() === p.name.toLowerCase())) continue;
    savePlatform({ name: p.name, url: p.url, adapter: p.adapter, enabled: p.enabled, notes: p.notes, config: p.config ?? {} });
    platformsAdded++;
  }

  // 2. profile
  let profile = getProfile();
  if (!profile || body.sampleProfile) {
    profile = saveProfile({ label: 'Ayesha Rahman — sample', data: SAMPLE_PROFILE, isActive: true });
  }
  patchSettings({ activeProfileId: profile.id, demoMode: true, onboarded: true });

  // 3. sample jobs + matches
  let jobsAdded = 0;
  if (listJobs({ limit: 5 }).length === 0 || body.forceJobs) {
    for (const raw of DEMO_JOBS) {
      const job = upsertJob({
        profileId: profile.id,
        platformName: 'Sample board',
        externalId: raw.externalId,
        title: raw.title,
        company: raw.company,
        location: raw.location,
        remote: raw.remote,
        employmentType: raw.employmentType,
        salaryMin: raw.salaryMin,
        salaryMax: raw.salaryMax,
        currency: raw.currency,
        salaryText: raw.salaryText,
        description: raw.description,
        url: raw.url,
        applyUrl: raw.applyUrl,
        tags: raw.tags,
        postedAt: raw.postedAt,
        demo: true,
      });
      const match = heuristicMatch(job, profile);
      updateJob(job.id, { matchScore: match.score, matchReasons: match.reasons, matchGaps: match.gaps });
      jobsAdded++;
    }
  }

  // 4. a realistic pipeline so the dashboard is not empty
  let appsAdded = 0;
  if (body.withPipeline !== false) {
    const jobs = listJobs({ limit: 20 });
    const plan: { index: number; status: 'applied' | 'interview' | 'rejected' | 'offer' | 'screening' | 'ready'; daysAgo: number }[] = [
      { index: 0, status: 'interview', daysAgo: 12 },
      { index: 1, status: 'applied', daysAgo: 9 },
      { index: 3, status: 'rejected', daysAgo: 16 },
      { index: 4, status: 'screening', daysAgo: 6 },
      { index: 2, status: 'ready', daysAgo: 2 },
    ];
    for (const step of plan) {
      const job = jobs[step.index];
      if (!job) continue;
      const exists = get('SELECT id FROM applications WHERE job_id = ?', job.id);
      if (exists) continue;
      const markdown = renderBaseCv(profile.data);
      const review = heuristicReview(markdown, job, profile.data);
      const cv = saveCv({
        profileId: profile.id, jobId: job.id, label: `${job.title} @ ${job.company}`,
        markdown, structured: { source: 'sample' }, review, score: review.score,
      });
      const app = createApplication({
        jobId: job.id, profileId: profile.id, cvId: cv.id,
        answers: answersFromProfile(profile.data, job), status: 'draft',
        coverLetter: `Dear ${job.company} team,\n\nYour ${job.title} opening maps closely onto my work at Systems Limited, where I led a Next.js/TypeScript rebuild serving 18,000 monthly users and cut p95 load time from 4.1s to 1.2s.\n\nI would welcome a conversation about how I can help your team ship faster.\n\nKind regards,\n${profile.data.fullName}`,
      });
      const when = new Date(Date.now() - step.daysAgo * 86400000).toISOString();
      updateApplication(app.id, {
        status: step.status,
        appliedAt: step.status === 'ready' ? null : when,
        submittedVia: step.status === 'ready' ? null : 'bookmarklet',
      });
      updateJob(job.id, { status: step.status === 'ready' ? 'applying' : 'applied' });
      addEvent(app.id, 'cv', `CV tailored (score ${review.score})`, review.verdict, 'ai');
      if (step.status !== 'ready') addEvent(app.id, 'submitted', 'Application submitted', 'via bookmarklet', 'user');
      if (step.status === 'interview') addEvent(app.id, 'mail', 'Interview invited — Technical round', 'HR asked for availability next week', 'gmail');
      if (step.status === 'rejected') addEvent(app.id, 'mail', 'Rejection — moving forward with other candidates', 'Auto-classified from Gmail', 'gmail');
      if (step.status === 'screening') addEvent(app.id, 'mail', 'Application received', 'Auto-acknowledgement from the ATS', 'gmail');
      appsAdded++;
    }
  }

  return Response.json({
    ok: true,
    profileId: profile.id,
    platformsAdded,
    jobsAdded,
    appsAdded,
    note: 'Sample workspace loaded. Everything is flagged as demo data — clear it any time from Settings → Data.',
  });
}

export async function DELETE() {
  for (const table of ['application_events', 'applications', 'cvs', 'jobs', 'mail_messages', 'messages', 'conversations', 'sync_runs']) {
    run(`DELETE FROM ${table}`);
  }
  run('DELETE FROM settings WHERE key = ?', 'lastN8nCallbackAt');
  patchSettings({ demoMode: false });
  return Response.json({ ok: true, note: 'All jobs, applications, CVs, emails and chats cleared. Profiles, providers and platforms were kept.' });
}
