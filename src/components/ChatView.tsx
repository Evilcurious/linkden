import React, { useEffect, useRef, useState } from 'react';
import {
  Send,
  Sparkles,
  Zap,
  UserCheck,
  Loader2,
  Bot,
  User,
  BrainCircuit,
  Compass,
  ShieldCheck,
  Copy,
  Check,
  Globe,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import {
  AIMode,
  AIProviderProfile,
  AutoPromptPreset,
  CandidatePreset,
  ChatMessage,
  MatchedJob,
  SearchScope,
} from '../../shared/types';
import { MarkdownLite } from './MarkdownLite';
import { CVCard } from './CVCard';
import { JobResultsCard } from './JobResultsCard';
import { ApplyKitCard } from './ApplyKitCard';

export function formatCandidatePresetBlock(preset: CandidatePreset): string {
  return [
    `- Name: ${preset.fullName}`,
    `- Target Role: ${preset.targetRole}`,
    `- Location / Work Preference: ${preset.location} (${preset.workPreference})`,
    `- Years of Experience: ${preset.yearsOfExperience}`,
    `- Key Skills: ${preset.skills.join(', ')}`,
    `- Work Experience:\n${preset.experience}`,
    `- Education & Certifications: ${preset.education}${preset.certifications ? ` | ${preset.certifications}` : ''}`,
    `- Extra Notes / Salary Expectation: ${preset.salaryExpectation}. ${preset.customNotes}`,
  ].join('\n');
}

interface ChatViewProps {
  chatTitle: string;
  messages: ChatMessage[];
  seenJobsCount: number;
  autoPrompts: AutoPromptPreset[];
  activePreset: CandidatePreset | null;
  aiProviders: AIProviderProfile[];
  activeAiProviderId: string;
  aiMode: AIMode;
  searchScope: SearchScope;
  sending: boolean;
  applyingJobId: string | null;
  draftText?: string | null;
  onDraftConsumed?: () => void;
  onChangeAiProvider: (providerId: string) => void;
  onChangeAiMode: (mode: AIMode) => void;
  onChangeSearchScope: (scope: SearchScope) => void;
  onSendMessage: (text: string) => void;
  onApplyJob: (job: MatchedJob) => void;
  onDownload: (format: 'excel' | 'word' | 'json') => void;
  onGoToSettings: () => void;
}

const MODE_OPTIONS: Array<{
  id: AIMode;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: 'standard', label: 'Standard', icon: <BrainCircuit className="h-3.5 w-3.5" /> },
  { id: 'ai-research', label: 'AI Research', icon: <Compass className="h-3.5 w-3.5" /> },
  { id: 'ats-coach', label: 'ATS Coach', icon: <ShieldCheck className="h-3.5 w-3.5" /> },
];

export const ChatView: React.FC<ChatViewProps> = ({
  chatTitle,
  messages,
  seenJobsCount,
  autoPrompts,
  activePreset,
  aiProviders,
  activeAiProviderId,
  aiMode,
  searchScope,
  sending,
  applyingJobId,
  draftText,
  onDraftConsumed,
  onChangeAiProvider,
  onChangeAiMode,
  onChangeSearchScope,
  onSendMessage,
  onApplyJob,
  onDownload,
  onGoToSettings,
}) => {
  const [input, setInput] = useState('');
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (draftText) {
      setInput(draftText);
      onDraftConsumed?.();
      setTimeout(() => textareaRef.current?.focus(), 40);
    }
  }, [draftText, onDraftConsumed]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!input.trim() || sending) return;
    onSendMessage(input.trim());
    setInput('');
  };

  const handleCopyMessage = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedMsgId(id);
    setTimeout(() => setCopiedMsgId(null), 1600);
  };

  const insertAutoPrompt = (template: string, autoSend = false) => {
    let filled = template;
    if (activePreset && filled.includes('- Name:')) {
      filled = filled
        .replace('- Name: ', `- Name: ${activePreset.fullName}`)
        .replace('- Target Role: ', `- Target Role: ${activePreset.targetRole}`)
        .replace(
          '- Location / Work Preference: ',
          `- Location / Work Preference: ${activePreset.location} (${activePreset.workPreference})`,
        )
        .replace('- Years of Experience: ', `- Years of Experience: ${activePreset.yearsOfExperience}`)
        .replace('- Key Skills: ', `- Key Skills: ${activePreset.skills.join(', ')}`)
        .replace('- Work Experience: ', `- Work Experience:\n${activePreset.experience}`)
        .replace(
          '- Education & Certifications: ',
          `- Education & Certifications: ${activePreset.education}${activePreset.certifications ? ` | ${activePreset.certifications}` : ''}`,
        )
        .replace(
          '- Extra Notes / Salary Expectation: ',
          `- Extra Notes / Salary Expectation: ${activePreset.salaryExpectation}. ${activePreset.customNotes}`,
        );
    }

    if (autoSend) {
      onSendMessage(filled);
      return;
    }

    setInput(filled);
    setTimeout(() => {
      textareaRef.current?.focus();
    }, 30);
  };

  const fillFromPreset = () => {
    if (!activePreset) {
      onGoToSettings();
      return;
    }
    const jobsPreset = autoPrompts.find((p) => p.id === 'jobs') || autoPrompts[0];
    if (jobsPreset) {
      insertAutoPrompt(jobsPreset.promptTemplate);
    }
  };

  const handleFindMoreUniqueJobs = () => {
    if (sending) return;
    onSendMessage(
      'Find more unique, non-repeated worldwide jobs across all enabled platforms and countries for my current CV, excluding everything already shown in this chat.',
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-slate-50">
      {/* Compact Sticky Thread Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-white/95 px-5 py-2.5 backdrop-blur">
        <div className="flex min-w-0 items-center gap-2.5">
          <h2 className="truncate text-sm font-bold text-slate-900">{chatTitle}</h2>
          {seenJobsCount > 0 && (
            <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
              {seenJobsCount} unique job{seenJobsCount === 1 ? '' : 's'} tracked (no repeats)
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChangeSearchScope('worldwide')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
              searchScope === 'worldwide'
                ? 'bg-indigo-600 text-white shadow-2xs'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            Worldwide (All Countries)
          </button>
          <button
            type="button"
            onClick={() => onChangeSearchScope('local')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
              searchScope === 'local'
                ? 'bg-indigo-600 text-white shadow-2xs'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <MapPin className="h-3.5 w-3.5" />
            Candidate Location
          </button>
        </div>
      </div>

      {/* Scrollable ChatGPT-Style Reply Stream */}
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        <div className="mx-auto max-w-4xl space-y-6">
          {messages.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-7 shadow-xs sm:p-9">
              <div className="mx-auto max-w-2xl text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-md">
                  <Sparkles className="h-6 w-6" />
                </div>
                <h2 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
                  Worldwide AI CV & Job Search Studio
                </h2>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  Search all platforms worldwide across all countries —{' '}
                  <span className="font-semibold text-slate-800">
                    Rozee.pk, Indeed, LinkedIn, Mustakbil, Remotive, Arbeitnow, RemoteOK, The Muse, Himalayas & Jobicy
                  </span>{' '}
                  — with automatic duplicate prevention so you never get repeated jobs.
                </p>

                <div className="mt-6 grid gap-3 text-left sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => {
                      const jobsPreset = autoPrompts.find((p) => p.id === 'jobs');
                      if (jobsPreset) insertAutoPrompt(jobsPreset.promptTemplate);
                    }}
                    className="group rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4 transition hover:border-indigo-300 hover:bg-indigo-50"
                  >
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-indigo-700">
                      <Zap className="h-3.5 w-3.5" />
                      Full Workflow
                    </div>
                    <div className="mt-1 text-sm font-bold text-slate-900">
                      Build CV + Find Best Worldwide Jobs
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      Auto-fills prompt with your active preset, ranks global matches & prepares Word/Excel/JSON.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={fillFromPreset}
                    className="group rounded-2xl border border-slate-200 bg-slate-50/70 p-4 transition hover:border-indigo-200 hover:bg-white"
                  >
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-emerald-700">
                      <UserCheck className="h-3.5 w-3.5" />
                      Active Candidate Preset
                    </div>
                    <div className="mt-1 text-sm font-bold text-slate-900">
                      {activePreset ? `Use "${activePreset.presetName}"` : 'Configure Candidate Preset'}
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      {activePreset
                        ? `${activePreset.fullName} · ${activePreset.targetRole} (${activePreset.location})`
                        : 'Save reusable CV details in Settings to auto-fill any chat in one click.'}
                    </p>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) =>
              msg.role === 'user' ? (
                <div key={msg.id} className="flex justify-end">
                  <div className="flex max-w-[85%] items-start gap-3">
                    <div className="rounded-2xl rounded-tr-sm bg-slate-900 px-4.5 py-3.5 text-sm text-white shadow-sm">
                      <div className="whitespace-pre-wrap text-[14.5px] leading-relaxed">
                        {msg.content}
                      </div>
                      <div className="mt-1.5 flex items-center justify-end gap-2 text-[11px] text-slate-400">
                        <span>
                          {new Date(msg.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </div>
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-200 text-slate-700">
                      <User className="h-4 w-4" />
                    </div>
                  </div>
                </div>
              ) : (
                <div key={msg.id} className="flex items-start gap-3.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm">
                    <Bot className="h-4.5 w-4.5" />
                  </div>

                  <div className="min-w-0 flex-1 space-y-4">
                    {/* Reply Card */}
                    <div className="group rounded-2xl rounded-tl-sm border border-slate-200/90 bg-white px-5 py-4 shadow-xs">
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                          <span className="font-bold text-slate-800">LinkDen AI</span>
                          {msg.providerName && (
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                              {msg.providerName}
                            </span>
                          )}
                          {msg.aiMode && (
                            <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">
                              {msg.aiMode === 'ai-research'
                                ? 'AI Research'
                                : msg.aiMode === 'ats-coach'
                                  ? 'ATS Coach'
                                  : 'Standard'}
                            </span>
                          )}
                          <span>
                            ·{' '}
                            {new Date(msg.timestamp).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {(msg.jobs || msg.searchMeta?.researchBrief) && (
                            <button
                              type="button"
                              onClick={handleFindMoreUniqueJobs}
                              disabled={sending}
                              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
                            >
                              <RefreshCw className="h-3 w-3" />
                              Find More Unique Jobs
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleCopyMessage(msg.id, msg.content)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100"
                          >
                            {copiedMsgId === msg.id ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-600" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                Copy Reply
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      <MarkdownLite content={msg.content} />
                    </div>

                    {msg.cv && <CVCard cv={msg.cv} onDownload={onDownload} />}

                    {(msg.jobs || msg.searchMeta?.researchBrief) && (
                      <JobResultsCard
                        jobs={msg.jobs || []}
                        bestJobId={msg.bestJobId}
                        searchMeta={msg.searchMeta}
                        applyingJobId={applyingJobId}
                        onApply={onApplyJob}
                        onDownload={onDownload}
                        onFindMoreUniqueJobs={handleFindMoreUniqueJobs}
                      />
                    )}

                    {msg.applyKit && (
                      <ApplyKitCard applyKit={msg.applyKit} onDownload={onDownload} />
                    )}
                  </div>
                </div>
              ),
            )
          )}

          {sending && (
            <div className="flex items-start gap-3.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm">
                <Loader2 className="h-4.5 w-4.5 animate-spin" />
              </div>
              <div className="rounded-2xl rounded-tl-sm border border-indigo-100 bg-white px-5 py-4 text-sm text-slate-700 shadow-xs">
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <span>Searching worldwide job platforms & ranking unique matches...</span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Querying Rozee.pk, Indeed, Mustakbil, Remotive, Arbeitnow, RemoteOK, The Muse, Himalayas, Jobicy & configured APIs — skipping previously shown jobs.
                </p>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Elevated ChatGPT-Style Typing Section */}
      <div className="border-t border-slate-200/90 bg-white px-4 pb-4 pt-3 sm:px-6">
        <div className="mx-auto max-w-4xl space-y-2.5">
          {/* Quick Controls Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {autoPrompts.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  title={preset.description}
                  onClick={() =>
                    insertAutoPrompt(
                      preset.promptTemplate,
                      preset.id === 'more-unique-jobs',
                    )
                  }
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                    preset.id === 'jobs'
                      ? 'bg-indigo-600 text-white shadow-2xs hover:bg-indigo-700'
                      : preset.id === 'more-unique-jobs'
                        ? 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/60 hover:text-indigo-700'
                  }`}
                >
                  {preset.id === 'jobs' && <Zap className="h-3 w-3" />}
                  {preset.label}
                </button>
              ))}

              <button
                type="button"
                onClick={fillFromPreset}
                className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
              >
                <UserCheck className="h-3 w-3" />
                {activePreset ? `Preset: ${activePreset.presetName}` : 'Add Preset'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <select
                value={activeAiProviderId}
                onChange={(e) => onChangeAiProvider(e.target.value)}
                title="Switch Active AI Provider"
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 outline-none focus:border-indigo-400"
              >
                {aiProviders.map((p) => (
                  <option key={p.id} value={p.id}>
                    AI: {p.name}
                  </option>
                ))}
              </select>

              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                {MODE_OPTIONS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeAiMode(m.id)}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                      aiMode === m.id
                        ? 'bg-indigo-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {m.icon}
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Floating Composer Box */}
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-slate-300 bg-white shadow-sm transition focus-within:border-indigo-500 focus-within:ring-4 focus-within:ring-indigo-100/80"
          >
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              rows={4}
              placeholder="Paste your CV details, target role (e.g. Sales Manager, Full-Stack Engineer), or ask for worldwide jobs across all countries..."
              className="w-full min-h-[116px] max-h-[280px] resize-y rounded-t-2xl bg-transparent px-4.5 pt-3.5 pb-2 text-[15px] leading-relaxed text-slate-900 outline-none placeholder:text-slate-400"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-3.5 py-2.5">
              <div className="flex items-center gap-3 text-[11.5px] text-slate-400">
                <span>Enter to send · Shift+Enter for new line</span>
                {input.length > 0 && (
                  <span className="font-medium text-slate-500">
                    {input.length} chars
                  </span>
                )}
              </div>

              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {sending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Searching...
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    Send
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
