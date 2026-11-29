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
} from 'lucide-react';
import { MatchedJob, SearchMeta } from '../../shared/types';

interface JobResultsCardProps {
  jobs: MatchedJob[];
  bestJobId?: string | null;
  searchMeta?: SearchMeta | null;
  applyingJobId?: string | null;
  onApply: (job: MatchedJob) => void;
  onDownload: (format: 'excel' | 'word' | 'json') => void;
}

export const JobResultsCard: React.FC<JobResultsCardProps> = ({
  jobs,
  bestJobId,
  searchMeta,
  applyingJobId,
  onApply,
  onDownload,
}) => {
  const [copiedQueryIdx, setCopiedQueryIdx] = useState<number | null>(null);

  if (!jobs || jobs.length === 0) return null;

  const topId = bestJobId || jobs[0]?.id;

  const copyQuery = (idx: number, q: string) => {
    navigator.clipboard.writeText(q);
    setCopiedQueryIdx(idx);
    setTimeout(() => setCopiedQueryIdx(null), 1500);
  };

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      {/* Header & Exports */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/80 px-4 py-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
              <Sparkles className="h-3 w-3" />
              {jobs.length} Matched Jobs Ranked
            </span>
            {searchMeta && (
              <span className="text-xs text-slate-500">
                Sources:{' '}
                {searchMeta.liveResultsCount > 0
                  ? `${searchMeta.liveResultsCount} Live API · `
                  : ''}
                {searchMeta.aiResearchCount > 0
                  ? `${searchMeta.aiResearchCount} AI Research · `
                  : ''}
                {searchMeta.smartIndexCount} Smart Index
              </span>
            )}
          </div>
          {searchMeta?.notes && (
            <p className="mt-1 text-[11px] text-slate-500">{searchMeta.notes}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onDownload('excel')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => onDownload('word')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
          >
            <FileText className="h-3.5 w-3.5" />
            Word (.docx)
          </button>
          <button
            type="button"
            onClick={() => onDownload('json')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-700 transition hover:bg-amber-100"
          >
            <FileJson className="h-3.5 w-3.5" />
            JSON
          </button>
        </div>
      </div>

      {/* AI Job Research Brief (when AI Research Mode is active) */}
      {searchMeta?.researchBrief && (
        <div className="border-b border-violet-100 bg-violet-50/50 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-violet-900">
              <Compass className="h-3.5 w-3.5 text-violet-600" />
              AI Job Research Brief
            </div>
            <span className="text-[11px] font-medium text-violet-700">
              Market Range: {searchMeta.researchBrief.marketSalaryRange}
            </span>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="font-semibold text-slate-700">Target Companies:</span>
            {searchMeta.researchBrief.targetCompanies.map((c) => (
              <span
                key={c}
                className="rounded-md bg-white px-2 py-0.5 font-medium text-violet-800 ring-1 ring-violet-200"
              >
                {c}
              </span>
            ))}
          </div>

          {searchMeta.researchBrief.booleanSearchQueries.length > 0 && (
            <div className="mt-2.5 space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-700">
                Ready-to-Use Search Queries (LinkedIn / Google / ATS Boards):
              </div>
              <div className="space-y-1">
                {searchMeta.researchBrief.booleanSearchQueries.map((q, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-[11px] ring-1 ring-violet-200/80"
                  >
                    <code className="truncate font-mono text-slate-700">{q}</code>
                    <button
                      type="button"
                      onClick={() => copyQuery(idx, q)}
                      className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 font-semibold text-violet-700 hover:bg-violet-50"
                    >
                      {copiedQueryIdx === idx ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-600" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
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

      {/* Jobs List */}
      <div className="divide-y divide-slate-100">
        {jobs.map((job, idx) => {
          const isBest = job.id === topId;
          const isApplying = applyingJobId === job.id;

          return (
            <div
              key={job.id}
              className={`p-4 transition ${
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
                      className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                        job.sourceMode === 'ai-research'
                          ? 'bg-violet-100 text-violet-800'
                          : job.sourceMode === 'live-api'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {job.platform}
                    </span>
                  </div>

                  <h4 className="mt-1.5 text-base font-bold text-slate-900">{job.title}</h4>

                  <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1 font-medium text-slate-800">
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
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Job Page
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={isApplying}
                    onClick={() => onApply(job)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {isApplying ? 'Preparing...' : 'I Want to Apply'}
                  </button>
                </div>
              </div>

              <p className="mt-2 text-xs leading-relaxed text-slate-600">{job.description}</p>

              <div className="mt-2.5 rounded-lg border border-slate-200/80 bg-white/80 px-3 py-2 text-xs text-slate-700">
                <span className="font-semibold text-slate-900">Suitability Analysis: </span>
                {job.matchReason}
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                {job.matchedSkills.map((s) => (
                  <span
                    key={s}
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200/70"
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    {s}
                  </span>
                ))}
                {job.missingSkills.map((s) => (
                  <span
                    key={s}
                    className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 ring-1 ring-amber-200/70"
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
    </div>
  );
};
