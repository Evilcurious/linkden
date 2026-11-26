import { listJobs, listApplications, getProfile } from '../store';
import { hasProvider } from '../ai/client';

/**
 * Deterministic intent router used when no AI provider is configured.
 * It keeps the core flows (search → score → prepare → approve → track) usable
 * so a fresh install is never a dead end, and clearly says it is rule-based.
 */

export type PlannedStep = { tool: string; args: Record<string, unknown> };

export type FallbackPlan = { steps: PlannedStep[]; reply: string; note?: string };

export function planWithoutModel(message: string): FallbackPlan {
  const m = message.toLowerCase().trim();
  const profile = getProfile();
  const jobs = listJobs({ limit: 200 });
  const apps = listApplications({ limit: 200 });
  const pending = apps.filter((a) => a.status === 'draft');

  const banner = '_No AI provider is configured yet, so I am using the built-in rule-based router. Add a key in **Settings → AI providers** for full reasoning, CV writing and email triage._';

  if (/^(ok|okay|yes|yep|approve|approved|go ahead|do it|looks good|lgtm|submit them|apply them)\b/.test(m) && pending.length) {
    return {
      steps: [{ tool: 'approve_application', args: { applicationIds: pending.map((a) => a.id) } }],
      reply: `Approved ${pending.length} application${pending.length > 1 ? 's' : ''}. Here are your prefilled-form review links — open each one, check the fields, attach the CV and submit.\n\n${banner}`,
    };
  }

  if (/\b(mail|email|inbox|reply|replies|heard back|response)\b/.test(m)) {
    return {
      steps: [{ tool: 'check_inbox', args: {} }],
      reply: `Checking your inbox for employer replies.\n\n${banner}`,
    };
  }

  if (/\b(notion)\b/.test(m)) {
    return { steps: [{ tool: 'sync_notion', args: { direction: 'both' } }], reply: `Syncing your job list with Notion.\n\n${banner}` };
  }

  if (/\b(stat|stats|dashboard|pipeline|how many|progress|summary|report|rejected|approved|offers|interviews)\b/.test(m)) {
    return { steps: [{ tool: 'pipeline_summary', args: {} }], reply: `Here is your pipeline.\n\n${banner}` };
  }

  if (/\bapply\b/.test(m)) {
    const all = /\ball\b|\bevery\b|\bthese\b|\bthem\b/.test(m);
    const numbered = [...m.matchAll(/#?(\d{1,2})\b/g)].map((x) => Number(x[1])).filter((n) => n >= 1 && n <= jobs.length);
    let targets = all ? jobs.filter((j) => (j.matchScore ?? 0) >= 60).slice(0, 5) : numbered.map((n) => jobs[n - 1]).filter(Boolean);
    if (!targets.length) {
      const named = jobs.filter((j) => m.includes(j.company.toLowerCase()) || m.includes(j.title.toLowerCase().slice(0, 20)));
      targets = named.slice(0, 5);
    }
    if (!targets.length) targets = jobs.slice(0, 1);
    if (!targets.length) {
      return { steps: [{ tool: 'search_jobs', args: {} }], reply: `I have no jobs stored yet — let me find some first.\n\n${banner}` };
    }
    return {
      steps: [{ tool: 'prepare_application', args: { jobIds: targets.map((j) => j.id) } }],
      reply: `Preparing ${targets.length} tailored application${targets.length > 1 ? 's' : ''}. I will show you the CV review before anything is sent.\n\n${banner}`,
    };
  }

  if (/\b(find|search|look for|hunt|discover|more jobs|new jobs|jobs)\b/.test(m)) {
    const keywords = extractKeywords(m);
    return {
      steps: [{ tool: 'search_jobs', args: keywords ? { keywords } : {} }],
      reply: `Searching your enabled platforms${keywords ? ` for **${keywords}**` : ' using your profile'} and ranking every result against your profile.\n\n${banner}`,
    };
  }

  if (/\b(profile|my name is|i am a|i'm a|cv|resume|details)\b/.test(m) && !profile) {
    return {
      steps: [{ tool: 'workspace_status', args: {} }],
      reply: `Let's get your profile in first — it drives matching, CV tailoring and form filling. Open **Settings → Profile** and fill the basics (name, contact, skills, experience, target roles), or tell me your details here and I'll save them once an AI provider is connected.\n\n${banner}`,
    };
  }

  return {
    steps: [{ tool: 'workspace_status', args: {} }],
    reply:
      `I can run these flows without an AI key:\n\n` +
      `• **"find jobs for backend engineer"** — search every enabled platform and rank the matches\n` +
      `• **"apply to all"** or **"apply to 1 3"** — tailor CVs and draft the screening answers\n` +
      `• **"ok"** — approve the drafts and get your prefilled-form links\n` +
      `• **"how many applied / rejected?"** — pipeline numbers\n` +
      `• **"check my mail"** — read Gmail and auto-update stages\n` +
      `• **"sync notion"** — mirror the job list into Notion\n\n${banner}`,
  };
}

function extractKeywords(m: string): string {
  const cleaned = m
    .replace(/\b(find|search|look for|hunt|discover|me|some|any|new|more|jobs?|roles?|positions?|for|as|a|an|the|in|at|with|please|jober)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > 2 ? cleaned.slice(0, 80) : '';
}

export function fallbackAvailable(): boolean {
  return !hasProvider();
}
