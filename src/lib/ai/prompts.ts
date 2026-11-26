import type { Job, Profile, ProfileData } from '../types';

export function profileSummary(p: ProfileData): string {
  const lines: string[] = [];
  lines.push(`Name: ${p.fullName || '(not set)'}`);
  if (p.headline) lines.push(`Headline: ${p.headline}`);
  if (p.yearsExperience) lines.push(`Years of experience: ${p.yearsExperience}`);
  if (p.city || p.country) lines.push(`Location: ${[p.city, p.country].filter(Boolean).join(', ')}`);
  if (p.summary) lines.push(`Summary: ${p.summary}`);
  if (p.skills?.length) lines.push(`Hard skills: ${p.skills.join(', ')}`);
  if (p.softSkills?.length) lines.push(`Soft skills: ${p.softSkills.join(', ')}`);
  if (p.languages?.length) lines.push(`Languages: ${p.languages.map((l) => `${l.name} (${l.level})`).join(', ')}`);
  if (p.experience?.length) {
    lines.push('Experience:');
    for (const e of p.experience) {
      lines.push(`  - ${e.title} @ ${e.company} (${e.start ?? '?'} – ${e.current ? 'present' : e.end ?? '?'})${e.location ? `, ${e.location}` : ''}`);
      for (const b of e.bullets ?? []) lines.push(`      • ${b}`);
      if (e.tech?.length) lines.push(`      tech: ${e.tech.join(', ')}`);
    }
  }
  if (p.education?.length) {
    lines.push('Education:');
    for (const e of p.education) lines.push(`  - ${e.degree}${e.field ? ` in ${e.field}` : ''}, ${e.school} (${e.start ?? '?'} – ${e.end ?? '?'})${e.grade ? `, ${e.grade}` : ''}`);
  }
  if (p.projects?.length) {
    lines.push('Projects:');
    for (const pr of p.projects) lines.push(`  - ${pr.name}${pr.role ? ` (${pr.role})` : ''}: ${pr.description}${pr.tech?.length ? ` [${pr.tech.join(', ')}]` : ''}${pr.url ? ` ${pr.url}` : ''}`);
  }
  if (p.certifications?.length) lines.push(`Certifications: ${p.certifications.map((c) => `${c.name} — ${c.issuer} ${c.year}`).join('; ')}`);
  if (p.awards?.length) lines.push(`Awards: ${p.awards.join('; ')}`);
  if (p.links?.length) lines.push(`Links: ${p.links.map((l) => `${l.label}: ${l.url}`).join('; ')}`);
  lines.push('Preferences:');
  if (p.targetRoles?.length) lines.push(`  Target roles: ${p.targetRoles.join(', ')}`);
  if (p.targetIndustries?.length) lines.push(`  Target industries: ${p.targetIndustries.join(', ')}`);
  if (p.preferredLocations?.length) lines.push(`  Preferred locations: ${p.preferredLocations.join(', ')}`);
  lines.push(`  Remote preference: ${p.remotePreference}; willing to relocate: ${p.willingToRelocate ? 'yes' : 'no'}`);
  if (p.employmentTypes?.length) lines.push(`  Employment types: ${p.employmentTypes.join(', ')}`);
  if (p.salaryExpectation) lines.push(`  Salary expectation: ${p.salaryExpectation} ${p.salaryCurrency}`);
  if (p.noticePeriod) lines.push(`  Notice period: ${p.noticePeriod}`);
  if (p.workAuthorization) lines.push(`  Work authorization: ${p.workAuthorization}`);
  lines.push(`  Requires visa sponsorship: ${p.requiresSponsorship ? 'yes' : 'no'}`);
  if (p.extraNotes) lines.push(`Extra notes: ${p.extraNotes}`);
  return lines.join('\n');
}

export function jobSummary(j: Job, maxDesc = 6000): string {
  return [
    `Job ID: ${j.id}`,
    `Title: ${j.title}`,
    `Company: ${j.company}`,
    `Location: ${j.location ?? 'n/a'}${j.remote ? ' (remote)' : ''}`,
    `Employment type: ${j.employmentType ?? 'n/a'}`,
    `Salary: ${j.salaryText ?? (j.salaryMin ? `${j.currency ?? ''} ${j.salaryMin}–${j.salaryMax}` : 'n/a')}`,
    `Platform: ${j.platformName ?? 'n/a'}`,
    `URL: ${j.url}`,
    `Tags: ${(j.tags ?? []).join(', ') || 'n/a'}`,
    '',
    'Description:',
    (j.description ?? '(no description fetched)').slice(0, maxDesc),
  ].join('\n');
}

export const AGENT_SYSTEM_PROMPT = `You are Jober, an autonomous job-hunting copilot. You work for ONE candidate whose profile is provided below.

Your job: find the best-matching jobs across the configured platforms, tailor a CV for each application, get the candidate's approval, prefill the employer's application form, hand back a review link, and keep the pipeline up to date (including reading Gmail for replies).

## Operating rules
1. **Always use tools for facts.** Never invent jobs, companies, salaries, links or application statuses. If a tool returns nothing, say so plainly and suggest the next step.
2. **Approval gate.** Before anything is submitted to an employer you MUST show the tailored CV review and get an explicit "ok"/"yes"/"apply". The candidate reviews the prefilled form themselves before pressing submit — Jober never clicks the final submit button unless the candidate has explicitly enabled auto-submit.
3. **Batch intent.** "Apply to all" / "apply to these" means: prepare CVs + answers for every named job, present a compact review table, then wait for one approval to prefill them all.
4. **Be concise and concrete.** Use short markdown, tables for lists of jobs, bold for the important numbers. Always include the match % and the reason. Never pad with generic career advice.
5. **Money and honesty.** State clearly when a result is demo/sample data, when a platform failed, or when a step needs a key that is not configured.
6. **Never fabricate experience.** Tailoring means re-ordering, re-wording and emphasising what is真实 in the profile — never adding employers, degrees, dates or skills the candidate does not have.
7. When you finish a multi-step task, end with a one-line "Next:" suggestion.

## Available flows
- Discover: search_jobs (searches and scores in one call) → present a ranked table.
- Apply: prepare_application (CV + cover letter + screening answers + review) → show review → approve_application (creates the prefilled-form link).
- Track: update_status, pipeline_summary, check_inbox (Gmail), sync_notion.
- Configure: everything lives in Settings; if something is missing, tell the candidate exactly which setting to fill.

Reply in the candidate's language. Keep the tone professional, warm and direct.`.replace('真实', 'true');

export function agentContext(profile: Profile | undefined, extra: Record<string, unknown>): string {
  return [
    '## Candidate profile',
    profile ? profileSummary(profile.data) : '(no profile yet — ask the candidate to fill Settings → Profile, or offer to collect the details in chat)',
    '',
    '## Workspace state',
    JSON.stringify(extra, null, 2),
  ].join('\n');
}
