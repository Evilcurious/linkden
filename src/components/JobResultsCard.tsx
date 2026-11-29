import React, { useState } from 'react';
import {
  Sparkles,
  MapPin,
  Building2,
  DollarSign,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FileJson,
  Send,
  CheckCircle2,
  AlertCircle,
  Compass,
  Copy,
  Check,
  Globe,
} from 'lucide-react';
import { MatchedJob, SearchMeta } from '../../shared/types';

interface JobResultsCardProps {
  jobs: MatchedJob[];
  bestJobId?: string | null;
  searchMeta?: SearchMeta | null;
  applyingJobId?: string | null;
  onApply: (job: MatchedJob) => void;
  onDownload: (format: 'excel' | 'word' | 'json') => void;
  onFindMoreUniqueJobs?: () => void;
}

export const JobResultsCard: React.FC<JobResultsCardProps> = ({
  jobs,
  bestJobId,
  searchMeta,
  applyingJobId,
  onApply,
  onDownload,
  onFindMoreUniqueJobs,
}) => {
  const [copiedQueryIdx, setCopiedQueryIdx] = useState<number | null>(null);

  if ((!jobs || jobs.length === 0) && !searchMeta?.researchBrief) return null;

  const topId = bestJobId || jobs[0]?.id;

  const copyQuery = (idx: number, q: string) => {
    navigator.clipboard.writeText(q);
    setCopiedQueryIdx(idx);
    setTimeout(() => setCopiedQueryIdx(null), 1500);
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {/* Header & Exports */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/90 px-5 py-3.5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">
              <Sparkles className="h-3.5 w-3.5" />
              {jobs.length > 0
                ? `${jobs.length} Unique Jobs Ranked`
                : 'Live Job Board Search Links'}
            </span>
            {searchMeta?.searchScope && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                <Globe className="h-3 w-3" />
                {searchMeta.searchScope === 'worldwide' ? 'Worldwide · All Countries' : 'Target Location'}
              </span>
            )}
            {searchMeta && searchMeta.excludedDuplicatesCount && searchMeta.excludedDuplicatesCount > 0 ? (
              <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                {searchMeta.excludedDuplicatesCount} repeat{searchMeta.excludedDuplicatesCount === 1 ? '' : 's'} skipped
              </span>
            ) : null}
            {searchMeta && jobs.length > 0 && (
              <span className="text-xs text-slate-500">
                {searchMeta.liveResultsCount > 0
                  ? `${searchMeta.liveResultsCount} Live API`
                  : ''}
                {searchMeta.liveResultsCount > 0 && searchMeta.webSearchCount > 0
                  ? ' · '
                  : ''}
                {searchMeta.webSearchCount > 0
                  ? `${searchMeta.webSearchCount} Google/Web`
                  : ''}
              </span>
            )}
          </div>
          {searchMeta?.notes && (
            <p className="mt-1 text-xs text-slate-500">{searchMeta.notes}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {onFindMoreUniqueJobs && (
            <button
              type="button"
              onClick={onFindMoreUniqueJobs}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
            >
              <Sparkles className="h-3.5 w-3.5" />
              More Unique Jobs
            </button>
          )}
          <button
            type="button"
            onClick={() => onDownload('excel')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => onDownload('word')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
          >
            <FileText className="h-3.5 w-3.5" />
            Word (.docx)
          </button>
          <button
            type="button"
            onClick={() => onDownload('json')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-700 transition hover:bg-amber-100"
          >
            <FileJson className="h-3.5 w-3.5" />
            JSON
          </button>
        </div>
      </div>

      {/* AI Job Research Brief + Direct Real Board Links (LinkedIn / Google Jobs / Indeed / ATS) */}
      {searchMeta?.researchBrief && (
        <div className="border-b border-violet-100 bg-violet-50/45 px-5 py-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-violet-950">
              <Compass className="h-4 w-4 text-violet-600" />
              AI Job Research & Direct Live Boards
            </div>
            <span className="text-xs font-medium text-violet-700">
              {searchMeta.researchBrief.marketSalaryRange}
            </span>
          </div>

          {searchMeta.researchBrief.directBoardLinks?.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {searchMeta.researchBrief.directBoardLinks.map((link, idx) => (
                <a
                  key={idx}
                  href={link.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 shadow-2xs transition hover:border-indigo-300 hover:bg-indigo-50"
                >
                  <Globe className="h-3.5 w-3.5" />
                  {link.label}
                  <ExternalLink className="h-3 w-3 opacity-70" />
                </a>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="font-semibold text-slate-700">Target Companies:</span>
            {searchMeta.researchBrief.targetCompanies.map((c) => (
              <span
                key={c}
                className="rounded-lg bg-white px-2.5 py-0.5 font-medium text-violet-800 ring-1 ring-violet-200"
              >
                {c}
              </span>
            ))}
          </div>

          {searchMeta.researchBrief.booleanSearchQueries.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-700">
                Boolean Search Queries (Google / LinkedIn / Greenhouse):
              </div>
              <div className="space-y-1.5">
                {searchMeta.researchBrief.booleanSearchQueries.map((q, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-1.5 text-xs ring-1 ring-violet-200/80"
                  >
                    <code className="truncate font-mono text-slate-700">{q}</code>
                    <button
                      type="button"
                      onClick={() => copyQuery(idx, q)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-0.5 font-semibold text-violet-700 hover:bg-violet-50"
                    >
                      {copiedQueryIdx === idx ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Real Jobs List */}
      {jobs.length > 0 && (
        <div className="divide-y divide-slate-100">
          {jobs.map((job, idx) => {
            const isBest = job.id === topId;
            const isApplying = applyingJobId === job.id;

            return (
              <div
                key={job.id}
                className={`p-5 transition ${
                  isBest ? 'bg-indigo-50/35' : 'hover:bg-slate-50/70'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-slate-400">#{idx + 1}</span>
                      {isBest && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                          <Sparkles className="h-3 w-3" />
                          Best Suited For You
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          job.matchScore >= 85
                            ? 'bg-emerald-100 text-emerald-800'
                            : job.matchScore >= 70
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {job.matchScore}% Match · {job.fitTier}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          job.sourceMode === 'web-search'
                            ? 'bg-violet-100 text-violet-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {job.platform}
                      </span>
                    </div>

                    <h4 className="mt-2 text-base font-bold leading-snug text-slate-900">
                      {job.title}
                    </h4>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                        <Building2 className="h-3.5 w-3.5 text-slate-400" />
                        {job.company}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-slate-400" />
                        {job.location} ({job.workType})
                      </span>
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                        <DollarSign className="h-3.5 w-3.5 text-emerald-500" />
                        {job.salary}
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {job.applyUrl && (
                      <a
                        href={job.applyUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Open Job Page
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={isApplying}
                      onClick={() => onApply(job)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
                    >
                      <Send className="h-3.5 w-3.5" />
                      {isApplying ? 'Preparing...' : 'I Want to Apply'}
                    </button>
                  </div>
                </div>

                <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
                  {job.description}
                </p>

                <div className="mt-3 rounded-xl border border-slate-200/80 bg-white/90 px-3.5 py-2.5 text-xs leading-relaxed text-slate-700">
                  <span className="font-bold text-slate-900">Why it suits you: </span>
                  {job.matchReason}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {job.matchedSkills.map((s) => (
                    <span
                      key={s}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200/70"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      {s}
                    </span>
                  ))}
                  {job.missingSkills.map((s) => (
                    <span
                      key={s}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700 ring-1 ring-amber-200/70"
                    >
                      <AlertCircle className="h-3 w-3" />
                      Gap: {s}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
