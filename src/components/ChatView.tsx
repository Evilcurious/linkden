import React, { useEffect, useRef } from 'react';
import {
  Bot,
  Briefcase,
  Compass,
  Loader2,
  Send,
  Sparkles,
  Trash2,
  User,
  UserPlus,
  Wand2,
  Settings as SettingsIcon,
} from 'lucide-react';
import {
  AIMode,
  AppSettings,
  AutoPromptPreset,
  CandidatePreset,
  ChatMessage,
  MatchedJob,
} from '../../shared/types';
import { MarkdownLite } from './MarkdownLite';
import { CVCard } from './CVCard';
import { JobResultsCard } from './JobResultsCard';
import { ApplyKitCard } from './ApplyKitCard';

interface ChatViewProps {
  messages: ChatMessage[];
  settings: AppSettings;
  aiMode: AIMode;
  onChangeAiMode: (mode: AIMode) => void;
  onSelectAiProvider: (providerId: string) => void;
  inputValue: string;
  onInputChange: (val: string) => void;
  onSendMessage: (overrideText?: string) => void;
  onSelectActivePreset: (presetId: string) => void;
  onApplyJob: (job: MatchedJob) => void;
  onDownload: (format: 'excel' | 'word' | 'json') => void;
  onClearChat: () => void;
  onOpenSettings: () => void;
  isSending: boolean;
  applyingJobId: string | null;
}

export function formatCandidatePresetBlock(preset: CandidatePreset): string {
  return [
    `- Name: ${preset.fullName}`,
    `- Email: ${preset.email} | Phone: ${preset.phone}`,
    `- Target Role: ${preset.targetRole}`,
    `- Location / Work Preference: ${preset.location} (${preset.workPreference})`,
    `- Years of Experience: ${preset.yearsOfExperience} (${preset.experienceLevel})`,
    `- Key Skills: ${preset.skills.join(', ')}`,
    `- Summary: ${preset.summary}`,
    `- Work Experience:\n${preset.experience}`,
    `- Education & Certifications: ${preset.education}${preset.certifications ? ` | ${preset.certifications}` : ''}`,
    `- Extra Notes / Salary Expectation: ${preset.salaryExpectation}${preset.customNotes ? ` — ${preset.customNotes}` : ''}`,
  ].join('\n');
}

export const ChatView: React.FC<ChatViewProps> = ({
  messages,
  settings,
  aiMode,
  onChangeAiMode,
  onSelectAiProvider,
  inputValue,
  onInputChange,
  onSendMessage,
  onSelectActivePreset,
  onApplyJob,
  onDownload,
  onClearChat,
  onOpenSettings,
  isSending,
  applyingJobId,
}) => {
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  const activePreset =
    settings.candidatePresets.find((p) => p.id === settings.activeCandidatePresetId) ||
    settings.candidatePresets[0] ||
    null;

  const activeProvider =
    settings.aiProviders.find((p) => p.id === settings.activeAiProviderId) ||
    settings.aiProviders[0] ||
    null;

  const enabledPlatforms = settings.jobPlatforms.filter((p) => p.enabled);

  const handleClickAutoPrompt = (ap: AutoPromptPreset) => {
    onInputChange(ap.promptTemplate);
    setTimeout(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        const len = ap.promptTemplate.length;
        textareaRef.current.setSelectionRange(len, len);
      }
    }, 30);
  };

  const handleInsertPresetDetails = () => {
    if (!activePreset) return;
    const block = formatCandidatePresetBlock(activePreset);
    const jobsPrompt = settings.autoPrompts.find((p) => p.id === 'jobs');

    if (!inputValue.trim()) {
      const header = jobsPrompt
        ? jobsPrompt.promptTemplate.split('My CV Details:')[0].trim()
        : 'Create an ATS-friendly professional CV from my candidate details below, search all real online job platforms (and run AI job research) for matching open roles, tell me which job is best suited for me, and prepare Excel, JSON, and Word exports.';
      onInputChange(`${header}\n\nMy CV Details:\n${block}`);
    } else if (inputValue.includes('My CV Details:')) {
      const prefix = inputValue.split('My CV Details:')[0].trim();
      onInputChange(`${prefix}\n\nMy CV Details:\n${block}`);
    } else {
      onInputChange(`${inputValue.trimEnd()}\n\nCandidate Details:\n${block}`);
    }

    setTimeout(() => textareaRef.current?.focus(), 30);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (inputValue.trim() && !isSending) {
        onSendMessage();
      }
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-slate-50/80">
      {/* Top Status, AI Provider, AI Mode & Candidate Preset Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-white px-5 py-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5">
            <span className="text-[11px] font-semibold text-slate-500">Candidate:</span>
            <select
              value={activePreset?.id || ''}
              onChange={(e) => onSelectActivePreset(e.target.value)}
              className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none"
            >
              {settings.candidatePresets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.presetName} ({p.fullName || 'Custom'})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleInsertPresetDetails}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
            title="Fill chat prompt with the selected Candidate Preset's details"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Insert Preset
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* AI Provider Switcher right in Chat */}
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5">
            <Bot className="h-3.5 w-3.5 text-indigo-600" />
            <select
              value={activeProvider?.id || ''}
              onChange={(e) => onSelectAiProvider(e.target.value)}
              className="max-w-[200px] bg-transparent text-xs font-semibold text-slate-800 focus:outline-none"
              title="Switch Active AI Provider"
            >
              {settings.aiProviders.map((prov) => (
                <option key={prov.id} value={prov.id}>
                  {prov.name} ({prov.model || prov.providerType})
                </option>
              ))}
            </select>
          </div>

          {/* AI Mode Selector right in Chat */}
          <div className="flex items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-2.5 py-1.5">
            <Compass className="h-3.5 w-3.5 text-violet-600" />
            <select
              value={aiMode}
              onChange={(e) => onChangeAiProviderModeSafe(onChangeAiMode, e.target.value)}
              className="bg-transparent text-xs font-semibold text-violet-900 focus:outline-none"
              title="Choose AI Mode"
            >
              <option value="ai-research">AI Mode: Research Jobs</option>
              <option value="standard">AI Mode: Standard Match</option>
              <option value="ats-coach">AI Mode: Strict ATS Coach</option>
            </select>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Briefcase className="h-3.5 w-3.5 text-emerald-600" />
            {enabledPlatforms.length} Job API{enabledPlatforms.length === 1 ? '' : 's'}
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClearChat}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Chat Messages Area */}
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
        <div className="mx-auto max-w-4xl space-y-6">
          {messages.length === 0 ? (
            <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm sm:p-8">
              <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-sm">
                  <Sparkles className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-slate-900">
                    LinkDen Career Studio
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    Click <strong>Jobs</strong> below to auto-fill the full CV & Real Job Search
                    prompt—then just add your details (or insert a Candidate Preset). I’ll build an
                    ATS-ready CV, search <strong>real online job boards</strong> (Remotive,
                    Arbeitnow, RemoteOK, The Muse, plus LinkedIn/Google/Indeed if you add API keys),
                    export <strong>Excel / Word / JSON</strong>, and generate copy-paste apply kits.
                  </p>
                </div>
              </div>

              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                {settings.autoPrompts.map((ap) => {
                  const isJobs = ap.id === 'jobs';
                  return (
                    <button
                      key={ap.id}
                      type="button"
                      onClick={() => handleClickAutoPrompt(ap)}
                      className={`group rounded-2xl border p-4 text-left transition ${
                        isJobs
                          ? 'border-indigo-300 bg-indigo-50/75 hover:border-indigo-400 hover:bg-indigo-50'
                          : 'border-slate-200 bg-slate-50/60 hover:border-indigo-200 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
                          <Wand2
                            className={`h-4 w-4 ${isJobs ? 'text-indigo-600' : 'text-slate-500'}`}
                          />
                          {ap.label}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            isJobs
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {ap.badge}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                        {ap.description}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                <span>
                  Active AI: <strong>{activeProvider?.name}</strong> · Candidate:{' '}
                  <strong>{activePreset?.presetName}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleInsertPresetDetails}
                    className="rounded-xl bg-white px-3.5 py-1.5 font-semibold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50"
                  >
                    Fill Active Preset into Prompt
                  </button>
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-1.5 font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
                  >
                    <SettingsIcon className="h-3.5 w-3.5" />
                    AI Providers & Job APIs
                  </button>
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';

              return (
                <div key={msg.id} className="space-y-3.5">
                  <div className={`flex items-start gap-3 ${isUser ? 'justify-end' : ''}`}>
                    {!isUser && (
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-2xs">
                        <Bot className="h-4.5 w-4.5" />
                      </div>
                    )}

                    <div
                      className={`max-w-3xl rounded-2xl px-5 py-3.5 shadow-sm ${
                        isUser
                          ? 'whitespace-pre-wrap bg-indigo-600 text-[14.5px] leading-relaxed text-white'
                          : 'border border-slate-200 bg-white text-slate-800'
                      }`}
                    >
                      {!isUser && (msg.providerName || msg.aiMode) && (
                        <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold text-slate-400">
                          {msg.providerName && (
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600">
                              {msg.providerName}
                            </span>
                          )}
                          {msg.aiMode && (
                            <span className="rounded-md bg-violet-50 px-2 py-0.5 text-violet-700">
                              Mode: {msg.aiMode}
                            </span>
                          )}
                        </div>
                      )}
                      {isUser ? msg.content : <MarkdownLite content={msg.content} />}
                    </div>

                    {isUser && (
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-200 text-slate-700">
                        <User className="h-4.5 w-4.5" />
                      </div>
                    )}
                  </div>

                  {!isUser && msg.cv && (
                    <div className="pl-0 sm:pl-12">
                      <CVCard cv={msg.cv} compact onDownload={onDownload} />
                    </div>
                  )}

                  {!isUser &&
                    ((msg.jobs && msg.jobs.length > 0) || msg.searchMeta?.researchBrief) && (
                      <div className="pl-0 sm:pl-12">
                        <JobResultsCard
                          jobs={msg.jobs || []}
                          bestJobId={msg.bestJobId}
                          searchMeta={msg.searchMeta}
                          applyingJobId={applyingJobId}
                          onApply={onApplyJob}
                          onDownload={onDownload}
                        />
                      </div>
                    )}

                  {!isUser && msg.applyKit && (
                    <div className="pl-0 sm:pl-12">
                      <ApplyKitCard applyKit={msg.applyKit} onDownload={onDownload} />
                    </div>
                  )}
                </div>
              );
            })
          )}

          {isSending && (
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
                <Loader2 className="h-4.5 w-4.5 animate-spin" />
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-semibold text-slate-600 shadow-sm">
                {aiMode === 'ai-research'
                  ? 'Building CV, querying real online job platforms, and running AI job research...'
                  : 'Building CV and searching real online job platforms...'}
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Bottom Auto-Prompt Bar + Spacious Composer */}
      <div className="border-t border-slate-200 bg-white px-4 py-3.5 sm:px-8">
        <div className="mx-auto max-w-4xl">
          {/* Quick Auto-Prompt Presets + AI Research Toggle Row */}
          <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Auto-Prompts:
            </span>
            {settings.autoPrompts.map((ap) => {
              const isJobs = ap.id === 'jobs';
              return (
                <button
                  key={ap.id}
                  type="button"
                  onClick={() => handleClickAutoPrompt(ap)}
                  title={ap.description}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    isJobs
                      ? 'bg-indigo-600 text-white shadow-sm hover:bg-indigo-700'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700'
                  }`}
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  {ap.label}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() =>
                onChangeAiMode(aiMode === 'ai-research' ? 'standard' : 'ai-research')
              }
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                aiMode === 'ai-research'
                  ? 'bg-violet-600 text-white shadow-sm hover:bg-violet-700'
                  : 'border border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100'
              }`}
              title="Toggle AI Job Research Mode"
            >
              <Compass className="h-3.5 w-3.5" />
              AI Research Jobs: {aiMode === 'ai-research' ? 'ON' : 'OFF'}
            </button>

            <button
              type="button"
              onClick={handleInsertPresetDetails}
              className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
            >
              <UserPlus className="h-3.5 w-3.5" />
              + Fill "{activePreset?.presetName || 'Preset'}"
            </button>
          </div>

          {/* Bigger, cleaner typing box */}
          <div className="flex flex-col gap-2 rounded-2xl border border-slate-300/90 bg-slate-50/70 p-3 shadow-xs transition focus-within:border-indigo-500 focus-within:bg-white focus-within:ring-4 focus-within:ring-indigo-100">
            <textarea
              ref={textareaRef}
              rows={5}
              value={inputValue}
              onChange={(e) => onInputChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder='Click "Jobs" above to auto-fill the full prompt, then paste or type your CV details here (or click "+ Fill Preset"). You can also ask "I want to apply for job #1"...'
              className="max-h-80 min-h-[128px] w-full resize-y bg-transparent px-2 py-1 text-[15px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2">
              <div className="text-[11px] text-slate-500">
                <span className="font-medium">Enter</span> to send ·{' '}
                <span className="font-medium">Shift+Enter</span> for new line · Exports:{' '}
                <span className="font-medium">Excel · Word · JSON</span>
              </div>
              <button
                type="button"
                disabled={!inputValue.trim() || isSending}
                onClick={() => onSendMessage()}
                className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-indigo-600 px-5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Send Message
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

function onChangeAiProviderModeSafe(fn: (m: AIMode) => void, val: string) {
  if (val === 'ai-research' || val === 'standard' || val === 'ats-coach') {
    fn(val);
  }
}
