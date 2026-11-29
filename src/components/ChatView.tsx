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
        : 'Create an ATS-friendly professional CV from my candidate details below, search all configured job platforms and run AI job research for matching roles, tell me which job is best suited for me, and prepare Excel, JSON, and Word exports.';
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
    <div className="flex h-full flex-col overflow-hidden bg-slate-50">
      {/* Top Status, AI Provider, AI Mode & Candidate Preset Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-white px-5 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500">Candidate:</span>
            <select
              value={activePreset?.id || ''}
              onChange={(e) => onSelectActivePreset(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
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
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
            title="Fill chat prompt with the selected Candidate Preset's details"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Insert Preset
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* AI Provider Switcher right in Chat */}
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1">
            <Bot className="h-3.5 w-3.5 text-indigo-600" />
            <select
              value={activeProvider?.id || ''}
              onChange={(e) => onSelectAiProvider(e.target.value)}
              className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none"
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
          <div className="flex items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-2 py-1">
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
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            <Briefcase className="h-3.5 w-3.5 text-emerald-600" />
            {enabledPlatforms.length} Job API{enabledPlatforms.length === 1 ? '' : 's'}
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClearChat}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Chat Messages Area */}
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        <div className="mx-auto max-w-4xl space-y-6">
          {messages.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
              <div className="flex items-start gap-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    LinkDen Career Studio — AI CV, Job Research & Matcher
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Click <strong>Jobs</strong> below to auto-fill the complete prompt—just add your
                    CV details (or insert a Candidate Preset). With{' '}
                    <strong>AI Mode: Research Jobs</strong> enabled, the AI also researches target
                    companies, roles, and boolean queries alongside your Job Platform APIs, exports{' '}
                    <strong>Excel / JSON / Word</strong>, and gives copy-paste apply kits.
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
                      className={`group rounded-xl border p-4 text-left transition ${
                        isJobs
                          ? 'border-indigo-300 bg-indigo-50/70 hover:border-indigo-400 hover:bg-indigo-50'
                          : 'border-slate-200 bg-slate-50/50 hover:border-indigo-200 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                          <Wand2
                            className={`h-4 w-4 ${isJobs ? 'text-indigo-600' : 'text-slate-500'}`}
                          />
                          {ap.label}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isJobs
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {ap.badge}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-slate-600">{ap.description}</p>
                    </button>
                  );
                })}
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                <span>
                  Active AI: <strong>{activeProvider?.name}</strong> · Candidate:{' '}
                  <strong>{activePreset?.presetName}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleInsertPresetDetails}
                    className="rounded-lg bg-white px-3 py-1.5 font-semibold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50"
                  >
                    Fill Active Preset into Prompt
                  </button>
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
                  >
                    <SettingsIcon className="h-3.5 w-3.5" />
                    Add AI Providers & APIs
                  </button>
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';

              return (
                <div key={msg.id} className="space-y-3">
                  <div className={`flex items-start gap-3 ${isUser ? 'justify-end' : ''}`}>
                    {!isUser && (
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
                        <Bot className="h-4 w-4" />
                      </div>
                    )}

                    <div
                      className={`max-w-3xl rounded-2xl px-4 py-3 shadow-sm ${
                        isUser
                          ? 'whitespace-pre-wrap bg-indigo-600 text-sm text-white'
                          : 'border border-slate-200 bg-white text-slate-800'
                      }`}
                    >
                      {!isUser && (msg.providerName || msg.aiMode) && (
                        <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold text-slate-400">
                          {msg.providerName && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">
                              {msg.providerName}
                            </span>
                          )}
                          {msg.aiMode && (
                            <span className="rounded bg-violet-50 px-1.5 py-0.5 text-violet-700">
                              Mode: {msg.aiMode}
                            </span>
                          )}
                        </div>
                      )}
                      {isUser ? msg.content : <MarkdownLite content={msg.content} />}
                    </div>

                    {isUser && (
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-200 text-slate-700">
                        <User className="h-4 w-4" />
                      </div>
                    )}
                  </div>

                  {!isUser && msg.cv && (
                    <div className="pl-11">
                      <CVCard cv={msg.cv} compact onDownload={onDownload} />
                    </div>
                  )}

                  {!isUser && msg.jobs && msg.jobs.length > 0 && (
                    <div className="pl-11">
                      <JobResultsCard
                        jobs={msg.jobs}
                        bestJobId={msg.bestJobId}
                        searchMeta={msg.searchMeta}
                        applyingJobId={applyingJobId}
                        onApply={onApplyJob}
                        onDownload={onDownload}
                      />
                    </div>
                  )}

                  {!isUser && msg.applyKit && (
                    <div className="pl-11">
                      <ApplyKitCard applyKit={msg.applyKit} onDownload={onDownload} />
                    </div>
                  )}
                </div>
              );
            })
          )}

          {isSending && (
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
                <Loader2 className="h-4 w-4 animate-spin" />
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-medium text-slate-600 shadow-sm">
                {aiMode === 'ai-research'
                  ? 'Building CV, running AI job research, querying job platforms, and ranking matches...'
                  : 'Building CV, querying job platforms, and ranking best matches...'}
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Bottom Auto-Prompt Bar + Composer */}
      <div className="border-t border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto max-w-4xl">
          {/* Quick Auto-Prompt Presets + AI Research Toggle Row */}
          <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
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
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                    isJobs
                      ? 'bg-indigo-600 text-white shadow-sm hover:bg-indigo-700'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700'
                  }`}
                >
                  <Wand2 className="h-3 w-3" />
                  {ap.label}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() =>
                onChangeAiMode(aiMode === 'ai-research' ? 'standard' : 'ai-research')
              }
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition ${
                aiMode === 'ai-research'
                  ? 'bg-violet-600 text-white shadow-sm hover:bg-violet-700'
                  : 'border border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100'
              }`}
              title="Toggle AI Job Research Mode"
            >
              <Compass className="h-3 w-3" />
              AI Research Jobs: {aiMode === 'ai-research' ? 'ON' : 'OFF'}
            </button>

            <button
              type="button"
              onClick={handleInsertPresetDetails}
              className="ml-auto inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
            >
              <UserPlus className="h-3 w-3" />
              + Fill "{activePreset?.presetName || 'Preset'}"
            </button>
          </div>

          <div className="flex items-end gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-2 focus-within:border-indigo-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-indigo-100">
            <textarea
              ref={textareaRef}
              rows={3}
              value={inputValue}
              onChange={(e) => onInputChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder='Click "Jobs" above to insert the full prompt, add your CV details, or ask anything (e.g. "I want to apply for job #1")...'
              className="max-h-60 min-h-[68px] flex-1 resize-y bg-transparent px-2 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            <button
              type="button"
              disabled={!inputValue.trim() || isSending}
              onClick={() => onSendMessage()}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              Send
            </button>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
            <span>Enter to send · Shift+Enter for new line</span>
            <span>Exports supported: Excel (.xlsx) · Word (.docx) · JSON (.json)</span>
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
