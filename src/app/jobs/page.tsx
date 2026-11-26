'use client';

import React from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Search, MapPin, Banknote, ExternalLink, Wand2, SlidersHorizontal,
  Briefcase, Check, AlertTriangle, Clock, Sparkles, Bookmark, BookmarkCheck,
} from 'lucide-react';
import { useStore } from '@/components/Store';
import { Badge, Button, Card, EmptyState, Field, Input, ScoreRing, Select, Spinner, timeAgo, Modal } from '@/components/ui';
import type { Job } from '@/lib/types';

function JobsView() {
  const { data, jobs, jobsLoading, refreshJobs, refresh, refreshApplications, toast } = useStore();
  const params = useSearchParams();
  const [q, setQ] = React.useState('');
  const [status, setStatus] = React.useState('all');
  const [minScore, setMinScore] = React.useState(0);
  const [keywords, setKeywords] = React.useState('');
  const [location, setLocation] = React.useState('');
  const [remoteOnly, setRemoteOnly] = React.useState(false);
  const [searching, setSearching] = React.useState(false);
  const [scoring, setScoring] = React.useState(false);
  const [preparing, setPreparing] = React.useState<string | null>(null);
  const [detail, setDetail] = React.useState<Job | null>(null);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [showFilters, setShowFilters] = React.useState(false);

  React.useEffect(() => {
    const focus = params.get('focus');
    if (focus) {
      const job = jobs.find((j) => j.id === focus);
      if (job) setDetail(job);
    }
  }, [params, jobs]);

  const filtered = React.useMemo(() => {
    const needle = q.toLowerCase().trim();
    return jobs.filter((j) => {
      if (status !== 'all' && j.status !== status) return false;
      if (minScore && (j.matchScore ?? 0) < minScore) return false;
      if (!needle) return true;
      return `${j.title} ${j.company} ${j.location ?? ''} ${j.tags.join(' ')} ${j.platformName ?? ''}`.toLowerCase().includes(needle);
    });
  }, [jobs, q, status, minScore]);

  const runSearch = async () => {
    setSearching(true);
    try {
      const res = await fetch('/api/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keywords: keywords || undefined, location: location || undefined, remoteOnly, score: true }),
      });
      const json = await res.json();
      const ok = (json.outcomes ?? []).filter((o: { ok: boolean }) => o.ok).length;
      const failed = (json.outcomes ?? []).filter((o: { ok: boolean }) => !o.ok);
      toast(`${ok}/${(json.outcomes ?? []).length} platforms responded · ${json.scoring?.scored ?? 0} scored${failed.length ? ` · ${failed.length} failed` : ''}`);
      await refreshJobs();
      await refresh();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setSearching(false);
    }
  };

  const rescore = async () => {
    setScoring(true);
    try {
      const res = await fetch('/api/jobs/score', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ force: true, limit: 40 }) });
      const json = await res.json();
      toast(`${json.scored} jobs scored ${json.usedAi ? 'with AI' : 'with the built-in heuristic'}`);
      await refreshJobs();
    } finally {
      setScoring(false);
    }
  };

  const prepare = async (ids: string[]) => {
    if (!ids.length) return;
    setPreparing(ids.join(','));
    try {
      const res = await fetch('/api/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobIds: ids }),
      });
      const json = await res.json();
      if (json.errors?.length) toast(json.errors[0], 'error');
      else toast(`${json.prepared.length} CV${json.prepared.length > 1 ? 's' : ''} tailored — review them in Applications`);
      await refreshApplications();
      await refreshJobs();
      setSelected(new Set());
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setPreparing(null);
    }
  };

  const setStatusFor = async (id: string, next: string) => {
    await fetch(`/api/jobs/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: next }) });
    await refreshJobs();
    setDetail((d) => (d && d.id === id ? { ...d, status: next as Job['status'] } : d));
  };

  const toggle = (id: string) => {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  return (
    <div className="flex h-full flex-col">
      {/* toolbar */}
      <div className="shrink-0 border-b border-ink-200/70 bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by title, company, skill, platform…" className="pl-9" />
            </div>
            <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto min-w-[130px]">
              <option value="all">All stages</option>
              <option value="new">New</option>
              <option value="shortlisted">Shortlisted</option>
              <option value="applying">Applying</option>
              <option value="applied">Applied</option>
              <option value="skipped">Skipped</option>
              <option value="closed">Closed</option>
            </Select>
            <Button variant="ghost" icon={<SlidersHorizontal className="h-4 w-4" />} onClick={() => setShowFilters((v) => !v)}>
              {minScore > 0 ? `≥${minScore}%` : 'Filters'}
            </Button>
            <Button variant="quiet" icon={<Sparkles className="h-4 w-4" />} loading={scoring} onClick={() => void rescore()}>Re-score</Button>
            <Button variant="gold" icon={<Search className="h-4 w-4" />} loading={searching} onClick={() => void runSearch()}>Find jobs</Button>
          </div>

          {showFilters && (
            <div className="mt-3 grid gap-3 rounded-2xl border border-ink-200/70 bg-ink-50/50 p-3 sm:grid-cols-4">
              <Field label="Search keywords"><Input value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="e.g. senior backend python" /></Field>
              <Field label="Location"><Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Europe, Lahore" /></Field>
              <Field label={`Minimum match: ${minScore}%`}>
                <input type="range" min={0} max={95} step={5} value={minScore} onChange={(e) => setMinScore(Number(e.target.value))} className="mt-2 w-full accent-gold-500" />
              </Field>
              <Field label="Remote only">
                <Select value={remoteOnly ? '1' : '0'} onChange={(e) => setRemoteOnly(e.target.value === '1')}>
                  <option value="0">Any arrangement</option>
                  <option value="1">Remote only</option>
                </Select>
              </Field>
            </div>
          )}

          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[12px] text-ink-500">
            <span>{filtered.length} of {jobs.length} jobs{jobsLoading && <Spinner className="ml-2 inline h-3 w-3" />}</span>
            {selected.size > 0 && (
              <>
                <span className="text-ink-300">·</span>
                <span className="font-medium text-gold-700">{selected.size} selected</span>
                <Button size="sm" variant="gold" icon={<Wand2 className="h-3.5 w-3.5" />} loading={Boolean(preparing)} onClick={() => void prepare([...selected])}>
                  Tailor CVs &amp; prepare
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear</Button>
              </>
            )}
            {data?.settings.demoMode && <Badge tone="amber">Demo mode — sample listings appear when live APIs return nothing</Badge>}
          </div>
        </div>
      </div>

      {/* list */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
        <div className="mx-auto max-w-7xl">
          {filtered.length === 0 ? (
            <EmptyState
              icon={<Briefcase className="h-5 w-5" />}
              title={jobs.length === 0 ? 'No jobs discovered yet' : 'No jobs match these filters'}
              body={jobs.length === 0 ? 'Add your target roles in Settings → Profile, enable a few platforms, then run a search. Jober scores every listing against your profile.' : 'Try clearing the search box or lowering the minimum match score.'}
              action={jobs.length === 0 ? <Button variant="gold" loading={searching} onClick={() => void runSearch()}>Run first search</Button> : <Button onClick={() => { setQ(''); setMinScore(0); setStatus('all'); }}>Clear filters</Button>}
            />
          ) : (
            <div className="grid gap-2.5 lg:grid-cols-2 2xl:grid-cols-3">
              {filtered.map((job) => (
                <Card key={job.id} className={`p-3.5 transition hover:border-gold-300 hover:shadow-card ${selected.has(job.id) ? 'border-gold-400 ring-2 ring-gold-100' : ''}`}>
                  <div className="flex items-start gap-3">
                    <button onClick={() => toggle(job.id)} className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border transition ${selected.has(job.id) ? 'border-gold-500 bg-gold-sheen text-white' : 'border-ink-300 bg-white hover:border-gold-400'}`} title="Select">
                      {selected.has(job.id) && <Check className="h-3 w-3" />}
                    </button>
                    <ScoreRing value={job.matchScore} size={40} />
                    <button onClick={() => setDetail(job)} className="min-w-0 flex-1 text-left">
                      <p className="line-clamp-2 text-[14px] font-semibold leading-snug text-ink-900">{job.title}</p>
                      <p className="mt-0.5 truncate text-[12.5px] text-ink-500"><span className="font-medium text-ink-700">{job.company}</span> · {job.platformName}</p>
                    </button>
                    <button onClick={() => void setStatusFor(job.id, job.status === 'shortlisted' ? 'new' : 'shortlisted')} title={job.status === 'shortlisted' ? 'Remove from shortlist' : 'Shortlist'} className="shrink-0 text-ink-300 transition hover:text-gold-600">
                      {job.status === 'shortlisted' ? <BookmarkCheck className="h-4 w-4 text-gold-600" /> : <Bookmark className="h-4 w-4" />}
                    </button>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-ink-500">
                    {job.location && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3 text-ink-400" />{job.location}</span>}
                    {job.remote && <span className="text-gold-700">Remote</span>}
                    {job.salaryText && <span className="inline-flex items-center gap-1"><Banknote className="h-3 w-3 text-ink-400" />{job.salaryText}</span>}
                    {job.postedAt && <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3 text-ink-400" />{timeAgo(job.postedAt)}</span>}
                  </div>

                  {job.matchReasons[0] && (
                    <p className="mt-2 flex gap-1.5 text-[11.5px] leading-snug text-ink-600"><Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" /><span className="line-clamp-2">{job.matchReasons[0]}</span></p>
                  )}
                  {job.matchGaps[0] && (
                    <p className="mt-1 flex gap-1.5 text-[11.5px] leading-snug text-amber-700"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" /><span className="line-clamp-1">{job.matchGaps[0]}</span></p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <Button size="sm" variant="gold" icon={<Wand2 className="h-3.5 w-3.5" />} loading={preparing === job.id} onClick={() => void prepare([job.id])}>Tailor &amp; apply</Button>
                    <Button size="sm" onClick={() => setDetail(job)}>Details</Button>
                    <a href={job.url} target="_blank" rel="noreferrer" className="btn-ghost px-2.5 py-1.5 text-[12.5px] rounded-lg gap-1.5"><ExternalLink className="h-3.5 w-3.5" />Posting</a>
                    <span className="ml-auto flex gap-1">
                      {job.demo && <Badge tone="amber">sample</Badge>}
                      {job.status !== 'new' && <Badge tone={job.status === 'applied' ? 'blue' : job.status === 'shortlisted' ? 'gold' : 'ink'}>{job.status}</Badge>}
                    </span>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* detail modal */}
      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} title={detail?.title ?? 'Job'} wide>
        {detail && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-start gap-3">
              <ScoreRing value={detail.matchScore} size={56} />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold text-ink-900">{detail.company}</p>
                <p className="mt-0.5 text-[12.5px] text-ink-500">
                  {[detail.location, detail.employmentType, detail.salaryText, detail.platformName].filter(Boolean).join(' · ')}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1">{detail.tags.slice(0, 12).map((t) => <Badge key={t} tone="ink">{t}</Badge>)}</div>
              </div>
              <div className="flex gap-1.5">
                <a href={detail.url} target="_blank" rel="noreferrer" className="btn-quiet px-2.5 py-1.5 text-[12.5px] rounded-lg"><ExternalLink className="h-3.5 w-3.5" />Open posting</a>
                <Button size="sm" variant="gold" icon={<Wand2 className="h-3.5 w-3.5" />} loading={preparing === detail.id} onClick={() => void prepare([detail.id])}>Tailor &amp; apply</Button>
              </div>
            </div>

            {detail.matchReasons.length > 0 && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                <p className="mb-1.5 text-[12px] font-semibold uppercase tracking-wider text-emerald-800">Why it fits</p>
                <ul className="space-y-1">{detail.matchReasons.map((r, i) => <li key={i} className="flex gap-2 text-[12.5px] text-emerald-900"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0" />{r}</li>)}</ul>
              </div>
            )}
            {detail.matchGaps.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
                <p className="mb-1.5 text-[12px] font-semibold uppercase tracking-wider text-amber-800">Gaps to address</p>
                <ul className="space-y-1">{detail.matchGaps.map((g, i) => <li key={i} className="flex gap-2 text-[12.5px] text-amber-900"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{g}</li>)}</ul>
              </div>
            )}

            <div>
              <p className="section-title mb-1.5">Description</p>
              <div className="max-h-80 overflow-y-auto whitespace-pre-wrap rounded-xl border border-ink-200/70 bg-ink-50/40 p-3 text-[12.5px] leading-relaxed text-ink-700">
                {detail.description || 'No description stored. Open the posting, or run a search through n8n to fetch full text.'}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-ink-200/70 pt-3">
              <span className="text-[12px] text-ink-500">Stage:</span>
              {(['new', 'shortlisted', 'skipped', 'closed'] as const).map((s) => (
                <button key={s} onClick={() => void setStatusFor(detail.id, s)} className={`chip ${detail.status === s ? 'border-gold-400 bg-gold-100 text-gold-900' : 'border-ink-200 bg-white text-ink-600 hover:border-gold-300'}`}>{s}</button>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default function JobsPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex h-full items-center justify-center">
          <Spinner className="h-5 w-5" />
        </div>
      }
    >
      <JobsView />
    </React.Suspense>
  );
}
