'use client';

import React from 'react';
import Link from 'next/link';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Briefcase, MapPin, Banknote, ExternalLink, Check, AlertTriangle, ChevronDown,
  FileText, Send, Mail, TrendingUp, XCircle, Trophy, Clock, Wand2,
} from 'lucide-react';
import { Badge, Button, CopyButton, Meter, ScoreRing, timeAgo, Callout } from '../ui';
import type { Artifact, CvReviewData, JobCardData, MailCardData } from './types';
import { STATUS_META, type ApplicationStatus } from '@/lib/types';

/* --------------------------------- job cards -------------------------------- */

export function JobCards({ jobs, onApply, compact }: { jobs: JobCardData[]; onApply?: (job: JobCardData) => void; compact?: boolean }) {
  if (!jobs?.length) return null;
  return (
    <div className="my-3 space-y-2">
      {jobs.map((job) => (
        <div key={job.id} className="group rounded-2xl border border-ink-200/80 bg-white p-3.5 transition hover:border-gold-300 hover:shadow-card">
          <div className="flex items-start gap-3">
            <ScoreRing value={job.matchScore} size={compact ? 38 : 44} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[14.5px] font-semibold leading-snug text-ink-900">{job.title}</p>
                  <p className="mt-0.5 text-[12.5px] text-ink-500">
                    <span className="font-medium text-ink-700">{job.company}</span>
                    {job.platform && <span className="text-ink-400"> · {job.platform}</span>}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {job.demo && <Badge tone="amber">sample</Badge>}
                  {job.status !== 'new' && <Badge tone={job.status === 'applied' ? 'blue' : job.status === 'shortlisted' ? 'gold' : 'ink'}>{job.status}</Badge>}
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[12px] text-ink-500">
                {job.location && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3 text-ink-400" />{job.location}</span>}
                {job.remote && <span className="inline-flex items-center gap-1 text-gold-700"><Check className="h-3 w-3" />Remote</span>}
                {job.salary && <span className="inline-flex items-center gap-1"><Banknote className="h-3 w-3 text-ink-400" />{job.salary}</span>}
                {job.postedAt && <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3 text-ink-400" />{timeAgo(job.postedAt)}</span>}
              </div>
              {!compact && job.reasons?.length > 0 && (
                <ul className="mt-2 space-y-0.5">
                  {job.reasons.slice(0, 2).map((r, i) => (
                    <li key={i} className="flex gap-1.5 text-[12px] leading-snug text-ink-600">
                      <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" />{r}
                    </li>
                  ))}
                  {job.gaps?.slice(0, 1).map((g, i) => (
                    <li key={`g${i}`} className="flex gap-1.5 text-[12px] leading-snug text-amber-700">
                      <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />{g}
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                {onApply && (
                  <Button size="sm" variant="gold" icon={<Wand2 className="h-3.5 w-3.5" />} onClick={() => onApply(job)}>
                    Tailor &amp; apply
                  </Button>
                )}
                <a href={job.url} target="_blank" rel="noreferrer" className="btn-quiet px-2.5 py-1.5 text-[12.5px] rounded-lg gap-1.5">
                  <ExternalLink className="h-3.5 w-3.5" />Posting
                </a>
                <Link href={`/jobs?focus=${job.id}`} className="btn-ghost px-2.5 py-1.5 text-[12.5px] rounded-lg">Details</Link>
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/* -------------------------------- CV review --------------------------------- */

export function CvReviewCard({ data, onApprove, onImprove, busy }: { data: CvReviewData; onApprove?: () => void; onImprove?: (instructions: string) => void; busy?: boolean }) {
  const [tab, setTab] = React.useState<'review' | 'cv' | 'letter'>('review');
  const [feedback, setFeedback] = React.useState('');
  const review = data.review;
  const sevTone = { high: 'red', medium: 'amber', low: 'ink' } as const;

  return (
    <div className="my-3 overflow-hidden rounded-2xl border border-gold-200 bg-white shadow-card">
      <div className="flex flex-wrap items-center gap-3 border-b border-gold-200/70 bg-gold-soft px-4 py-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gold-sheen text-white"><FileText className="h-4 w-4" /></div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold text-ink-900">CV review · {data.jobTitle}</p>
          <p className="truncate text-[12px] text-ink-500">{data.company}</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <p className="text-[10.5px] uppercase tracking-wider text-ink-400">CV score</p>
            <p className="text-[18px] font-bold leading-none text-gold-700">{data.score}<span className="text-[12px] font-medium text-ink-400">/100</span></p>
          </div>
          {review && (
            <div className="text-right">
              <p className="text-[10.5px] uppercase tracking-wider text-ink-400">ATS</p>
              <p className="text-[18px] font-bold leading-none text-ink-700">{review.atsScore}<span className="text-[12px] font-medium text-ink-400">/100</span></p>
            </div>
          )}
        </div>
      </div>

      <div className="flex gap-1 border-b border-ink-200/70 px-3 pt-2">
        {(['review', 'cv', 'letter'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded-t-lg px-3 py-1.5 text-[12.5px] font-medium transition ${tab === t ? 'border-b-2 border-gold-500 text-gold-800' : 'text-ink-500 hover:text-ink-800'}`}
          >
            {t === 'review' ? 'Review' : t === 'cv' ? 'Tailored CV' : 'Cover letter'}
          </button>
        ))}
      </div>

      <div className="max-h-[420px] overflow-y-auto px-4 py-3">
        {tab === 'review' && review && (
          <div className="space-y-3">
            <p className="text-[13.5px] font-medium text-ink-800">{review.verdict}</p>
            <div>
              <div className="mb-1 flex justify-between text-[11.5px] text-ink-500"><span>Keyword coverage</span><span>{review.keywordCoverage.matched.length}/{review.keywordCoverage.matched.length + review.keywordCoverage.missing.length}</span></div>
              <Meter value={(review.keywordCoverage.matched.length / Math.max(1, review.keywordCoverage.matched.length + review.keywordCoverage.missing.length)) * 100} />
            </div>
            {review.strengths.length > 0 && (
              <div>
                <p className="section-title mb-1.5">Strengths</p>
                <ul className="space-y-1">
                  {review.strengths.map((s, i) => (
                    <li key={i} className="flex gap-2 text-[12.5px] leading-snug text-ink-700"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />{s}</li>
                  ))}
                </ul>
              </div>
            )}
            {review.issues.length > 0 && (
              <div>
                <p className="section-title mb-1.5">Fix before submitting</p>
                <div className="space-y-1.5">
                  {review.issues.map((issue, i) => (
                    <div key={i} className="rounded-xl border border-ink-200/70 bg-ink-50/50 px-3 py-2">
                      <div className="flex items-start gap-2">
                        <Badge tone={sevTone[issue.severity]}>{issue.severity}</Badge>
                        <p className="min-w-0 flex-1 text-[12.5px] font-medium leading-snug text-ink-800">{issue.issue}</p>
                      </div>
                      <p className="mt-1 pl-1 text-[12px] leading-snug text-ink-500">→ {issue.fix}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {review.keywordCoverage.missing.length > 0 && (
              <div>
                <p className="section-title mb-1.5">Missing keywords</p>
                <div className="flex flex-wrap gap-1">
                  {review.keywordCoverage.missing.map((k) => <Badge key={k} tone="amber">{k}</Badge>)}
                </div>
              </div>
            )}
          </div>
        )}
        {tab === 'review' && !review && <p className="text-[13px] text-ink-500">No review available.</p>}
        {tab === 'cv' && (
          <div>
            <div className="mb-2 flex gap-1.5">
              <CopyButton text={data.markdown} label="Copy markdown" />
              <a href={`/api/cv/${data.cvId}/download`} target="_blank" rel="noreferrer" className="btn-quiet px-2.5 py-1.5 text-[12.5px] rounded-lg">Open printable / PDF</a>
              <a href={`/api/cv/${data.cvId}/download?format=md`} className="btn-quiet px-2.5 py-1.5 text-[12.5px] rounded-lg">.md</a>
            </div>
            <div className="md rounded-xl border border-ink-200/70 bg-white px-4 py-3"><ReactMarkdown remarkPlugins={[remarkGfm]}>{data.markdown}</ReactMarkdown></div>
          </div>
        )}
        {tab === 'letter' && (
          <div>
            <div className="mb-2"><CopyButton text={data.coverLetter} label="Copy cover letter" /></div>
            <div className="whitespace-pre-wrap rounded-xl border border-ink-200/70 bg-white px-4 py-3 text-[13px] leading-relaxed text-ink-700">{data.coverLetter}</div>
          </div>
        )}
      </div>

      <div className="border-t border-ink-200/70 bg-ink-50/40 px-4 py-3">
        {onImprove && (
          <div className="mb-2 flex gap-1.5">
            <input
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && feedback.trim()) { onImprove(feedback.trim()); setFeedback(''); } }}
              placeholder="Ask for a change — e.g. “shorten to one page, emphasise AWS”"
              className="field flex-1 py-1.5 text-[12.5px]"
            />
            <Button size="sm" variant="quiet" disabled={!feedback.trim() || busy} onClick={() => { onImprove(feedback.trim()); setFeedback(''); }}>Revise</Button>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11.5px] leading-snug text-ink-500">Nothing is sent to the employer yet. Approve to generate the prefilled form.</p>
          {onApprove && <Button size="sm" variant="gold" loading={busy} icon={<Check className="h-3.5 w-3.5" />} onClick={onApprove}>Approve &amp; prefill</Button>}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------- apply links -------------------------------- */

export function ApplyLinks({ links }: { links: { applicationId: string; jobTitle: string; company: string; url: string }[] }) {
  if (!links?.length) return null;
  return (
    <div className="my-3 overflow-hidden rounded-2xl border border-gold-300 bg-gold-soft">
      <div className="flex items-center gap-2 border-b border-gold-200 px-4 py-2.5">
        <Send className="h-4 w-4 text-gold-700" />
        <p className="text-[13.5px] font-semibold text-gold-900">{links.length} prefilled application{links.length > 1 ? 's' : ''} ready for your review</p>
      </div>
      <div className="divide-y divide-gold-200/70">
        {links.map((l) => (
          <div key={l.applicationId} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium text-ink-900">{l.jobTitle}</p>
              <p className="truncate text-[11.5px] text-ink-500">{l.company}</p>
            </div>
            <CopyButton text={l.url} label="Copy link" />
            <a href={l.url} target="_blank" rel="noreferrer" className="btn-gold px-2.5 py-1.5 text-[12.5px] rounded-lg gap-1.5">
              <ExternalLink className="h-3.5 w-3.5" />Review &amp; submit
            </a>
          </div>
        ))}
      </div>
      <p className="border-t border-gold-200 px-4 py-2 text-[11.5px] text-gold-800">
        Open a link, run the autofill on the employer form, check every field, attach the CV — then press Submit yourself.
      </p>
    </div>
  );
}

/* ---------------------------------- stats ----------------------------------- */

export function StatsPanel({ stats }: { stats: Artifact & { kind: 'stats' } }) {
  const s = stats.stats;
  const items = [
    { label: 'Applied', value: s.applied, icon: Send, tone: 'text-sky-600' },
    { label: 'Interviews', value: s.interviews, icon: TrendingUp, tone: 'text-violet-600' },
    { label: 'Offers', value: s.offers, icon: Trophy, tone: 'text-emerald-600' },
    { label: 'Rejected', value: s.rejected, icon: XCircle, tone: 'text-red-500' },
  ];
  return (
    <div className="my-3 rounded-2xl border border-ink-200/80 bg-white p-3.5">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {items.map((i) => {
          const Icon = i.icon;
          return (
            <div key={i.label} className="rounded-xl border border-ink-200/60 bg-ink-50/50 px-3 py-2.5">
              <Icon className={`h-3.5 w-3.5 ${i.tone}`} />
              <p className="mt-1 text-[20px] font-bold leading-none tabular-nums text-ink-900">{i.value}</p>
              <p className="mt-1 text-[11.5px] text-ink-500">{i.label}</p>
            </div>
          );
        })}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12px] sm:grid-cols-4">
        <span className="text-ink-500">Jobs found <b className="text-ink-800">{s.jobsFound}</b></span>
        <span className="text-ink-500">Response <b className="text-ink-800">{s.responseRate}%</b></span>
        <span className="text-ink-500">Interview <b className="text-ink-800">{s.interviewRate}%</b></span>
        <span className="text-ink-500">Avg match <b className="text-ink-800">{s.avgMatch}%</b></span>
      </div>
      <Link href="/dashboard" className="mt-2.5 inline-block text-[12px] link">Open the full dashboard →</Link>
    </div>
  );
}

/* ---------------------------------- inbox ----------------------------------- */

const MAIL_TONE: Record<string, string> = { offer: 'green', interview: 'violet', assessment: 'violet', rejection: 'red', acknowledgement: 'blue', request_info: 'amber' };

export function InboxPanel({ messages, summary }: { messages: MailCardData[]; summary: string }) {
  return (
    <div className="my-3 overflow-hidden rounded-2xl border border-ink-200/80 bg-white">
      <div className="flex items-center gap-2 border-b border-ink-200/70 bg-ink-50/60 px-4 py-2.5">
        <Mail className="h-4 w-4 text-gold-700" />
        <p className="text-[13px] font-medium text-ink-800">{summary}</p>
      </div>
      {messages.length === 0 ? (
        <p className="px-4 py-4 text-[13px] text-ink-500">No employer replies found in that window.</p>
      ) : (
        <div className="divide-y divide-ink-200/60">
          {messages.slice(0, 10).map((m, i) => (
            <div key={i} className="px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={MAIL_TONE[m.classification ?? ''] ?? 'ink'}>{m.label ?? m.classification}</Badge>
                {m.company && <span className="text-[12px] font-medium text-ink-700">{m.company}</span>}
                <span className="ml-auto text-[11px] text-ink-400">{timeAgo(m.receivedAt)}</span>
              </div>
              <p className="mt-1 truncate text-[13px] text-ink-800">{m.subject}</p>
              <p className="truncate text-[11.5px] text-ink-400">{m.from}{m.applicationStatus ? ` · stage → ${STATUS_META[m.applicationStatus as ApplicationStatus]?.label ?? m.applicationStatus}` : ''}</p>
            </div>
          ))}
        </div>
      )}
      <Link href="/inbox" className="block border-t border-ink-200/70 px-4 py-2 text-[12px] link">Open inbox →</Link>
    </div>
  );
}

/* ----------------------------- platform outcomes ---------------------------- */

export function PlatformOutcomes({ outcomes }: { outcomes: { platform: string; count: number; note: string; ok: boolean }[] }) {
  const [open, setOpen] = React.useState(false);
  const ok = outcomes.filter((o) => o.ok).length;
  const failed = outcomes.filter((o) => !o.ok);
  return (
    <div className="my-2 rounded-xl border border-ink-200/70 bg-ink-50/50 px-3 py-2">
      <button onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-2 text-left">
        <Briefcase className="h-3.5 w-3.5 text-gold-600" />
        <span className="flex-1 text-[12.5px] text-ink-600">
          {ok}/{outcomes.length} platforms responded
          {failed.length > 0 && <span className="text-amber-700"> · {failed.length} failed</span>}
        </span>
        <ChevronDown className={`h-3.5 w-3.5 text-ink-400 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="mt-2 space-y-1 border-t border-ink-200/70 pt-2">
          {outcomes.map((o, i) => (
            <div key={i} className="flex items-start gap-2 text-[11.5px]">
              <span className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${o.ok ? 'bg-emerald-500' : 'bg-red-400'}`} />
              <span className="w-28 shrink-0 truncate font-medium text-ink-700">{o.platform}</span>
              <span className="w-8 shrink-0 tabular-nums text-ink-500">{o.count}</span>
              <span className="min-w-0 flex-1 text-ink-500">{o.note}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* --------------------------------- dispatcher ------------------------------- */

export function ArtifactView({
  artifact, onApplyJob, onApprove, onImprove, busy,
}: {
  artifact: Artifact;
  onApplyJob?: (job: JobCardData) => void;
  onApprove?: (applicationId: string) => void;
  onImprove?: (cvId: string, instructions: string) => void;
  busy?: boolean;
}) {
  switch (artifact.kind) {
    case 'jobs': return <JobCards jobs={artifact.jobs} onApply={onApplyJob} />;
    case 'cv-review': return <CvReviewCard data={artifact} busy={busy} onApprove={() => onApprove?.(artifact.applicationId)} onImprove={(i) => onImprove?.(artifact.cvId, i)} />;
    case 'apply-links': return <ApplyLinks links={artifact.links} />;
    case 'stats': return <StatsPanel stats={artifact} />;
    case 'inbox': return <InboxPanel messages={artifact.messages} summary={artifact.summary} />;
    case 'platform-outcomes': return <PlatformOutcomes outcomes={artifact.outcomes} />;
    default: return null;
  }
}
