import { searchJobs } from '../jobs/search';
import { scoreJobs } from '../ai/match';
import { tailorCv, generateAnswers, improveCv } from '../ai/cv';
import { syncGmail, listMail, gmailStatus, labelFor } from '../gmail';
import { syncJobsToNotion, notionStatus, pullStatusesFromNotion } from '../notion';
import { dispatch, n8nStatus } from '../n8n';
import { getSettings, patchSettings } from '../secrets';
import { hasProvider } from '../ai/client';
import {
  listJobs, getJob, updateJob, listApplications, getApplication, getApplicationForJob,
  createApplication, updateApplication, addEvent, listPlatforms, listProviders, getProfile, saveProfile,
  listCvs, recentRuns,
} from '../store';
import { buildStats } from '../stats';
import { STATUS_META, type ApplicationStatus, type ToolSpec } from '../types';

export type Artifact =
  | { kind: 'jobs'; jobs: unknown[] }
  | { kind: 'cv-review'; applicationId: string; jobId: string; cvId: string; jobTitle: string; company: string; score: number; review: unknown; markdown: string; coverLetter: string }
  | { kind: 'apply-links'; links: { applicationId: string; jobTitle: string; company: string; url: string; token: string }[] }
  | { kind: 'stats'; stats: unknown }
  | { kind: 'inbox'; messages: unknown[]; summary: string }
  | { kind: 'platform-outcomes'; outcomes: unknown[] };

export type ToolOutcome = { result: unknown; artifacts?: Artifact[] };

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : v === undefined || v === null ? fallback : String(v));
const num = (v: unknown, fallback: number): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const arr = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => String(x)).filter(Boolean) : typeof v === 'string' && v ? [v] : []);

export function baseUrlFrom(request?: Request): string {
  const s = getSettings();
  if (s.publicBaseUrl) return s.publicBaseUrl.replace(/\/+$/, '');
  if (process.env.JOBER_PUBLIC_URL) return process.env.JOBER_PUBLIC_URL.replace(/\/+$/, '');
  if (request) {
    const url = new URL(request.url);
    const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || url.host;
    const proto = request.headers.get('x-forwarded-proto') || url.protocol.replace(':', '');
    return `${proto}://${host}`;
  }
  return 'http://localhost:3000';
}

/** Resolve a job reference the model may express as an id, an index, or "company — title". */
function resolveJob(ref: string) {
  const direct = getJob(ref);
  if (direct) return direct;
  const jobs = listJobs({ limit: 400 });
  const lower = ref.toLowerCase().trim();
  return (
    jobs.find((j) => `${j.company} — ${j.title}`.toLowerCase() === lower) ||
    jobs.find((j) => j.title.toLowerCase() === lower) ||
    jobs.find((j) => j.url === ref) ||
    jobs.find((j) => `${j.title} ${j.company}`.toLowerCase().includes(lower)) ||
    jobs.find((j) => j.company.toLowerCase().includes(lower) && lower.length > 3)
  );
}

function resolveApplication(ref: string) {
  const direct = getApplication(ref);
  if (direct) return direct;
  const job = resolveJob(ref);
  return job ? getApplicationForJob(job.id) : undefined;
}

function compactJob(j: ReturnType<typeof getJob>) {
  if (!j) return null;
  return {
    id: j.id,
    title: j.title,
    company: j.company,
    location: j.location,
    remote: j.remote,
    salary: j.salaryText,
    matchScore: j.matchScore,
    reasons: j.matchReasons.slice(0, 3),
    gaps: j.matchGaps.slice(0, 2),
    platform: j.platformName,
    url: j.url,
    status: j.status,
    postedAt: j.postedAt,
    demo: j.demo,
  };
}

/* --------------------------------- tool specs ------------------------------ */

export const TOOLS: ToolSpec[] = [
  {
    name: 'search_jobs',
    description:
      'Search the enabled job platforms for live listings AND score them against the candidate profile in one step. Uses the profile when keywords are omitted. Returns a ranked list — no separate score_jobs call needed.',
    parameters: {
      type: 'object',
      properties: {
        keywords: { type: 'string', description: 'Role / skill search terms, e.g. "senior backend engineer python"' },
        location: { type: 'string', description: 'City, country or region' },
        remoteOnly: { type: 'boolean' },
        platforms: { type: 'array', items: { type: 'string' }, description: 'Platform names to restrict the search to. Omit for all enabled platforms.' },
        limit: { type: 'number', description: 'Max listings per platform (default 25)' },
        postedWithinDays: { type: 'number', description: 'Only jobs posted in the last N days' },
      },
    },
  },
  {
    name: 'score_jobs',
    description:
      'Re-score jobs against the candidate profile (0-100) with reasons and gaps. search_jobs already scores what it finds — use this only to re-rank stored jobs after the profile changes, or to score a specific set.',
    parameters: {
      type: 'object',
      properties: {
        jobIds: { type: 'array', items: { type: 'string' } },
        limit: { type: 'number', description: 'How many recent jobs to score when jobIds is omitted (default 20)' },
        rescore: { type: 'boolean', description: 'Re-score jobs that already have a score' },
      },
    },
  },
  {
    name: 'list_jobs',
    description: 'List jobs already stored in the workspace, ranked by match score. Cheap — use this before searching again.',
    parameters: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['all', 'new', 'shortlisted', 'applying', 'applied', 'skipped', 'closed'] },
        minScore: { type: 'number' },
        query: { type: 'string' },
        limit: { type: 'number' },
      },
    },
  },
  {
    name: 'get_job',
    description: 'Full detail for one job, including the description.',
    parameters: { type: 'object', properties: { jobId: { type: 'string' } }, required: ['jobId'] },
  },
  {
    name: 'shortlist_jobs',
    description: 'Mark jobs as shortlisted (or skipped) without applying.',
    parameters: {
      type: 'object',
      properties: {
        jobIds: { type: 'array', items: { type: 'string' } },
        status: { type: 'string', enum: ['shortlisted', 'skipped', 'new'] },
      },
      required: ['jobIds'],
    },
  },
  {
    name: 'prepare_application',
    description:
      'Build a tailored CV, an ATS review, a cover letter and draft screening answers for one or more jobs. This does NOT submit anything — it produces the review the candidate must approve. Use this when the candidate says "apply to this/all".',
    parameters: {
      type: 'object',
      properties: {
        jobIds: { type: 'array', items: { type: 'string' }, description: 'Job ids, or "company — title" strings' },
        instructions: { type: 'string', description: 'Extra tailoring instructions from the candidate' },
        questions: { type: 'array', items: { type: 'string' }, description: 'Specific screening questions the employer asks' },
      },
      required: ['jobIds'],
    },
  },
  {
    name: 'approve_application',
    description:
      'After the candidate explicitly approves the CV review, mark applications ready and generate the prefilled-form review links. Optionally trigger the n8n browser workflow. Never call this without explicit approval.',
    parameters: {
      type: 'object',
      properties: {
        applicationIds: { type: 'array', items: { type: 'string' } },
        triggerAutomation: { type: 'boolean', description: 'Also fire the n8n prefill workflow (default true when configured)' },
      },
      required: ['applicationIds'],
    },
  },
  {
    name: 'mark_applied',
    description: 'Record that the candidate actually submitted the application on the employer site.',
    parameters: {
      type: 'object',
      properties: {
        applicationIds: { type: 'array', items: { type: 'string' } },
        submittedVia: { type: 'string', description: 'e.g. "manual", "bookmarklet", "extension", "n8n"' },
      },
      required: ['applicationIds'],
    },
  },
  {
    name: 'update_status',
    description: 'Change an application stage (interview, rejected, offer, …) and log a note.',
    parameters: {
      type: 'object',
      properties: {
        applicationId: { type: 'string' },
        status: { type: 'string', enum: Object.keys(STATUS_META) },
        note: { type: 'string' },
      },
      required: ['applicationId', 'status'],
    },
  },
  {
    name: 'pipeline_summary',
    description: 'Dashboard numbers: jobs found, applied, interviews, offers, rejections, response rate, per-platform breakdown.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'check_inbox',
    description:
      'Read Gmail for replies from job platforms / employers, classify them (acknowledgement, assessment, interview, offer, rejection) and auto-update application stages. Use when the candidate asks "did I get any mail?".',
    parameters: {
      type: 'object',
      properties: {
        days: { type: 'number', description: 'Look-back window in days (default from settings)' },
        max: { type: 'number', description: 'Max messages to read (default 60)' },
      },
    },
  },
  {
    name: 'read_tracked_mail',
    description: 'Show already-synced job-related emails without hitting Gmail again.',
    parameters: { type: 'object', properties: { limit: { type: 'number' } } },
  },
  {
    name: 'sync_notion',
    description: 'Push the job + application list into the Notion database, or pull manual status edits back from Notion.',
    parameters: {
      type: 'object',
      properties: {
        direction: { type: 'string', enum: ['push', 'pull', 'both'] },
        limit: { type: 'number' },
      },
    },
  },
  {
    name: 'improve_cv',
    description: 'Rewrite an existing tailored CV following the candidate feedback, then re-review it.',
    parameters: {
      type: 'object',
      properties: { cvId: { type: 'string' }, instructions: { type: 'string' } },
      required: ['cvId', 'instructions'],
    },
  },
  {
    name: 'update_profile',
    description:
      'Save candidate details gathered in chat into the active profile (creates one if missing). Only include fields the candidate actually stated.',
    parameters: {
      type: 'object',
      properties: {
        fullName: { type: 'string' }, headline: { type: 'string' }, email: { type: 'string' }, phone: { type: 'string' },
        city: { type: 'string' }, country: { type: 'string' }, summary: { type: 'string' },
        yearsExperience: { type: 'number' },
        skills: { type: 'array', items: { type: 'string' } },
        targetRoles: { type: 'array', items: { type: 'string' } },
        preferredLocations: { type: 'array', items: { type: 'string' } },
        remotePreference: { type: 'string', enum: ['remote', 'hybrid', 'onsite', 'any'] },
        salaryExpectation: { type: 'string' }, salaryCurrency: { type: 'string' },
        noticePeriod: { type: 'string' }, workAuthorization: { type: 'string' },
        requiresSponsorship: { type: 'boolean' }, willingToRelocate: { type: 'boolean' },
        experience: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              company: { type: 'string' }, title: { type: 'string' }, location: { type: 'string' },
              start: { type: 'string' }, end: { type: 'string' }, current: { type: 'boolean' },
              bullets: { type: 'array', items: { type: 'string' } },
            },
            required: ['company', 'title'],
          },
        },
        education: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              school: { type: 'string' }, degree: { type: 'string' }, field: { type: 'string' },
              start: { type: 'string' }, end: { type: 'string' }, grade: { type: 'string' },
            },
            required: ['school', 'degree'],
          },
        },
        links: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, url: { type: 'string' } } } },
      },
    },
  },
  {
    name: 'workspace_status',
    description: 'What is configured: AI provider, profile completeness, enabled platforms, n8n / Notion / Gmail readiness. Use this to tell the candidate exactly what is missing.',
    parameters: { type: 'object', properties: {} },
  },
];

/* -------------------------------- execution -------------------------------- */

export async function executeTool(name: string, args: Record<string, unknown>, request?: Request): Promise<ToolOutcome> {
  const baseUrl = baseUrlFrom(request);
  const settings = getSettings();

  switch (name) {
    case 'search_jobs': {
      const names = arr(args.platforms).map((n) => n.toLowerCase());
      const platformIds = names.length
        ? listPlatforms().filter((p) => names.some((n) => p.name.toLowerCase().includes(n))).map((p) => p.id)
        : undefined;
      const outcome = await searchJobs({
        query: {
          keywords: str(args.keywords) || undefined,
          location: str(args.location) || undefined,
          remoteOnly: typeof args.remoteOnly === 'boolean' ? args.remoteOnly : undefined,
          limit: num(args.limit, settings.searchMaxResults),
          postedWithinDays: args.postedWithinDays ? num(args.postedWithinDays, 30) : undefined,
        },
        platformIds,
      });
      // Score exactly what this pass found, so a fresh search is always ranked.
      const scoring = outcome.touchedIds.length
        ? await scoreJobs({ jobIds: outcome.touchedIds.slice(0, 40), force: true })
        : { scored: 0, usedAi: false, results: [] };
      const ranked = listJobs({ limit: 400 })
        .filter((j) => outcome.touchedIds.includes(j.id))
        .sort((a, b) => (b.matchScore ?? -1) - (a.matchScore ?? -1))
        .slice(0, 25);
      return {
        result: {
          query: outcome.query,
          found: ranked.length,
          scored: scoring.scored,
          scoredWithAi: scoring.usedAi,
          usedDemoData: outcome.usedDemo,
          platforms: outcome.outcomes,
          jobs: ranked.map(compactJob),
        },
        artifacts: [
          { kind: 'platform-outcomes', outcomes: outcome.outcomes },
          { kind: 'jobs', jobs: ranked.slice(0, 12).map(compactJob) },
        ],
      };
    }

    case 'score_jobs': {
      const ids = arr(args.jobIds).map((r) => resolveJob(r)?.id).filter((x): x is string => Boolean(x));
      const res = await scoreJobs({ jobIds: ids.length ? ids : undefined, limit: num(args.limit, 20), force: Boolean(args.rescore) });
      const jobs = res.results.map((r) => compactJob(getJob(r.jobId))).filter(Boolean);
      return {
        result: { scored: res.scored, usedAi: res.usedAi, ranked: jobs },
        artifacts: [{ kind: 'jobs', jobs: jobs.slice(0, 12) }],
      };
    }

    case 'list_jobs': {
      const jobs = listJobs({
        status: str(args.status, 'all'),
        minScore: args.minScore ? num(args.minScore, 0) : undefined,
        q: str(args.query) || undefined,
        limit: num(args.limit, 25),
      });
      return { result: { count: jobs.length, jobs: jobs.map(compactJob) }, artifacts: [{ kind: 'jobs', jobs: jobs.slice(0, 12).map(compactJob) }] };
    }

    case 'get_job': {
      const job = resolveJob(str(args.jobId));
      if (!job) return { result: { error: `No job matching "${str(args.jobId)}"` } };
      const app = getApplicationForJob(job.id);
      return { result: { ...compactJob(job), description: (job.description ?? '').slice(0, 6000), application: app ? { id: app.id, status: app.status } : null } };
    }

    case 'shortlist_jobs': {
      const status = (str(args.status, 'shortlisted') as 'shortlisted' | 'skipped' | 'new');
      const updated: string[] = [];
      for (const ref of arr(args.jobIds)) {
        const job = resolveJob(ref);
        if (job) { updateJob(job.id, { status }); updated.push(job.id); }
      }
      return { result: { updated: updated.length, status, jobIds: updated } };
    }

    case 'prepare_application': {
      const refs = arr(args.jobIds);
      if (!refs.length) return { result: { error: 'jobIds is required' } };
      if (!getProfile()) return { result: { error: 'No candidate profile yet. Ask for their details or send them to Settings → Profile.' } };
      const artifacts: Artifact[] = [];
      const prepared: unknown[] = [];
      const errors: string[] = [];

      for (const ref of refs.slice(0, 10)) {
        const job = resolveJob(ref);
        if (!job) { errors.push(`No job matching "${ref}"`); continue; }
        try {
          const { cv, coverLetter } = await tailorCv({ jobId: job.id, instructions: str(args.instructions) || undefined });
          const answers = await generateAnswers({ jobId: job.id, coverLetter, questions: arr(args.questions) });
          const app = createApplication({ jobId: job.id, profileId: cv.profileId, cvId: cv.id, coverLetter, answers, status: 'draft' });
          updateJob(job.id, { status: 'applying' });
          addEvent(app.id, 'cv', `CV tailored (score ${cv.score ?? '—'})`, cv.review?.verdict ?? null, 'ai');
          prepared.push({
            applicationId: app.id,
            jobId: job.id,
            cvId: cv.id,
            title: job.title,
            company: job.company,
            matchScore: job.matchScore,
            cvScore: cv.score,
            atsScore: cv.review?.atsScore,
            verdict: cv.review?.verdict,
            topIssues: (cv.review?.issues ?? []).slice(0, 3),
            missingKeywords: (cv.review?.keywordCoverage?.missing ?? []).slice(0, 6),
            answerCount: answers.length,
            lowConfidenceAnswers: answers.filter((a) => (a.confidence ?? 1) < 0.6).map((a) => a.question),
          });
          artifacts.push({
            kind: 'cv-review',
            applicationId: app.id,
            jobId: job.id,
            cvId: cv.id,
            jobTitle: job.title,
            company: job.company,
            score: cv.score ?? 0,
            review: cv.review,
            markdown: cv.markdown,
            coverLetter,
          });
        } catch (e) {
          errors.push(`${job.company}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      return {
        result: {
          prepared,
          errors,
          approvalRequired: settings.requireCvApproval,
          nextStep: 'Show the candidate the CV scores and issues, then ask for explicit approval before calling approve_application.',
        },
        artifacts,
      };
    }

    case 'approve_application': {
      const refs = arr(args.applicationIds);
      const links: { applicationId: string; jobTitle: string; company: string; url: string; token: string }[] = [];
      const automation: string[] = [];
      const errors: string[] = [];
      for (const ref of refs) {
        const app = resolveApplication(ref);
        if (!app) { errors.push(`No application matching "${ref}"`); continue; }
        const job = app.job ?? getJob(app.jobId);
        if (!job) { errors.push(`Application ${app.id} has no job`); continue; }
        updateApplication(app.id, { status: 'ready' });
        addEvent(app.id, 'approved', 'Candidate approved the CV', null, 'user');
        const token = app.autofillToken!;
        links.push({ applicationId: app.id, jobTitle: job.title, company: job.company, url: `${baseUrl}/apply/${token}`, token });

        const wantAutomation = args.triggerAutomation !== false;
        if (wantAutomation && settings.n8nEnabled && settings.n8nApplyWebhook) {
          const res = await dispatch('application.apply', {
            applicationId: app.id,
            jobId: job.id,
            applyUrl: job.applyUrl || job.url,
            callbackUrl: `${baseUrl}/api/n8n/callback`,
            payloadUrl: `${baseUrl}/api/autofill/${token}/payload`,
            profile: getProfile(app.profileId ?? undefined)?.data ?? null,
            answers: app.answers,
            coverLetter: app.coverLetter,
            cvMarkdown: app.cv?.markdown ?? '',
          });
          automation.push(`${job.company}: ${res.note}`);
          if (res.sent) {
            updateApplication(app.id, { status: 'prefilled' });
            addEvent(app.id, 'n8n', 'Prefill workflow triggered', res.note, 'n8n');
          }
        }
        if (settings.notionEnabled && settings.notionAutoSync) {
          void syncJobsToNotion({ limit: 20 }).catch(() => {});
        }
      }
      return {
        result: {
          ready: links.length,
          links,
          automation: automation.length ? automation : ['n8n prefill not configured — use the review page + bookmarklet/extension.'],
          errors,
          reminder: 'The candidate reviews the prefilled form and presses Submit themselves.',
        },
        artifacts: [{ kind: 'apply-links', links }],
      };
    }

    case 'mark_applied': {
      const done: unknown[] = [];
      for (const ref of arr(args.applicationIds)) {
        const app = resolveApplication(ref);
        if (!app) continue;
        updateApplication(app.id, { status: 'applied', appliedAt: new Date().toISOString(), submittedVia: str(args.submittedVia, 'manual') });
        updateJob(app.jobId, { status: 'applied' });
        addEvent(app.id, 'submitted', 'Application submitted', `via ${str(args.submittedVia, 'manual')}`, 'user');
        done.push({ applicationId: app.id, company: app.job?.company, title: app.job?.title });
      }
      if (settings.notionEnabled && settings.notionAutoSync) void syncJobsToNotion({ limit: 20 }).catch(() => {});
      return { result: { marked: done.length, applications: done }, artifacts: [{ kind: 'stats', stats: buildStats() }] };
    }

    case 'update_status': {
      const app = resolveApplication(str(args.applicationId));
      if (!app) return { result: { error: `No application matching "${str(args.applicationId)}"` } };
      const status = str(args.status) as ApplicationStatus;
      if (!(status in STATUS_META)) return { result: { error: `Unknown status "${status}"` } };
      updateApplication(app.id, { status, notes: str(args.note) || app.notes });
      if (status === 'applied' && !app.appliedAt) updateApplication(app.id, { appliedAt: new Date().toISOString() });
      if (status === 'rejected') updateJob(app.jobId, { status: 'closed' });
      addEvent(app.id, 'status', `Stage → ${STATUS_META[status].label}`, str(args.note) || null, 'user');
      return { result: { applicationId: app.id, status, label: STATUS_META[status].label }, artifacts: [{ kind: 'stats', stats: buildStats() }] };
    }

    case 'pipeline_summary': {
      const stats = buildStats();
      const apps = listApplications({ limit: 50 }).map((a) => ({
        id: a.id, company: a.job?.company, title: a.job?.title, status: a.status,
        appliedAt: a.appliedAt, updatedAt: a.updatedAt, matchScore: a.job?.matchScore,
      }));
      return { result: { stats, recentApplications: apps }, artifacts: [{ kind: 'stats', stats }] };
    }

    case 'check_inbox': {
      const status = gmailStatus();
      if (!status.enabled || !status.connected) {
        return {
          result: {
            error: 'Gmail is not connected.',
            howTo: 'Settings → Gmail: either paste an OAuth client ID/secret and click Connect, or switch to IMAP and use a Google app password.',
            configured: status,
          },
        };
      }
      const res = await syncGmail({ days: args.days ? num(args.days, 14) : undefined, max: args.max ? num(args.max, 60) : undefined });
      const relevant = res.messages.filter((m) => m.classification && m.classification !== 'unrelated');
      const summary = res.notes.join(' ');
      const enriched = relevant.slice(0, 20).map((m) => {
        const app = m.applicationId ? getApplication(m.applicationId) : undefined;
        return {
          subject: m.subject,
          from: m.fromAddr,
          receivedAt: m.receivedAt,
          classification: m.classification,
          label: m.classification ? labelFor(m.classification) : '',
          confidence: m.confidence,
          company: app?.job?.company ?? null,
          role: app?.job?.title ?? null,
          applicationStatus: app?.status ?? null,
        };
      });
      const automation = await dispatch('gmail.sync', { days: num(args.days, settings.gmailLookbackDays), callbackUrl: `${baseUrl}/api/n8n/callback` });
      return {
        result: { fetched: res.fetched, relevant: res.relevant, statusesUpdated: res.updated, summary, emails: enriched, n8n: automation.note },
        artifacts: [{ kind: 'inbox', messages: enriched, summary }, { kind: 'stats', stats: buildStats() }],
      };
    }

    case 'read_tracked_mail': {
      const mails = listMail({ limit: num(args.limit, 20), relevantOnly: true });
      const enriched = mails.map((m) => {
        const app = m.applicationId ? getApplication(m.applicationId) : undefined;
        return { subject: m.subject, from: m.fromAddr, receivedAt: m.receivedAt, classification: m.classification, company: app?.job?.company ?? null, applicationStatus: app?.status ?? null };
      });
      return { result: { count: enriched.length, emails: enriched }, artifacts: [{ kind: 'inbox', messages: enriched, summary: `${enriched.length} tracked job emails.` }] };
    }

    case 'sync_notion': {
      const direction = str(args.direction, 'push');
      const out: Record<string, unknown> = {};
      if (direction === 'push' || direction === 'both') out.push = await syncJobsToNotion({ limit: num(args.limit, 100) });
      if (direction === 'pull' || direction === 'both') out.pull = await pullStatusesFromNotion();
      const automation = await dispatch('notion.sync', { direction, callbackUrl: `${baseUrl}/api/n8n/callback` });
      out.n8n = automation.note;
      out.configured = notionStatus();
      return { result: out };
    }

    case 'improve_cv': {
      try {
        const cv = await improveCv(str(args.cvId), str(args.instructions));
        const app = listApplications({ limit: 300 }).find((a) => a.cvId === cv.id);
        if (app) {
          addEvent(app.id, 'cv', `CV revised (score ${cv.score ?? '—'})`, str(args.instructions), 'ai');
          return {
            result: { cvId: cv.id, score: cv.score, review: cv.review },
            artifacts: app.job ? [{
              kind: 'cv-review', applicationId: app.id, jobId: app.jobId, cvId: cv.id,
              jobTitle: app.job.title, company: app.job.company, score: cv.score ?? 0,
              review: cv.review, markdown: cv.markdown, coverLetter: app.coverLetter ?? '',
            }] : [],
          };
        }
        return { result: { cvId: cv.id, score: cv.score, review: cv.review } };
      } catch (e) {
        return { result: { error: e instanceof Error ? e.message : String(e) } };
      }
    }

    case 'update_profile': {
      const patch: Record<string, unknown> = {};
      const allowed = [
        'fullName', 'headline', 'email', 'phone', 'city', 'country', 'summary', 'yearsExperience',
        'skills', 'targetRoles', 'preferredLocations', 'remotePreference', 'salaryExpectation', 'salaryCurrency',
        'noticePeriod', 'workAuthorization', 'requiresSponsorship', 'willingToRelocate', 'experience', 'education', 'links',
      ];
      for (const key of allowed) if (args[key] !== undefined) patch[key] = args[key];
      if (!Object.keys(patch).length) return { result: { error: 'No profile fields supplied' } };
      const existing = getProfile();
      const saved = saveProfile({
        id: existing?.id,
        label: str(patch.fullName) || existing?.label || 'My profile',
        data: patch,
        isActive: true,
      });
      patchSettings({ activeProfileId: saved.id, onboarded: true });
      const d = saved.data;
      const missing = [
        !d.fullName && 'full name', !d.email && 'email', !d.phone && 'phone',
        !(d.skills ?? []).length && 'skills', !(d.experience ?? []).length && 'work experience',
        !(d.targetRoles ?? []).length && 'target roles',
      ].filter(Boolean);
      return { result: { profileId: saved.id, savedFields: Object.keys(patch), stillMissing: missing } };
    }

    case 'workspace_status': {
      const profile = getProfile();
      const d = profile?.data;
      const completeness = (() => {
        if (!d) return 0;
        const checks = [d.fullName, d.email, d.phone, d.headline, d.summary, (d.skills ?? []).length, (d.experience ?? []).length, (d.education ?? []).length, (d.targetRoles ?? []).length, d.city];
        return Math.round((checks.filter(Boolean).length / checks.length) * 100);
      })();
      return {
        result: {
          ai: {
            configured: hasProvider(),
            providers: listProviders().map((p) => ({ label: p.label, kind: p.kind, model: p.model, enabled: p.enabled, isDefault: p.isDefault, hasKey: p.apiKeySet, lastTestOk: p.lastTestOk })),
          },
          profile: { exists: Boolean(profile), label: profile?.label ?? null, completeness },
          platforms: listPlatforms().map((p) => ({ name: p.name, adapter: p.adapter, enabled: p.enabled, lastCount: p.lastCount, lastError: p.lastError })),
          n8n: n8nStatus(),
          notion: notionStatus(),
          gmail: gmailStatus(),
          demoMode: settings.demoMode,
          recentRuns: recentRuns(5),
          counts: { jobs: listJobs({ limit: 1000 }).length, applications: listApplications({ limit: 1000 }).length, cvs: listCvs(1000).length },
        },
      };
    }

    default:
      return { result: { error: `Unknown tool "${name}"` } };
  }
}

export const TOOL_LABELS: Record<string, string> = {
  search_jobs: 'Searching job platforms',
  score_jobs: 'Scoring matches against your profile',
  list_jobs: 'Reading your job list',
  get_job: 'Opening the job details',
  shortlist_jobs: 'Updating your shortlist',
  prepare_application: 'Tailoring your CV and answers',
  approve_application: 'Generating prefilled application links',
  mark_applied: 'Recording your submissions',
  update_status: 'Updating the pipeline',
  pipeline_summary: 'Crunching your numbers',
  check_inbox: 'Checking Gmail for employer replies',
  read_tracked_mail: 'Reading tracked emails',
  sync_notion: 'Syncing with Notion',
  improve_cv: 'Revising your CV',
  update_profile: 'Saving your details',
  workspace_status: 'Checking your setup',
};
