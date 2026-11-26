'use client';

import React from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowUp, Square, Sparkles, Briefcase, Mail, TrendingUp, Wand2, Check,
  Loader2, AlertCircle, ChevronDown, Settings as SettingsIcon,
} from 'lucide-react';
import Link from 'next/link';
import { Button, Spinner } from '../ui';
import { useStore } from '../Store';
import { ArtifactView } from './Artifacts';
import type { Activity, Artifact, UiMessage, JobCardData } from './types';

const SUGGESTIONS = [
  { icon: Briefcase, label: 'Find my best jobs', text: 'Find the best-suited jobs for me across all my enabled platforms and rank them.' },
  { icon: Wand2, label: 'Apply to the top 3', text: 'Apply to the top 3 matches — tailor my CV for each and show me the reviews.' },
  { icon: Mail, label: 'Any replies?', text: 'Check my Gmail — did I get any mail from those job platforms? Update the pipeline.' },
  { icon: TrendingUp, label: 'My numbers', text: 'How many jobs have I applied to, and how many rejections, interviews and offers do I have?' },
];

let seq = 0;
const uid = () => `m${Date.now()}_${seq++}`;

export function Chat() {
  const { data, refresh, refreshJobs, refreshApplications, toast } = useStore();
  const params = useSearchParams();
  const router = useRouter();
  const [messages, setMessages] = React.useState<UiMessage[]>([]);
  const [input, setInput] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [conversationId, setConversationId] = React.useState<string>('');
  const [actionBusy, setActionBusy] = React.useState(false);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const bottomRef = React.useRef<HTMLDivElement>(null);
  const abortRef = React.useRef<AbortController | null>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const stickRef = React.useRef(true);

  /* ------------------------------ load conversation ------------------------ */
  const loadConversation = React.useCallback(async (cid: string) => {
    const res = await fetch(`/api/chat?conversationId=${cid}`, { cache: 'no-store' });
    const json = await res.json();
    setConversationId(cid);
    setMessages(
      (json.messages ?? []).map((m: { id: string; role: string; content: string; toolCalls?: { name: string; args: Record<string, unknown> }[] | null }) => ({
        id: m.id,
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.content,
        activity: (m.toolCalls ?? []).map((t) => ({ name: t.name, label: t.name.replace(/_/g, ' '), done: true, ok: true })),
        artifacts: [],
      })),
    );
  }, []);

  React.useEffect(() => {
    const cid = params.get('c');
    if (cid && cid !== conversationId) void loadConversation(cid);
    if (!cid && conversationId) { setConversationId(''); setMessages([]); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  React.useEffect(() => {
    const onNew = () => { setConversationId(''); setMessages([]); router.push('/'); };
    window.addEventListener('jober:new-chat', onNew);
    return () => window.removeEventListener('jober:new-chat', onNew);
  }, [router]);

  /* --------------------------------- autoscroll ---------------------------- */
  React.useEffect(() => {
    if (stickRef.current) bottomRef.current?.scrollIntoView({ behavior: messages.some((m) => m.streaming) ? 'auto' : 'smooth', block: 'end' });
  }, [messages]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  };

  /* --------------------------------- send ---------------------------------- */
  const send = React.useCallback(async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    setInput('');
    stickRef.current = true;
    setBusy(true);

    const userMsg: UiMessage = { id: uid(), role: 'user', content: trimmed, activity: [], artifacts: [] };
    const assistantId = uid();
    const assistantMsg: UiMessage = { id: assistantId, role: 'assistant', content: '', activity: [], artifacts: [], streaming: true, status: 'Starting' };
    setMessages((m) => [...m, userMsg, assistantMsg]);

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    const update = (fn: (m: UiMessage) => UiMessage) => {
      setMessages((prev) => prev.map((m) => (m.id === assistantId ? fn(m) : m)));
    };

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: trimmed, conversationId: conversationId || undefined }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) throw new Error(`Chat request failed (${res.status})`);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let sawToolData = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() ?? '';
        for (const part of parts) {
          const line = part.split('\n').find((l) => l.startsWith('data:'));
          if (!line) continue;
          let ev: any;
          try { ev = JSON.parse(line.slice(5).trim()); } catch { continue; }

          switch (ev.type) {
            case 'meta':
              setConversationId(ev.conversationId);
              if (!params.get('c')) router.replace(`/?c=${ev.conversationId}`, { scroll: false });
              break;
            case 'status':
              update((m) => ({ ...m, status: ev.label }));
              break;
            case 'tool':
              update((m) => ({
                ...m,
                activity: [...m.activity, { name: ev.name, label: ev.label, args: ev.args, done: false } as Activity],
              }));
              break;
            case 'tool-result':
              update((m) => {
                const activity = [...m.activity];
                for (let i = activity.length - 1; i >= 0; i--) {
                  if (activity[i].name === ev.name && !activity[i].done) {
                    activity[i] = { ...activity[i], done: true, ok: ev.ok, summary: ev.summary };
                    break;
                  }
                }
                return { ...m, activity };
              });
              break;
            case 'artifact':
              sawToolData = true;
              update((m) => ({ ...m, artifacts: [...m.artifacts, ev.artifact as Artifact] }));
              break;
            case 'delta':
              update((m) => ({ ...m, content: m.content + ev.value, status: undefined }));
              break;
            case 'error':
              update((m) => ({ ...m, error: ev.message }));
              break;
            case 'done':
              update((m) => ({ ...m, streaming: false, status: undefined }));
              break;
          }
        }
      }
      update((m) => ({ ...m, streaming: false, status: undefined }));
      if (sawToolData) {
        void refresh();
        void refreshJobs();
        void refreshApplications();
      }
    } catch (e) {
      const aborted = e instanceof DOMException && e.name === 'AbortError';
      update((m) => ({
        ...m,
        streaming: false,
        status: undefined,
        error: aborted ? undefined : e instanceof Error ? e.message : String(e),
        content: aborted && !m.content ? '_Stopped._' : m.content,
      }));
    } finally {
      setBusy(false);
      abortRef.current = null;
      textareaRef.current?.focus();
    }
  }, [busy, conversationId, params, router, refresh, refreshJobs, refreshApplications]);

  /* ------------------------------ card actions ----------------------------- */
  const applyToJob = React.useCallback((job: JobCardData) => {
    void send(`Apply to this job: ${job.company} — ${job.title} (id ${job.id}). Tailor my CV and show me the review first.`);
  }, [send]);

  const approve = React.useCallback(async (applicationId: string) => {
    setActionBusy(true);
    try {
      const res = await fetch(`/api/applications/${applicationId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'approve' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Approval failed');
      const link = json.reviewUrl;
      setMessages((m) => [
        ...m,
        {
          id: uid(), role: 'assistant', content: `Approved. Your prefilled application is ready for review.`,
          activity: [], artifacts: [{ kind: 'apply-links', links: [{ applicationId, jobTitle: json.application?.job?.title ?? 'Application', company: json.application?.job?.company ?? '', url: link, token: json.application?.autofillToken ?? '' }] }],
        },
      ]);
      if (json.automationNote) toast(json.automationNote);
      void refresh();
      void refreshApplications();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setActionBusy(false);
    }
  }, [refresh, refreshApplications, toast]);

  const improve = React.useCallback(async (cvId: string, instructions: string) => {
    setActionBusy(true);
    try {
      const res = await fetch(`/api/cv/${cvId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instructions }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Revision failed');
      setMessages((prev) => prev.map((m) => ({
        ...m,
        artifacts: m.artifacts.map((a) =>
          a.kind === 'cv-review' && a.cvId === cvId ? { ...a, markdown: json.cv.markdown, review: json.cv.review, score: json.cv.score ?? a.score } : a,
        ),
      })));
      toast(`CV revised — new score ${json.cv.score}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setActionBusy(false);
    }
  }, [toast]);

  /* --------------------------------- render -------------------------------- */
  const empty = messages.length === 0;
  const profileName = data?.activeProfile?.data.fullName?.split(' ')[0];

  return (
    <div className="flex h-full flex-col">
      <div ref={scrollRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto">
        {empty ? (
          <div className="mx-auto flex min-h-full max-w-3xl flex-col justify-center px-4 py-10">
            <div className="animate-fade-up text-center">
              <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-gold-sheen shadow-[0_8px_24px_-8px_rgba(184,145,42,.6)]">
                <Sparkles className="h-6 w-6 text-white" />
              </div>
              <h1 className="text-[27px] font-semibold tracking-[-0.02em] text-ink-900 sm:text-[32px]">
                {profileName ? `Let's find your next role, ${profileName}.` : 'Let’s find your next role.'}
              </h1>
              <p className="mx-auto mt-2.5 max-w-xl text-[14.5px] leading-relaxed text-ink-500">
                I search every platform you connect, rank the jobs against your profile, tailor your CV, prefill the employer's form and track every reply. You always press Submit.
              </p>
            </div>

            {!data?.aiReady && (
              <div className="mx-auto mt-6 w-full max-w-xl rounded-2xl border border-gold-200 bg-gold-50 px-4 py-3.5">
                <p className="flex items-center gap-2 text-[13.5px] font-semibold text-gold-900"><Sparkles className="h-4 w-4" />Add an AI provider to unlock full reasoning</p>
                <p className="mt-1 text-[12.5px] leading-relaxed text-gold-800">
                  Without a key Jober still searches, scores and prefills using its built-in rule engine. Add OpenAI, Claude, Gemini, Groq or a local model for real CV writing and email triage.
                </p>
                <Link href="/settings?tab=providers" className="btn-gold mt-2.5 px-3 py-1.5 text-[12.5px]"><SettingsIcon className="h-3.5 w-3.5" />Open providers</Link>
              </div>
            )}

            <div className="mx-auto mt-7 grid w-full max-w-2xl gap-2 sm:grid-cols-2">
              {SUGGESTIONS.map((s) => {
                const Icon = s.icon;
                return (
                  <button
                    key={s.label}
                    onClick={() => void send(s.text)}
                    className="group flex items-start gap-2.5 rounded-2xl border border-ink-200/80 bg-white p-3.5 text-left transition hover:border-gold-300 hover:shadow-card"
                  >
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gold-50 text-gold-700 transition group-hover:bg-gold-100"><Icon className="h-3.5 w-3.5" /></span>
                    <span className="min-w-0">
                      <span className="block text-[13.5px] font-medium text-ink-800">{s.label}</span>
                      <span className="mt-0.5 block text-[11.5px] leading-snug text-ink-400 line-clamp-2">{s.text}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            {data && data.counts.jobs > 0 && (
              <p className="mt-6 text-center text-[12px] text-ink-400">
                {data.counts.jobs} jobs and {data.counts.applications} applications already in your workspace ·{' '}
                <Link href="/jobs" className="link">browse them</Link>
              </p>
            )}
          </div>
        ) : (
          <div className="mx-auto max-w-3xl px-4 py-6">
            {messages.map((m) => (
              <MessageRow key={m.id} message={m} onApplyJob={applyToJob} onApprove={approve} onImprove={improve} busy={actionBusy} />
            ))}
            <div ref={bottomRef} className="h-2" />
          </div>
        )}
      </div>

      {/* composer */}
      <div className="shrink-0 border-t border-ink-200/60 bg-white/95 px-4 pb-4 pt-3 backdrop-blur">
        <div className="mx-auto max-w-3xl">
          <div className="mb-2 flex flex-wrap gap-1.5">
            {['Find jobs', 'Apply to all matches', 'Check my mail', 'Sync Notion', 'My pipeline'].map((q) => (
              <button
                key={q}
                disabled={busy}
                onClick={() => void send(q)}
                className="chip border-ink-200 bg-white text-ink-600 transition hover:border-gold-300 hover:bg-gold-50 hover:text-gold-800 disabled:opacity-50"
              >
                {q}
              </button>
            ))}
          </div>
          <div className="flex items-end gap-2 rounded-3xl border border-ink-200 bg-white p-2 shadow-card transition focus-within:border-gold-400 focus-within:ring-4 focus-within:ring-gold-100/70">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(200, e.target.scrollHeight)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(input); }
              }}
              rows={1}
              placeholder="Tell Jober what to do — e.g. “find remote Node.js jobs in Europe and apply to the best 3”"
              className="max-h-[200px] min-h-[40px] flex-1 resize-none bg-transparent px-2.5 py-2 text-[14.5px] leading-relaxed text-ink-800 outline-none placeholder:text-ink-400"
            />
            {busy ? (
              <Button variant="quiet" className="h-10 w-10 rounded-2xl p-0" onClick={() => abortRef.current?.abort()} title="Stop">
                <Square className="h-3.5 w-3.5 fill-current" />
              </Button>
            ) : (
              <Button variant="gold" className="h-10 w-10 rounded-2xl p-0" disabled={!input.trim()} onClick={() => void send(input)} title="Send">
                <ArrowUp className="h-4.5 w-4.5" />
              </Button>
            )}
          </div>
          <p className="mt-2 text-center text-[11px] text-ink-400">
            Jober never submits an application without you. Enter to send · Shift+Enter for a new line.
          </p>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------- message row ------------------------------- */

function MessageRow({
  message, onApplyJob, onApprove, onImprove, busy,
}: {
  message: UiMessage;
  onApplyJob: (job: JobCardData) => void;
  onApprove: (id: string) => void;
  onImprove: (cvId: string, instructions: string) => void;
  busy: boolean;
}) {
  if (message.role === 'user') {
    return (
      <div className="mb-6 flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-md border border-gold-200 bg-gold-50 px-4 py-2.5">
          <p className="whitespace-pre-wrap text-[14.5px] leading-relaxed text-ink-800">{message.content}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="mb-7 flex gap-3">
      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gold-sheen text-[12px] font-bold text-white">J</div>
      <div className="min-w-0 flex-1">
        {message.activity.length > 0 && <ActivityStrip activity={message.activity} />}
        {message.status && (
          <p className="mb-2 flex items-center gap-2 text-[12.5px] text-ink-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-gold-600" />{message.status}…
          </p>
        )}
        {message.content && (
          <div className={`md ${message.streaming ? 'caret' : ''}`}>
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown>
          </div>
        )}
        {message.artifacts.map((a, i) => (
          <ArtifactView key={i} artifact={a} onApplyJob={onApplyJob} onApprove={onApprove} onImprove={onImprove} busy={busy} />
        ))}
        {message.error && (
          <div className="mt-2 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] text-red-800">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 flex-1">{message.error}</span>
          </div>
        )}
      </div>
    </div>
  );
}

function ActivityStrip({ activity }: { activity: Activity[] }) {
  const [open, setOpen] = React.useState(false);
  const running = activity.filter((a) => !a.done).length;
  return (
    <div className="mb-2.5 overflow-hidden rounded-xl border border-ink-200/70 bg-ink-50/50">
      <button onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-2 px-3 py-2 text-left">
        {running > 0 ? <Loader2 className="h-3.5 w-3.5 animate-spin text-gold-600" /> : <Check className="h-3.5 w-3.5 text-emerald-600" />}
        <span className="flex-1 text-[12.5px] font-medium text-ink-700">
          {running > 0 ? activity.find((a) => !a.done)?.label : `${activity.length} step${activity.length > 1 ? 's' : ''} completed`}
        </span>
        <ChevronDown className={`h-3.5 w-3.5 text-ink-400 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="space-y-1.5 border-t border-ink-200/70 px-3 py-2">
          {activity.map((a, i) => (
            <div key={i} className="flex items-start gap-2 text-[11.5px]">
              {a.done ? (
                a.ok === false ? <AlertCircle className="mt-0.5 h-3 w-3 shrink-0 text-red-500" /> : <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" />
              ) : (
                <Loader2 className="mt-0.5 h-3 w-3 shrink-0 animate-spin text-gold-600" />
              )}
              <span className="w-44 shrink-0 truncate font-medium text-ink-700">{a.label}</span>
              <span className="min-w-0 flex-1 text-ink-500">{a.summary ?? (a.done ? '' : 'running…')}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
