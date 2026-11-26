'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ExternalLink, Check, Bookmark, MousePointerClick,
  ShieldCheck, AlertTriangle, Send, ArrowLeft, Download, ChevronDown,
} from 'lucide-react';
import { Badge, Button, Card, CopyButton, Spinner, Callout } from '@/components/ui';
import { bookmarkletFor } from '@/lib/autofill';
import type { AutofillPayload } from '@/lib/autofill';

export default function ApplyReviewPage() {
  const params = useParams<{ token: string }>();
  const token = params.token;
  const [payload, setPayload] = React.useState<AutofillPayload | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<'fields' | 'cv' | 'letter'>('fields');
  const [marked, setMarked] = React.useState(false);
  const [marking, setMarking] = React.useState(false);
  const [showHelp, setShowHelp] = React.useState(false);
  const [origin, setOrigin] = React.useState('');

  React.useEffect(() => {
    setOrigin(window.location.origin);
    void fetch(`/api/autofill/${token}/payload`, { cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `Link not found (${r.status})`);
        return r.json();
      })
      .then(setPayload)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [token]);

  const bookmarklet = origin ? bookmarkletFor(`${origin}/api/autofill/${token}/payload`) : '';
  const lowConfidence = payload?.fields.filter((f) => f.confidence < 0.6 && f.value) ?? [];

  if (error) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-gold-soft px-4">
        <Card className="max-w-md p-6 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-red-50 text-red-600"><AlertTriangle className="h-5 w-5" /></div>
          <p className="text-[16px] font-semibold text-ink-900">This review link isn’t available</p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink-500">{error}</p>
          <a href="/" className="btn-gold mt-4"><ArrowLeft className="h-4 w-4" />Back to Jober</a>
        </Card>
      </div>
    );
  }

  if (!payload) {
    return <div className="flex min-h-[100dvh] items-center justify-center bg-gold-soft"><Spinner className="h-6 w-6" /></div>;
  }

  const markApplied = async () => {
    setMarking(true);
    try {
      await fetch(`/api/applications/${payload.applicationId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'applied', submittedVia: 'review-page' }),
      });
      setMarked(true);
    } finally {
      setMarking(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-gold-soft">
      {/* header */}
      <header className="sticky top-0 z-20 border-b border-gold-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-4 py-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-gold-sheen text-[15px] font-bold text-white">J</div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14.5px] font-semibold text-ink-900">{payload.job.title}</p>
            <p className="truncate text-[12px] text-ink-500">{payload.job.company}{payload.job.location ? ` · ${payload.job.location}` : ''}{payload.job.platform ? ` · via ${payload.job.platform}` : ''}</p>
          </div>
          <a href={payload.job.applyUrl} target="_blank" rel="noreferrer" className="btn-gold shrink-0"><ExternalLink className="h-4 w-4" />Open application form</a>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6">
        {/* step banner */}
        <Card className="mb-4 border-gold-300 p-4">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gold-sheen text-white"><ShieldCheck className="h-4 w-4" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold text-ink-900">Review, then submit it yourself</p>
              <p className="mt-1 text-[13px] leading-relaxed text-ink-600">
                Jober has prepared every answer below. Open the employer's form, run the autofill, check the highlighted fields, attach your CV — then press their Submit button. Jober never submits on your behalf.
              </p>
            </div>
          </div>
          <ol className="mt-3 grid gap-2 sm:grid-cols-4">
            {[
              ['1', 'Open the form', 'Use the gold button above.'],
              ['2', 'Run autofill', 'Click the Jober bookmarklet or extension.'],
              ['3', 'Check the fields', `${lowConfidence.length} need${lowConfidence.length === 1 ? 's' : ''} a closer look.`],
              ['4', 'Attach CV & submit', 'Then mark it applied below.'],
            ].map(([n, title, sub]) => (
              <li key={n} className="rounded-xl border border-gold-200 bg-gold-50 px-3 py-2">
                <span className="text-[11px] font-bold text-gold-600">STEP {n}</span>
                <p className="text-[12.5px] font-semibold text-ink-800">{title}</p>
                <p className="text-[11.5px] leading-snug text-ink-500">{sub}</p>
              </li>
            ))}
          </ol>
        </Card>

        <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
          <div className="min-w-0 space-y-4">
            {/* tabs */}
            <Card className="overflow-hidden">
              <div className="flex gap-1 border-b border-ink-200/70 px-3 pt-2">
                {([['fields', `Answers (${payload.fields.filter((f) => f.value).length})`], ['cv', 'CV'], ['letter', 'Cover letter']] as const).map(([k, label]) => (
                  <button key={k} onClick={() => setTab(k)} className={`px-3 py-2 text-[12.5px] font-medium transition ${tab === k ? 'border-b-2 border-gold-500 text-gold-800' : 'text-ink-500 hover:text-ink-800'}`}>{label}</button>
                ))}
              </div>

              {tab === 'fields' && (
                <div className="divide-y divide-ink-200/60">
                  {payload.fields.filter((f) => f.value).map((f) => (
                    <div key={f.key} className={`px-4 py-3 ${f.confidence < 0.6 ? 'bg-amber-50/50' : ''}`}>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="min-w-0 flex-1 text-[12.5px] font-semibold text-ink-700">{f.question}</p>
                        {f.confidence < 0.6 && <Badge tone="amber"><AlertTriangle className="h-3 w-3" />check this</Badge>}
                        <CopyButton text={f.value} label="Copy" />
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-ink-800">{f.value}</p>
                    </div>
                  ))}
                  {payload.fields.filter((f) => !f.value).length > 0 && (
                    <div className="px-4 py-3">
                      <p className="text-[12px] font-semibold text-amber-800">Fill these manually — Jober won't guess:</p>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {payload.fields.filter((f) => !f.value).map((f) => <Badge key={f.key} tone="amber">{f.question}</Badge>)}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {tab === 'cv' && (
                <div className="p-4">
                  <div className="mb-3 flex flex-wrap gap-1.5">
                    {payload.cv.downloadUrl && <a href={payload.cv.downloadUrl} target="_blank" rel="noreferrer" className="btn-gold px-2.5 py-1.5 text-[12.5px] rounded-lg gap-1.5"><Download className="h-3.5 w-3.5" />Open printable / Save as PDF</a>}
                    {payload.cv.downloadUrl && <a href={`${payload.cv.downloadUrl}?format=md`} className="btn-quiet px-2.5 py-1.5 text-[12.5px] rounded-lg">Markdown</a>}
                    <CopyButton text={payload.cv.markdown} label="Copy text" />
                  </div>
                  <Callout tone="gold">Save it as <b>{payload.cv.fileName}</b> — a clean, ATS-safe filename. Upload the PDF unless the form asks for .docx.</Callout>
                  <div className="md mt-3 rounded-xl border border-ink-200/70 bg-white px-4 py-3"><ReactMarkdown remarkPlugins={[remarkGfm]}>{payload.cv.markdown}</ReactMarkdown></div>
                </div>
              )}

              {tab === 'letter' && (
                <div className="p-4">
                  <div className="mb-2"><CopyButton text={payload.coverLetter} label="Copy cover letter" /></div>
                  <div className="whitespace-pre-wrap rounded-xl border border-ink-200/70 bg-white px-4 py-3 text-[13px] leading-relaxed text-ink-700">{payload.coverLetter || 'No cover letter generated for this application.'}</div>
                </div>
              )}
            </Card>

            {/* submission */}
            <Card className="p-4">
              <p className="text-[14px] font-semibold text-ink-900">Finished submitting?</p>
              <p className="mt-0.5 text-[12.5px] text-ink-500">Tell Jober so it starts watching Gmail for {payload.job.company}'s reply.</p>
              {marked ? (
                <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-[13px] text-emerald-800">
                  <Check className="h-4 w-4" />Marked as applied. Jober will track the reply.
                </div>
              ) : (
                <Button variant="gold" className="mt-3" icon={<Send className="h-4 w-4" />} loading={marking} onClick={() => void markApplied()}>I submitted this application</Button>
              )}
            </Card>
          </div>

          {/* sidebar: autofill tools */}
          <div className="space-y-4">
            <Card className="border-gold-300 p-4">
              <div className="flex items-center gap-2">
                <MousePointerClick className="h-4 w-4 text-gold-700" />
                <p className="text-[13.5px] font-semibold text-ink-900">One-click autofill</p>
              </div>
              <p className="mt-1.5 text-[12px] leading-relaxed text-ink-500">
                Drag this gold button to your bookmarks bar. Then open the employer's form and click it — every field below gets filled in your own browser.
              </p>
              {bookmarklet && (
                <a
                  href={bookmarklet}
                  onClick={(e) => { e.preventDefault(); setShowHelp(true); }}
                  className="mt-3 flex cursor-grab items-center justify-center gap-2 rounded-xl bg-gold-sheen px-3 py-2.5 text-[13px] font-semibold text-white shadow-gold active:cursor-grabbing"
                  title="Drag me to your bookmarks bar"
                >
                  <Bookmark className="h-4 w-4" />Jober Autofill
                </a>
              )}
              <p className="mt-2 text-[11px] leading-snug text-ink-400">Drag, don't click. Show your bookmarks bar with Ctrl/Cmd+Shift+B.</p>
              <button onClick={() => setShowHelp((v) => !v)} className="mt-2 flex w-full items-center gap-1 text-[11.5px] text-gold-700">
                <ChevronDown className={`h-3 w-3 transition ${showHelp ? 'rotate-180' : ''}`} />Other ways to autofill
              </button>
              {showHelp && (
                <div className="mt-2 space-y-2 border-t border-ink-200/70 pt-2">
                  <div>
                    <p className="text-[12px] font-semibold text-ink-700">Chrome extension</p>
                    <p className="text-[11.5px] leading-snug text-ink-500">Load the <code className="rounded bg-ink-100 px-1">extension/</code> folder from the Jober repo via <code className="rounded bg-ink-100 px-1">chrome://extensions</code> → Load unpacked. Paste this link into its popup.</p>
                    <CopyButton text={`${origin}/apply/${token}`} label="Copy this link" />
                  </div>
                  <div>
                    <p className="text-[12px] font-semibold text-ink-700">Console snippet</p>
                    <p className="text-[11.5px] leading-snug text-ink-500">Paste into DevTools console on the form page.</p>
                    <CopyButton text={decodeURIComponent(bookmarklet.replace(/^javascript:/, ''))} label="Copy snippet" />
                  </div>
                  <div>
                    <p className="text-[12px] font-semibold text-ink-700">Manual</p>
                    <p className="text-[11.5px] leading-snug text-ink-500">Use the Copy button next to each answer.</p>
                  </div>
                </div>
              )}
            </Card>

            <Card className="p-4">
              <p className="text-[13.5px] font-semibold text-ink-900">Application summary</p>
              <dl className="mt-2 space-y-1.5 text-[12px]">
                <div className="flex justify-between gap-2"><dt className="text-ink-500">Candidate</dt><dd className="truncate font-medium text-ink-800">{payload.candidate.name || '—'}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-ink-500">Email</dt><dd className="truncate font-medium text-ink-800">{payload.candidate.email || '—'}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-ink-500">Answers ready</dt><dd className="font-medium text-ink-800">{payload.fields.filter((f) => f.value).length}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-ink-500">Need review</dt><dd className="font-medium text-amber-700">{lowConfidence.length}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-ink-500">Prepared</dt><dd className="font-medium text-ink-800">{new Date(payload.generatedAt).toLocaleDateString()}</dd></div>
              </dl>
              <a href="/" className="btn-quiet mt-3 w-full"><ArrowLeft className="h-3.5 w-3.5" />Back to Jober</a>
            </Card>

            <Callout tone="ink" title="Why you press Submit">
              Employers' terms almost always require a human to confirm the application, and a wrong auto-submission is costly. Jober does the typing; you keep the final click.
            </Callout>
          </div>
        </div>
      </main>
    </div>
  );
}
