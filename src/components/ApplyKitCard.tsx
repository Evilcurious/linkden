import React, { useState } from 'react';
import {
  Check,
  ClipboardCopy,
  Copy,
  ExternalLink,
  Lightbulb,
  FileText,
  FileSpreadsheet,
  FileJson,
} from 'lucide-react';
import { ApplyKit } from '../../shared/types';

interface ApplyKitCardProps {
  applyKit: ApplyKit;
  onDownload?: (format: 'excel' | 'word' | 'json') => void;
}

const CATEGORY_LABELS: Record<string, string> = {
  contact: 'Contact & Profile Links',
  pitch: 'Headline, Summary & Cover Letter',
  experience: 'Tailored Experience Highlights',
  screening: 'Application Screening Questions',
};

export const ApplyKitCard: React.FC<ApplyKitCardProps> = ({ applyKit, onDownload }) => {
  const [copiedFieldId, setCopiedFieldId] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);

  const copyText = (id: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedFieldId(id);
    setTimeout(() => setCopiedFieldId(null), 1600);
  };

  const handleCopyAll = () => {
    const text = applyKit.fields
      .map((f) => `=== ${f.label} ===\n${f.value}`)
      .join('\n\n');
    navigator.clipboard.writeText(text);
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 1800);
  };

  const categories = ['contact', 'pitch', 'experience', 'screening'] as const;

  return (
    <div className="overflow-hidden rounded-xl border border-indigo-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-100 bg-indigo-50/70 px-4 py-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2 py-0.5 text-xs font-semibold text-white">
              <ClipboardCopy className="h-3 w-3" />
              Apply Page Copy-Paste Kit
            </span>
            <span className="text-sm font-bold text-slate-900">
              {applyKit.jobTitle} · {applyKit.company}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            Click Copy on any field below and paste directly into the job application form.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleCopyAll}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
          >
            {copiedAll ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedAll ? 'Copied All!' : 'Copy All Fields'}
          </button>

          {applyKit.applyUrl && (
            <a
              href={applyKit.applyUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open Apply Page
            </a>
          )}

          {onDownload && (
            <>
              <button
                type="button"
                onClick={() => onDownload('word')}
                className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-2 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50"
              >
                <FileText className="h-3.5 w-3.5" />
                .docx
              </button>
              <button
                type="button"
                onClick={() => onDownload('excel')}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                .xlsx
              </button>
              <button
                type="button"
                onClick={() => onDownload('json')}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-white px-2 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-50"
              >
                <FileJson className="h-3.5 w-3.5" />
                .json
              </button>
            </>
          )}
        </div>
      </div>

      <div className="space-y-5 p-4">
        {categories.map((cat) => {
          const items = applyKit.fields.filter((f) => f.category === cat);
          if (items.length === 0) return null;

          return (
            <div key={cat}>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                {CATEGORY_LABELS[cat]}
              </h4>
              <div className={cat === 'contact' ? 'grid gap-2.5 sm:grid-cols-2' : 'space-y-2.5'}>
                {items.map((field) => {
                  const isCopied = copiedFieldId === field.id;
                  const isLong = field.value.length > 90 || field.value.includes('\n');

                  return (
                    <div
                      key={field.id}
                      className="group rounded-lg border border-slate-200 bg-slate-50/60 p-3 transition hover:border-indigo-200 hover:bg-white"
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-700">{field.label}</span>
                        <button
                          type="button"
                          onClick={() => copyText(field.id, field.value)}
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                            isCopied
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-indigo-50 hover:text-indigo-700 hover:ring-indigo-200'
                          }`}
                        >
                          {isCopied ? (
                            <>
                              <Check className="h-3 w-3" />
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
                      {isLong ? (
                        <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-800">
                          {field.value}
                        </pre>
                      ) : (
                        <div className="truncate text-xs font-medium text-slate-900" title={field.value}>
                          {field.value}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}

        {applyKit.tips.length > 0 && (
          <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
              <Lightbulb className="h-3.5 w-3.5 text-amber-600" />
              Quick Application Tips
            </div>
            <ul className="mt-1.5 space-y-1 text-xs text-amber-900/90">
              {applyKit.tips.map((tip, i) => (
                <li key={i}>• {tip}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
};
