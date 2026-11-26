'use client';

import React from 'react';
import { useSearchParams } from 'next/navigation';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Send, Check, ExternalLink, Wand2, ChevronRight, MonitorPlay, Trash2,
} from 'lucide-react';
import { useStore } from '@/components/Store';
import { Badge, Button, Card, EmptyState, Modal, ScoreRing, Select, Spinner, Textarea, timeAgo, formatDate, CopyButton, Callout, Meter, Input } from '@/components/ui';
import { APPLICATION_STATUSES, STATUS_META, type Application, type ApplicationStatus, type AnswerItem } from '@/lib/types';

const TONE_FOR_EVENT: Record<string, string> = { gmail: 'blue', n8n: 'violet', notion: 'ink', ai: 'gold', user: 'green', system: 'ink' };

function ApplicationsView() {
  const { applications, refreshApplications, refresh, toast, data } = useStore();
  const params = useSearchParams();
  const [filter, setFilter] = React.useState('all');
  const [detail, setDetail] = React.useState<Application | null>(null);
  const [payload, setPayload] = React.useState<any>(null);
  const [busy, setBusy] = React.useState(false);
  const [tab, setTab] = React.useState<'cv' | 'answers' | 'letter' | 'timeline'>('cv');
  const [answers, setAnswers] = React.useState<AnswerItem[]>([]);
  const [revising, setRevising] = React.useState(false);
  const [feedback, setFeedback] = React.useState('');

  const openDetail = React.useCallback(async (app: Application) => {
    setDetail(app);
    setAnswers(app.answers ?? []);
    setTab('cv');
    const res = await fetch(`/api/applications/${app.id}`, { cache: 'no-store' });
    const json = await res.json();
    if (json.application) {
      setDetail(json.application);
      setAnswers(json.application.answers ?? []);
      setPayload(json.payload);
    }
  }, []);

  React.useEffect(() => {
    const focus = params.get('focus');
    if (focus) {
      const app = applications.find((a) => a.id === focus);
      if (app) void openDetail(app);
    }
  }, [params, applications, openDetail]);

  const filtered = filter === 'all' ? applications : applications.filter((a) => a.status === filter);

  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    if (!detail) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/applications/${detail.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, answers, ...extra }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Update failed');
      setDetail(json.application);
      if (json.automationNote) toast(json.automationNote);
      else toast(action === 'approve' ? 'Approved — prefilled link ready' : action === 'applied' ? 'Marked as applied' : 'Updated');
      await refreshApplications();
      await refresh();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = async (status: string) => {
    if (!detail) return;
    await act('', { status });
  };

  const revise = async () => {
    if (!detail?.cvId || !feedback.trim()) return;
    setRevising(true);
    try {
      const res = await fetch(`/api/cv/${detail.cvId}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ instructions: feedback }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Revision failed');
      setDetail((d) => (d ? { ...d, cv: json.cv } : d));
      setFeedback('');
      toast(`CV revised — score ${json.cv.score}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setRevising(false);
    }
  };

  const saveAnswers = async () => {
    if (!detail) return;
    setBusy(true);
    try {
      await fetch(`/api/applications/${detail.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answers }) });
      toast('Answers saved');
      await refreshApplications();
    } finally {
      setBusy(false);
    }
  };

  const reviewUrl = detail?.autofillToken ? `${typeof window !== 'undefined' ? window.location.origin : ''}/apply/${detail.autofillToken}` : '';

  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0 border-b border-ink-200/70 bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1">
            <h1 className="text-[16px] font-semibold text-ink-900">Applications</h1>
            <p className="text-[12px] text-ink-400">Tailored CVs, prefilled forms and every stage change — including automatic updates from Gmail.</p>
          </div>
          <Select value={filter} onChange={(e) => setFilter(e.target.value)} className="w-auto min-w-[160px]">
            <option value="all">All stages ({applications.length})</option>
            {APPLICATION_STATUSES.map((s) => (
              <option key={s} value={s}>{STATUS_META[s].label} ({applications.filter((a) => a.status === s).length})</option>
            ))}
          </Select>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
        <div className="mx-auto max-w-7xl">
          {filtered.length === 0 ? (
            <EmptyState
              icon={<Send className="h-5 w-5" />}
              title={applications.length === 0 ? 'No applications yet' : 'Nothing at this stage'}
              body="Pick your best-matching jobs and let Jober tailor a CV, draft the screening answers and prefill the employer's form. You review, then submit."
              action={<a href="/jobs" className="btn-gold">Browse jobs</a>}
            />
          ) : (
            <div className="space-y-2">
              {filtered.map((a) => {
                const meta = STATUS_META[a.status as ApplicationStatus];
                return (
                  <Card key={a.id} className="p-3.5 transition hover:border-gold-300 hover:shadow-card">
                    <div className="flex flex-wrap items-center gap-3">
                      <ScoreRing value={a.job?.matchScore ?? null} size={40} />
                      <button onClick={() => void openDetail(a)} className="min-w-0 flex-1 text-left">
                        <p className="truncate text-[14px] font-semibold text-ink-900">{a.job?.title ?? 'Application'}</p>
                        <p className="truncate text-[12px] text-ink-500">
                          {a.job?.company} · {a.job?.platformName}
                          {a.appliedAt ? ` · applied ${formatDate(a.appliedAt)}` : ` · updated ${timeAgo(a.updatedAt)}`}
                        </p>
                      </button>
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        {a.cv?.score != null && <Badge tone="gold">CV {a.cv.score}</Badge>}
                        {a.browserLiveUrl && <Badge tone="violet"><MonitorPlay className="h-3 w-3" />live form</Badge>}
                        {a.autofillFills > 0 && <Badge tone="blue">{a.autofillFills} filled</Badge>}
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                        <Button size="sm" onClick={() => void openDetail(a)} icon={<ChevronRight className="h-3.5 w-3.5" />}>Open</Button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} title={detail?.job?.title ?? 'Application'} wide>
        {detail && (
          <div className="space-y-4">
            {/* header */}
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold text-ink-900">{detail.job?.company}</p>
                <p className="mt-0.5 text-[12.5px] text-ink-500">{[detail.job?.location, detail.job?.employmentType, detail.job?.salaryText].filter(Boolean).join(' · ')}</p>
              </div>
              <Select value={detail.status} onChange={(e) => void changeStatus(e.target.value)} className="w-auto min-w-[150px]">
                {APPLICATION_STATUSES.map((s) => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
              </Select>
            </div>

            {/* action bar */}
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-gold-200 bg-gold-soft px-3 py-2.5">
              {detail.status === 'draft' && (
                <Button size="sm" variant="gold" icon={<Check className="h-3.5 w-3.5" />} loading={busy} onClick={() => void act('approve')}>Approve CV &amp; prefill</Button>
              )}
              {reviewUrl && (
                <>
                  <a href={reviewUrl} target="_blank" rel="noreferrer" className="btn-gold px-2.5 py-1.5 text-[12.5px] rounded-lg gap-1.5"><ExternalLink className="h-3.5 w-3.5" />Open prefilled review</a>
                  <CopyButton text={reviewUrl} label="Copy link" />
                </>
              )}
              {detail.browserLiveUrl && (
                <a href={detail.browserLiveUrl} target="_blank" rel="noreferrer" className="btn-quiet px-2.5 py-1.5 text-[12.5px] rounded-lg gap-1.5"><MonitorPlay className="h-3.5 w-3.5" />Live remote browser</a>
              )}
              {detail.status !== 'applied' && !['offer', 'rejected', 'withdrawn'].includes(detail.status) && (
                <Button size="sm" icon={<Send className="h-3.5 w-3.5" />} loading={busy} onClick={() => void act('applied')}>I submitted it</Button>
              )}
              {detail.job?.url && <a href={detail.job.url} target="_blank" rel="noreferrer" className="btn-ghost px-2.5 py-1.5 text-[12.5px] rounded-lg gap-1.5"><ExternalLink className="h-3.5 w-3.5" />Posting</a>}
            </div>

            {detail.status === 'draft' && data?.settings.requireCvApproval && (
              <Callout tone="gold">This CV is waiting for your approval. Nothing has been sent to {detail.job?.company}.</Callout>
            )}

            {/* tabs */}
            <div className="flex gap-1 border-b border-ink-200/70">
              {([['cv', 'CV & review'], ['answers', `Answers (${answers.length})`], ['letter', 'Cover letter'], ['timeline', 'Timeline']] as const).map(([k, label]) => (
                <button key={k} onClick={() => setTab(k)} className={`px-3 py-2 text-[12.5px] font-medium transition ${tab === k ? 'border-b-2 border-gold-500 text-gold-800' : 'text-ink-500 hover:text-ink-800'}`}>{label}</button>
              ))}
            </div>

            {tab === 'cv' && (
              <div className="space-y-3">
                {detail.cv?.review && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="rounded-xl border border-gold-200 bg-gold-50 p-3">
                      <p className="text-[11px] uppercase tracking-wider text-gold-700">CV score</p>
                      <p className="text-[24px] font-bold leading-tight text-gold-800">{detail.cv.score}<span className="text-[13px] font-medium text-gold-600">/100</span></p>
                      <Meter value={detail.cv.score ?? 0} />
                      <p className="mt-1.5 text-[12px] leading-snug text-gold-900">{detail.cv.review.verdict}</p>
                    </div>
                    <div className="rounded-xl border border-ink-200 bg-ink-50/60 p-3">
                      <p className="text-[11px] uppercase tracking-wider text-ink-500">ATS parseability</p>
                      <p className="text-[24px] font-bold leading-tight text-ink-800">{detail.cv.review.atsScore}<span className="text-[13px] font-medium text-ink-400">/100</span></p>
                      <Meter value={detail.cv.review.atsScore} tone="blue" />
                      <p className="mt-1.5 text-[12px] leading-snug text-ink-500">{detail.cv.review.keywordCoverage.matched.length} keywords matched · {detail.cv.review.keywordCoverage.missing.length} missing</p>
                    </div>
                  </div>
                )}
                {detail.cv?.review?.issues?.length ? (
                  <div className="space-y-1.5">
                    <p className="section-title">Issues to fix</p>
                    {detail.cv.review.issues.map((i, idx) => (
                      <div key={idx} className="rounded-xl border border-ink-200/70 bg-white px-3 py-2">
                        <div className="flex items-start gap-2">
                          <Badge tone={i.severity === 'high' ? 'red' : i.severity === 'medium' ? 'amber' : 'ink'}>{i.severity}</Badge>
                          <p className="min-w-0 flex-1 text-[12.5px] font-medium text-ink-800">{i.issue}</p>
                        </div>
                        <p className="mt-1 text-[12px] text-ink-500">→ {i.fix}</p>
                      </div>
                    ))}
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-1.5">
                  <input value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="Ask for a revision — “emphasise AWS, cut to one page”" className="field flex-1 py-1.5 text-[12.5px]" />
                  <Button size="sm" variant="quiet" icon={<Wand2 className="h-3.5 w-3.5" />} loading={revising} disabled={!feedback.trim()} onClick={() => void revise()}>Revise CV</Button>
                  {detail.cvId && <a href={`/api/cv/${detail.cvId}/download`} target="_blank" rel="noreferrer" className="btn-quiet px-2.5 py-1.5 text-[12.5px] rounded-lg">Printable / PDF</a>}
                  {detail.cv && <CopyButton text={detail.cv.markdown} label="Copy markdown" />}
                </div>

                <div className="md max-h-[420px] overflow-y-auto rounded-xl border border-ink-200/70 bg-white px-4 py-3">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{detail.cv?.markdown ?? '_No CV generated yet._'}</ReactMarkdown>
                </div>
              </div>
            )}

            {tab === 'answers' && (
              <div className="space-y-2">
                <Callout tone="ink">These answers are what the autofill writes into the employer's form. Amber rows are low-confidence — check them before submitting.</Callout>
                <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                  {answers.map((a, i) => (
                    <div key={i} className={`rounded-xl border p-2.5 ${(a.confidence ?? 1) < 0.6 ? 'border-amber-300 bg-amber-50/50' : 'border-ink-200/70 bg-white'}`}>
                      <div className="flex items-center gap-2">
                        <p className="min-w-0 flex-1 text-[12.5px] font-medium text-ink-700">{a.question}</p>
                        {(a.confidence ?? 1) < 0.6 && <Badge tone="amber">check</Badge>}
                        <button onClick={() => setAnswers((prev) => prev.filter((_, j) => j !== i))} className="text-ink-300 hover:text-red-500" title="Remove"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                      {a.answer.length > 90 ? (
                        <Textarea rows={3} value={a.answer} onChange={(e) => setAnswers((prev) => prev.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)))} className="mt-1.5 text-[12.5px]" />
                      ) : (
                        <Input value={a.answer} onChange={(e) => setAnswers((prev) => prev.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)))} className="mt-1.5 text-[12.5px]" />
                      )}
                    </div>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  <Button size="sm" variant="gold" loading={busy} onClick={() => void saveAnswers()}>Save answers</Button>
                  <Button size="sm" variant="quiet" onClick={() => setAnswers((prev) => [...prev, { question: 'New question', answer: '', kind: 'text', confidence: 1 }])}>Add a question</Button>
                </div>
              </div>
            )}

            {tab === 'letter' && (
              <div>
                <div className="mb-2"><CopyButton text={detail.coverLetter ?? ''} label="Copy cover letter" /></div>
                <Textarea rows={14} value={detail.coverLetter ?? ''} onChange={(e) => setDetail((d) => (d ? { ...d, coverLetter: e.target.value } : d))} className="text-[13px] leading-relaxed" />
                <Button size="sm" variant="gold" className="mt-2" loading={busy} onClick={async () => {
                  setBusy(true);
                  await fetch(`/api/applications/${detail.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ coverLetter: detail.coverLetter }) });
                  toast('Cover letter saved');
                  setBusy(false);
                }}>Save cover letter</Button>
              </div>
            )}

            {tab === 'timeline' && (
              <div className="space-y-0">
                {(detail.events ?? []).length === 0 ? (
                  <p className="py-6 text-center text-[13px] text-ink-400">No events yet.</p>
                ) : (
                  <div className="relative pl-5">
                    <span className="absolute left-[6px] top-2 h-[calc(100%-16px)] w-px bg-ink-200" />
                    {(detail.events ?? []).slice().reverse().map((e) => (
                      <div key={e.id} className="relative pb-3.5">
                        <span className="absolute -left-[13px] top-1.5 h-2 w-2 rounded-full border-2 border-white bg-gold-400 ring-1 ring-gold-200" />
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-[13px] font-medium text-ink-800">{e.title}</p>
                          <Badge tone={TONE_FOR_EVENT[e.source] ?? 'ink'}>{e.source}</Badge>
                          <span className="text-[11px] text-ink-400">{timeAgo(e.createdAt)}</span>
                        </div>
                        {e.detail && <p className="mt-0.5 whitespace-pre-wrap text-[12px] leading-snug text-ink-500">{e.detail}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

export default function ApplicationsPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex h-full items-center justify-center">
          <Spinner className="h-5 w-5" />
        </div>
      }
    >
      <ApplicationsView />
    </React.Suspense>
  );
}
