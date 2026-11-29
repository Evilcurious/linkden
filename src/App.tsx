import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  FileJson,
  MessageSquare,
  Settings as SettingsIcon,
  Sparkles,
  Loader2,
} from 'lucide-react';
import {
  AIMode,
  AppSettings,
  ApplyKit,
  CandidatePreset,
  ChatMessage,
  GeneratedCV,
  MatchedJob,
  SearchMeta,
} from '../shared/types';
import { ChatView, formatCandidatePresetBlock } from './components/ChatView';
import { SettingsView } from './components/SettingsView';
import { CVCard } from './components/CVCard';
import { JobResultsCard } from './components/JobResultsCard';
import { ApplyKitCard } from './components/ApplyKitCard';

type NavTab = 'chat' | 'workspace' | 'apply' | 'settings';

interface SessionResponse {
  messages: ChatMessage[];
  latestCV: GeneratedCV | null;
  latestJobs: MatchedJob[];
  bestJobId: string | null;
  latestApplyKit: ApplyKit | null;
  latestSearchMeta: SearchMeta | null;
}

export function App() {
  const [nav, setNav] = useState<NavTab>('chat');
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [aiMode, setAiMode] = useState<AIMode>('ai-research');
  const [session, setSession] = useState<SessionResponse>({
    messages: [],
    latestCV: null,
    latestJobs: [],
    bestJobId: null,
    latestApplyKit: null,
    latestSearchMeta: null,
  });
  const [chatInput, setChatInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [applyingJobId, setApplyingJobId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  useEffect(() => {
    Promise.all([
      fetch('/api/settings').then((r) => r.json()),
      fetch('/api/session').then((r) => r.json()),
    ])
      .then(([sData, sessData]) => {
        setSettings(sData);
        if (sData.defaultAiMode) setAiMode(sData.defaultAiMode);
        setSession(sessData);
      })
      .catch(() => {
        showToast('Failed to load workspace configuration.');
      });
  }, []);

  const handleSaveSettings = async (next: AppSettings) => {
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    });
    if (!res.ok) {
      showToast('Failed to save settings.');
      return;
    }
    const saved = (await res.json()) as AppSettings;
    setSettings(saved);
    if (saved.defaultAiMode) setAiMode(saved.defaultAiMode);
    showToast('Settings saved.');
  };

  const handleSelectActivePreset = async (presetId: string) => {
    if (!settings) return;
    const next = { ...settings, activeCandidatePresetId: presetId };
    setSettings(next);
    await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    });
  };

  const handleSelectAiProvider = async (providerId: string) => {
    if (!settings) return;
    const next = { ...settings, activeAiProviderId: providerId };
    setSettings(next);
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    });
    if (res.ok) {
      const saved = (await res.json()) as AppSettings;
      setSettings(saved);
      const chosen = saved.aiProviders.find((p) => p.id === providerId);
      if (chosen) showToast(`Switched AI Provider to ${chosen.name}`);
    }
  };

  const handleChangeAiMode = async (mode: AIMode) => {
    setAiMode(mode);
    if (!settings) return;
    const next = { ...settings, defaultAiMode: mode };
    setSettings(next);
    await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    });
  };

  const handleSendMessage = async (overrideText?: string) => {
    const text = (overrideText ?? chatInput).trim();
    if (!text || !settings) return;

    const optimisticUser: ChatMessage = {
      id: `temp-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date().toISOString(),
    };

    setSession((prev) => ({
      ...prev,
      messages: [...prev.messages, optimisticUser],
    }));
    if (!overrideText) setChatInput('');
    setIsSending(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          activeCandidatePresetId: settings.activeCandidatePresetId,
          aiMode,
          aiProviderId: settings.activeAiProviderId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Chat request failed');
      setSession(data.session);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to get AI response');
    } finally {
      setIsSending(false);
    }
  };

  const handleApplyJob = async (job: MatchedJob) => {
    if (!settings) return;
    setApplyingJobId(job.id);
    try {
      const res = await fetch('/api/apply-kit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId: job.id,
          job,
          activeCandidatePresetId: settings.activeCandidatePresetId,
          aiProviderId: settings.activeAiProviderId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to prepare apply kit');
      setSession(data.session);
      showToast(`Copy-paste Apply Kit ready for ${job.company}!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Apply preparation failed');
    } finally {
      setApplyingJobId(null);
    }
  };

  const handleDownload = (format: 'excel' | 'word' | 'json') => {
    const url = `/api/export/${format}`;
    const a = document.createElement('a');
    a.href = url;
    a.download = '';
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast(`Downloading ${format.toUpperCase()} file...`);
  };

  const handleClearChat = async () => {
    await fetch('/api/session', { method: 'DELETE' });
    setSession({
      messages: [],
      latestCV: null,
      latestJobs: [],
      bestJobId: null,
      latestApplyKit: null,
      latestSearchMeta: null,
    });
    showToast('Workspace cleared.');
  };

  const handleUsePresetInChat = (preset: CandidatePreset) => {
    if (!settings) return;
    const jobsPrompt = settings.autoPrompts.find((p) => p.id === 'jobs');
    const header = jobsPrompt
      ? jobsPrompt.promptTemplate.split('My CV Details:')[0].trim()
      : 'Create an ATS-friendly professional CV from my candidate details below, search all configured job platforms and run AI job research for matching roles, tell me which job is best suited for me, and prepare Excel, JSON, and Word exports.';
    setChatInput(`${header}\n\nMy CV Details:\n${formatCandidatePresetBlock(preset)}`);
    setNav('chat');
  };

  if (!settings) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50 text-slate-600">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
          Loading LinkDen Career Studio...
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-50 md:flex-row">
      {/* Sidebar */}
      <aside className="flex shrink-0 flex-row items-center justify-between border-b border-slate-200 bg-white px-4 py-3 md:w-64 md:flex-col md:items-stretch md:border-b-0 md:border-r md:px-4 md:py-5">
        <div>
          <div className="flex items-center gap-2.5 px-1">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-slate-900">LinkDen Studio</h1>
              <p className="text-[11px] text-slate-500">CV · AI Research · Apply</p>
            </div>
          </div>

          <nav className="mt-0 flex gap-1 md:mt-6 md:flex-col">
            {[
              { id: 'chat', label: 'AI Chat', icon: MessageSquare },
              {
                id: 'workspace',
                label: 'CV & Jobs Export',
                icon: Briefcase,
                badge: session.latestJobs.length > 0 ? session.latestJobs.length : undefined,
              },
              {
                id: 'apply',
                label: 'Apply Assistant',
                icon: ClipboardCheck,
                badge: session.latestApplyKit ? 'Ready' : undefined,
              },
              { id: 'settings', label: 'Settings', icon: SettingsIcon },
            ].map((item) => {
              const Icon = item.icon;
              const active = nav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setNav(item.id as NavTab)}
                  className={`flex items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold transition ${
                    active
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4" />
                    <span className="hidden sm:inline">{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span className="hidden rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700 md:inline">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom quick exports (Desktop) */}
        <div className="hidden space-y-2 border-t border-slate-100 pt-4 md:block">
          <div className="px-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Quick Export Bundle
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              disabled={!session.latestCV && session.latestJobs.length === 0}
              onClick={() => handleDownload('excel')}
              className="flex flex-col items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50/70 py-2 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Excel
            </button>
            <button
              type="button"
              disabled={!session.latestCV && session.latestJobs.length === 0}
              onClick={() => handleDownload('word')}
              className="flex flex-col items-center gap-1 rounded-xl border border-blue-200 bg-blue-50/70 py-2 text-[11px] font-semibold text-blue-700 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <FileText className="h-4 w-4" />
              Word
            </button>
            <button
              type="button"
              disabled={!session.latestCV && session.latestJobs.length === 0}
              onClick={() => handleDownload('json')}
              className="flex flex-col items-center gap-1 rounded-xl border border-amber-200 bg-amber-50/70 py-2 text-[11px] font-semibold text-amber-700 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <FileJson className="h-4 w-4" />
              JSON
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="relative flex-1 overflow-hidden">
        {nav === 'chat' && (
          <ChatView
            messages={session.messages}
            settings={settings}
            aiMode={aiMode}
            onChangeAiMode={handleChangeAiMode}
            onSelectAiProvider={handleSelectAiProvider}
            inputValue={chatInput}
            onInputChange={setChatInput}
            onSendMessage={handleSendMessage}
            onSelectActivePreset={handleSelectActivePreset}
            onApplyJob={handleApplyJob}
            onDownload={handleDownload}
            onClearChat={handleClearChat}
            onOpenSettings={() => setNav('settings')}
            isSending={isSending}
            applyingJobId={applyingJobId}
          />
        )}

        {nav === 'workspace' && (
          <div className="h-full overflow-y-auto bg-slate-50 p-6">
            <div className="mx-auto max-w-5xl space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    CV & Matched Jobs Workspace
                  </h2>
                  <p className="text-xs text-slate-500">
                    Review your generated CV, ranked job matches, and download in Excel, Word, or
                    JSON.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setNav('chat')}
                  className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Back to AI Chat
                </button>
              </div>

              {!session.latestCV && session.latestJobs.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
                  <p className="text-sm font-medium text-slate-600">
                    No CV or job results generated yet. Head to <strong>AI Chat</strong> and click{' '}
                    <strong>Jobs</strong> to get started!
                  </p>
                </div>
              ) : (
                <>
                  {session.latestJobs.length > 0 && (
                    <JobResultsCard
                      jobs={session.latestJobs}
                      bestJobId={session.bestJobId}
                      searchMeta={session.latestSearchMeta}
                      applyingJobId={applyingJobId}
                      onApply={async (job) => {
                        await handleApplyJob(job);
                        setNav('apply');
                      }}
                      onDownload={handleDownload}
                    />
                  )}
                  {session.latestCV && (
                    <CVCard cv={session.latestCV} onDownload={handleDownload} />
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {nav === 'apply' && (
          <div className="h-full overflow-y-auto bg-slate-50 p-6">
            <div className="mx-auto max-w-4xl space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Apply Page Copy-Paste Assistant
                  </h2>
                  <p className="text-xs text-slate-500">
                    Select any matched job to generate tailored fields you can copy & paste right
                    into the application page.
                  </p>
                </div>

                {session.latestJobs.length > 0 && (
                  <select
                    value={session.latestApplyKit?.jobId || ''}
                    onChange={(e) => {
                      const job = session.latestJobs.find((j) => j.id === e.target.value);
                      if (job) handleApplyJob(job);
                    }}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="" disabled>
                      Switch target job...
                    </option>
                    {session.latestJobs.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.matchScore}% — {j.title} ({j.company})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {session.latestApplyKit ? (
                <ApplyKitCard applyKit={session.latestApplyKit} onDownload={handleDownload} />
              ) : (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
                  <p className="text-sm font-medium text-slate-600">
                    Click <strong>"I Want to Apply"</strong> on any job in Chat (or tell the AI{' '}
                    <em>"I want to apply for this job"</em>) to generate your copy-paste application
                    kit.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {nav === 'settings' && (
          <SettingsView
            settings={settings}
            onSaveSettings={handleSaveSettings}
            onUsePresetInChat={handleUsePresetInChat}
          />
        )}

        {toast && (
          <div className="pointer-events-none fixed bottom-5 right-5 z-50 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-lg">
            {toast}
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
