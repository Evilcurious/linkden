import { completeJson, hasProvider } from './client';
import { jobSummary, profileSummary } from './prompts';
import { getProfile, listJobs, updateJob } from '../store';
import type { Job, Profile } from '../types';

export type MatchResult = {
  jobId: string;
  score: number;
  reasons: string[];
  gaps: string[];
  verdict: 'strong' | 'good' | 'stretch' | 'weak';
};

const STOP = new Set([
  'the', 'and', 'for', 'with', 'you', 'our', 'are', 'will', 'have', 'has', 'this', 'that', 'from', 'your', 'was',
  'job', 'role', 'work', 'team', 'years', 'experience', 'looking', 'required', 'skills', 'ability', 'strong',
  'senior', 'junior', 'engineer', 'developer', 'remote', 'full', 'time', 'apply', 'about', 'what', 'who',
]);

function tokens(text: string): string[] {
  return (text.toLowerCase().match(/[a-z][a-z+#.]{2,}/g) ?? []).filter((t) => !STOP.has(t));
}

/** Deterministic fallback so matching still works with no AI provider configured. */
export function heuristicMatch(job: Job, profile: Profile | undefined): MatchResult {
  const d = profile?.data;
  if (!d) {
    return { jobId: job.id, score: 50, reasons: ['No profile yet — add your details in Settings for real scoring.'], gaps: ['Profile incomplete'], verdict: 'good' };
  }
  const jobText = `${job.title} ${(job.tags ?? []).join(' ')} ${job.description ?? ''}`.toLowerCase();
  const titleText = `${job.title} ${(job.tags ?? []).join(' ')}`.toLowerCase();
  const reasons: string[] = [];
  const gaps: string[] = [];
  let score = 30;

  const skills = (d.skills ?? []).map((s) => s.toLowerCase()).filter(Boolean);
  const hits = skills.filter((s) => jobText.includes(s));
  const titleHits = skills.filter((s) => titleText.includes(s));
  if (skills.length) {
    const coverage = hits.length / skills.length;
    score += Math.round(Math.min(30, coverage * 45));
    if (hits.length) reasons.push(`${hits.length}/${skills.length} of your skills appear in the posting (${hits.slice(0, 5).join(', ')})`);
    const missing = skills.filter((s) => !jobText.includes(s)).slice(0, 4);
    if (missing.length) gaps.push(`Not mentioned: ${missing.join(', ')}`);
  }
  if (titleHits.length) score += 8;

  const roles = (d.targetRoles ?? []).map((r) => r.toLowerCase());
  const roleHit = roles.find((r) => {
    const words = tokens(r);
    return words.length > 0 && words.every((w) => titleText.includes(w));
  });
  if (roleHit) {
    score += 18;
    reasons.push(`Title matches your target role "${roleHit}"`);
  } else {
    const partial = roles.find((r) => tokens(r).some((w) => titleText.includes(w)));
    if (partial) {
      score += 8;
      reasons.push(`Title is adjacent to your target role "${partial}"`);
    } else if (roles.length) {
      gaps.push(`Title is outside your stated target roles (${roles.slice(0, 2).join(', ')})`);
    }
  }

  const jobTokens = new Set(tokens(jobText));
  const profileTokens = new Set(tokens(profileSummary(d)));
  const overlap = [...jobTokens].filter((t) => profileTokens.has(t));
  score += Math.min(12, Math.round((overlap.length / Math.max(20, jobTokens.size)) * 40));

  if (d.remotePreference === 'remote') {
    if (job.remote) { score += 8; reasons.push('Fully remote, as you prefer'); }
    else { score -= 10; gaps.push('Not a remote role'); }
  }
  const prefs = (d.preferredLocations ?? []).map((l) => l.toLowerCase());
  const loc = (job.location ?? '').toLowerCase();
  if (prefs.length && loc) {
    if (prefs.some((l) => loc.includes(l) || l.includes(loc))) { score += 6; reasons.push(`Location fits (${job.location})`); }
    else if (!job.remote && !d.willingToRelocate) { score -= 6; gaps.push(`Location ${job.location} is outside your preferred areas`); }
  }

  const seniority = /senior|staff|principal|lead|head of|director/i.test(job.title) ? 'senior' : /junior|intern|graduate|entry/i.test(job.title) ? 'junior' : 'mid';
  const yrs = Number(d.yearsExperience ?? 0);
  if (seniority === 'senior' && yrs >= 5) { score += 6; reasons.push(`Seniority fits your ${yrs} years`); }
  else if (seniority === 'senior' && yrs < 3) { score -= 12; gaps.push(`Senior role vs your ${yrs} years — a stretch`); }
  else if (seniority === 'junior' && yrs > 5) { score -= 8; gaps.push('Junior role may under-use your experience'); }
  else if (seniority === 'mid' && yrs >= 2) { score += 4; }

  if (d.employmentTypes?.length && job.employmentType) {
    const wanted = d.employmentTypes.some((t) => job.employmentType!.toLowerCase().includes(t.toLowerCase()));
    if (wanted) score += 4;
    else gaps.push(`Contract type "${job.employmentType}" is not in your preferences`);
  }
  if (d.requiresSponsorship && !/visa|sponsor|relocat/i.test(jobText)) {
    gaps.push('Sponsorship not mentioned — confirm before applying');
  }

  score = Math.max(5, Math.min(98, score));
  const verdict = score >= 85 ? 'strong' : score >= 70 ? 'good' : score >= 55 ? 'stretch' : 'weak';
  if (!reasons.length) reasons.push('Limited overlap with your profile — review manually.');
  return { jobId: job.id, score, reasons: reasons.slice(0, 5), gaps: gaps.slice(0, 4), verdict };
}

export async function scoreJobs(opts: { jobIds?: string[]; limit?: number; profileId?: string; force?: boolean } = {}): Promise<{ scored: number; results: MatchResult[]; usedAi: boolean }> {
  const profile = getProfile(opts.profileId);
  let jobs = opts.jobIds?.length
    ? listJobs({ limit: 500 }).filter((j) => opts.jobIds!.includes(j.id))
    : listJobs({ limit: opts.limit ?? 30 });
  if (!opts.force) jobs = jobs.filter((j) => j.matchScore === null || opts.jobIds?.length);
  if (!jobs.length) return { scored: 0, results: [], usedAi: false };

  if (!hasProvider() || !profile) {
    const results = jobs.map((j) => heuristicMatch(j, profile));
    for (const r of results) updateJob(r.jobId, { matchScore: r.score, matchReasons: r.reasons, matchGaps: r.gaps });
    return { scored: results.length, results, usedAi: false };
  }

  const results: MatchResult[] = [];
  const CHUNK = 5;
  for (let i = 0; i < jobs.length; i += CHUNK) {
    const chunk = jobs.slice(i, i + CHUNK);
    try {
      const out = await completeJson<{ results: (MatchResult & { id?: string })[] }>({
        messages: [
          {
            role: 'system',
            content:
              'You are a precise technical recruiter. Score how well each job fits the candidate, 0-100. ' +
              'Weigh: required skills coverage, seniority vs years of experience, role/title alignment with target roles, location & remote fit, work authorisation, and salary realism. ' +
              'Penalise hard blockers (missing must-have skill, wrong country without relocation, seniority mismatch). ' +
              'Give 2-4 concrete reasons quoting evidence from the posting, and 1-3 honest gaps. ' +
              'Return ONLY JSON: {"results":[{"jobId":"<the Job ID given>","score":0-100,"reasons":[],"gaps":[],"verdict":"strong|good|stretch|weak"}]}',
          },
          {
            role: 'user',
            content: `CANDIDATE:\n${profileSummary(profile.data)}\n\nJOBS:\n${chunk.map((j) => jobSummary(j, 3500)).join('\n\n---\n\n')}`,
          },
        ],
        temperature: 0.1,
        maxTokens: 3000,
      });
      for (const r of out.results ?? []) {
        const jobId = r.jobId || r.id;
        const job = chunk.find((j) => j.id === jobId) ?? chunk[(out.results ?? []).indexOf(r)];
        if (!job) continue;
        const clean: MatchResult = {
          jobId: job.id,
          score: Math.max(0, Math.min(100, Math.round(Number(r.score) || 0))),
          reasons: (r.reasons ?? []).slice(0, 5).map(String),
          gaps: (r.gaps ?? []).slice(0, 4).map(String),
          verdict: (['strong', 'good', 'stretch', 'weak'].includes(r.verdict) ? r.verdict : 'good') as MatchResult['verdict'],
        };
        results.push(clean);
        updateJob(job.id, { matchScore: clean.score, matchReasons: clean.reasons, matchGaps: clean.gaps });
      }
      // Anything the model skipped gets the deterministic score.
      for (const j of chunk) {
        if (!results.some((r) => r.jobId === j.id)) {
          const h = heuristicMatch(j, profile);
          results.push(h);
          updateJob(j.id, { matchScore: h.score, matchReasons: h.reasons, matchGaps: h.gaps });
        }
      }
    } catch {
      for (const j of chunk) {
        const h = heuristicMatch(j, profile);
        results.push(h);
        updateJob(j.id, { matchScore: h.score, matchReasons: h.reasons, matchGaps: h.gaps });
      }
    }
  }
  results.sort((a, b) => b.score - a.score);
  return { scored: results.length, results, usedAi: true };
}
