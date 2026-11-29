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
  RefreshCw,
  Plus,
  Trash2,
  Pencil,
  Check,
  X,
  Menu,
  History,
} from 'lucide-react';
import {
  AIMode,
  AppSettings,
  CandidatePreset,
  ChatMessage,
  ChatSummary,
  ChatThread,
  MatchedJob,
  SearchScope,
} from '../shared/types';
import { ChatView, formatCandidatePresetBlock } from './components/ChatView';
import { SettingsView } from './components/SettingsView';
import { CVCard } from './components/CVCard';
import { JobResultsCard } from './components/JobResultsCard';
import { ApplyKitCard } from './components/ApplyKitCard';

type NavTab = 'chat' | 'workspace' | 'apply' | 'settings';

function makeEmptyThread(): ChatThread {
  const now = new Date().toISOString();
  return {
    id: 'local-temp',
    title: 'New Job Search',
    createdAt: now,
    updatedAt: now,
    messages: [],
    latestCV: null,
    latestJobs: [],
    bestJobId: null,
    latestApplyKit: null,
    latestSearchMeta: null,
    seenJobKeys: [],
  };
}

export function App() {
  const [nav, setNav] = useState<NavTab>('chat');
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [aiMode, setAiMode] = useState<AIMode>('ai-research');
  const [searchScope, setSearchScope] = useState<SearchScope>('worldwide');
  const [activeChat, setActiveChat] = useState<ChatThread>(makeEmptyThread());
  const [chatList, setChatList] = useState<ChatSummary[]>([]);
  const [chatSearch, setChatSearch] = useState('');
  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const [draftText, setDraftText] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [applyingJobId, setApplyingJobId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const loadWorkspace = async () => {
    setLoadError(null);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const [sRes, chatsRes] = await Promise.all([
        fetch('/api/settings', { signal: controller.signal }),
        fetch('/api/chats', { signal: controller.signal }),
      ]);
      if (!sRes.ok) throw new Error(`Settings API returned HTTP ${sRes.status}`);
      if (!chatsRes.ok) throw new Error(`Chats API returned HTTP ${chatsRes.status}`);
      const [sData, chatsData] = await Promise.all([sRes.json(), chatsRes.json()]);
      setSettings(sData);
      if (sData.defaultAiMode) setAiMode(sData.defaultAiMode);
      if (chatsData.activeChat) setActiveChat(chatsData.activeChat);
      if (Array.isArray(chatsData.chats)) setChatList(chatsData.chats);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Could not reach LinkDen backend server.',
      );
    } finally {
      clearTimeout(timer);
    }
  };

  useEffect(() => {
    loadWorkspace();
  }, []);

  const handleSaveSettings = async (
    next: AppSettings,
    opts?: { silent?: boolean },
  ) => {
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    });
    if (!res.ok) {
      if (!opts?.silent) showToast('Failed to save settings.');
      return;
    }
    const saved = (await res.json()) as AppSettings;
    setSettings(saved);
    if (saved.defaultAiMode) setAiMode(saved.defaultAiMode);
    if (!opts?.silent) showToast('Settings saved.');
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

  const handleNewChat = async () => {
    try {
      const res = await fetch('/api/chats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'New Job Search' }),
      });
      if (!res.ok) throw new Error('Failed to create chat');
      const data = await res.json();
      setActiveChat(data.activeChat);
      setChatList(data.chats || []);
      setNav('chat');
      setMobileSidebarOpen(false);
    } catch {
      showToast('Could not create new chat.');
    }
  };

  const handleSelectChat = async (chatId: string) => {
    if (chatId === activeChat.id && nav === 'chat') {
      setMobileSidebarOpen(false);
      return;
    }
    try {
      const res = await fetch(`/api/chats/${encodeURIComponent(chatId)}/select`, {
        method: 'POST',
      });
      if (!res.ok) throw new Error('Failed to switch chat');
      const data = await res.json();
      setActiveChat(data.activeChat);
      setChatList(data.chats || []);
      setNav('chat');
      setMobileSidebarOpen(false);
    } catch {
      showToast('Could not load selected chat.');
    }
  };

  const handleRenameChat = async (chatId: string) => {
    if (!editingTitle.trim()) {
      setEditingChatId(null);
      return;
    }
    try {
      const res = await fetch(`/api/chats/${encodeURIComponent(chatId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: editingTitle.trim() }),
      });
      if (!res.ok) throw new Error('Rename failed');
      const data = await res.json();
      if (data.chat && data.chat.id === activeChat.id) {
        setActiveChat(data.chat);
      }
      setChatList(data.chats || []);
    } catch {
      showToast('Could not rename chat.');
    } finally {
      setEditingChatId(null);
    }
  };

  const handleDeleteChat = async (chatId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const res = await fetch(`/api/chats/${encodeURIComponent(chatId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Delete failed');
      const data = await res.json();
      setActiveChat(data.activeChat);
      setChatList(data.chats || []);
      showToast('Chat deleted.');
    } catch {
      showToast('Could not delete chat.');
    }
  };

  const handleSendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || !settings || isSending) return;

    const optimisticUser: ChatMessage = {
      id: `temp-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
    };

    setActiveChat((prev) => ({
      ...prev,
      messages: [...prev.messages, optimisticUser],
    }));
    setIsSending(true);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chatId: activeChat.id,
          message: trimmed,
          activeCandidatePresetId: settings.activeCandidatePresetId,
          aiMode,
          aiProviderId: settings.activeAiProviderId,
          searchScope,
        }),
        signal: controller.signal,
      });

      const raw = await res.text();
      let data: { chat?: ChatThread; chats?: ChatSummary[]; error?: string } = {};
      try {
        data = JSON.parse(raw);
      } catch {
        throw new Error(`Unexpected server response (HTTP ${res.status})`);
      }

      if (!res.ok || !data.chat) {
        throw new Error(data.error || `Chat request failed (HTTP ${res.status})`);
      }
      setActiveChat(data.chat);
      if (Array.isArray(data.chats)) setChatList(data.chats);
    } catch (err) {
      const errMsg =
        err instanceof Error
          ? err.name === 'AbortError'
            ? 'Request timed out after 45s. Your AI provider or job API may be slow—try switching to Local Smart Engine.'
            : err.message
          : 'Failed to get AI response';

      showToast(errMsg);
      setActiveChat((prev) => ({
        ...prev,
        messages: [
          ...prev.messages,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            content: `**Request Error:** ${errMsg}`,
            timestamp: new Date().toISOString(),
          },
        ],
      }));
    } finally {
      clearTimeout(timer);
      setIsSending(false);
    }
  };

  const handleApplyJob = async (job: MatchedJob) => {
    if (!settings) return;
    setApplyingJobId(job.id);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);

    try {
      const res = await fetch('/api/apply-kit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chatId: activeChat.id,
          jobId: job.id,
          job,
          activeCandidatePresetId: settings.activeCandidatePresetId,
          aiProviderId: settings.activeAiProviderId,
        }),
        signal: controller.signal,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to prepare apply kit');
      if (data.chat) setActiveChat(data.chat);
      if (Array.isArray(data.chats)) setChatList(data.chats);
      showToast(`Copy-paste Apply Kit ready for ${job.company}!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Apply preparation failed');
    } finally {
      clearTimeout(timer);
      setApplyingJobId(null);
    }
  };

  const handleDownload = (format: 'excel' | 'word' | 'json') => {
    const url = `/api/export/${format}?chatId=${encodeURIComponent(activeChat.id)}`;
    const a = document.createElement('a');
    a.href = url;
    a.download = '';
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast(`Downloading ${format.toUpperCase()} file...`);
  };

  const handleUsePresetInChat = (preset: CandidatePreset) => {
    if (!settings) return;
    const jobsPrompt = settings.autoPrompts.find((p) => p.id === 'jobs');
    const header = jobsPrompt
      ? jobsPrompt.promptTemplate.split('My CV Details:')[0].trim()
      : 'Create an ATS-friendly professional CV from my candidate details below, search all platforms worldwide across all countries for matching non-repeated roles, tell me which job is best suited for me, and prepare Excel, JSON, and Word exports.';
    setDraftText(`${header}\n\nMy CV Details:\n${formatCandidatePresetBlock(preset)}`);
    setNav('chat');
  };

  if (!settings) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50 p-6 text-slate-600">
        {loadError ? (
          <div className="max-w-md rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-sm">
            <h2 className="text-base font-bold text-slate-900">Connection Error</h2>
            <p className="mt-1.5 text-xs text-rose-600">{loadError}</p>
            <p className="mt-2 text-xs text-slate-500">
              Make sure the server is running (<code>npm run dev</code>) and refresh.
            </p>
            <button
              type="button"
              onClick={loadWorkspace}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Connection
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-sm font-medium">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
            Loading LinkDen Career Studio...
          </div>
        )}
      </div>
    );
  }

  const activePreset =
    settings.candidatePresets.find((p) => p.id === settings.activeCandidatePresetId) || null;

  const filteredChats = chatList.filter((c) =>
    c.title.toLowerCase().includes(chatSearch.trim().toLowerCase()),
  );

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-slate-900 text-slate-100">
      <div className="flex min-h-0 flex-1 flex-col p-3.5">
        {/* Brand + New Chat */}
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-white">LinkDen AI</h1>
              <p className="text-[10.5px] text-slate-400">Worldwide Job Studio</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMobileSidebarOpen(false)}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white md:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleNewChat}
          className="mt-3.5 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500"
        >
          <Plus className="h-4 w-4" />
          New Chat
        </button>

        {/* Primary Navigation */}
        <nav className="mt-3.5 grid grid-cols-2 gap-1 border-b border-slate-800 pb-3.5">
          {[
            { id: 'chat', label: 'AI Chat', icon: MessageSquare },
            {
              id: 'workspace',
              label: 'CV & Jobs',
              icon: Briefcase,
              badge: activeChat.latestJobs.length > 0 ? activeChat.latestJobs.length : undefined,
            },
            {
              id: 'apply',
              label: 'Apply Kit',
              icon: ClipboardCheck,
              badge: activeChat.latestApplyKit ? '✓' : undefined,
            },
            { id: 'settings', label: 'Settings', icon: SettingsIcon },
          ].map((item) => {
            const Icon = item.icon;
            const active = nav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setNav(item.id as NavTab);
                  setMobileSidebarOpen(false);
                }}
                className={`flex items-center justify-between rounded-xl px-2.5 py-2 text-[11.5px] font-semibold transition ${
                  active
                    ? 'bg-slate-800 text-white ring-1 ring-slate-700'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </span>
                {item.badge !== undefined && (
                  <span className="rounded-full bg-indigo-500/25 px-1.5 py-0.5 text-[10px] font-bold text-indigo-300">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* ChatGPT-style Chat History */}
        <div className="mt-3 flex min-h-0 flex-1 flex-col">
          <div className="flex items-center justify-between px-1 pb-2">
            <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <History className="h-3 w-3" />
              Job Chat History ({chatList.length})
            </span>
          </div>

          {chatList.length > 3 && (
            <input
              type="text"
              value={chatSearch}
              onChange={(e) => setChatSearch(e.target.value)}
              placeholder="Filter chats..."
              className="mb-2 rounded-lg border border-slate-700 bg-slate-800/70 px-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          )}

          <div className="flex-1 space-y-1 overflow-y-auto pr-0.5">
            {filteredChats.map((c) => {
              const isCurrent = c.id === activeChat.id;
              const isEditing = editingChatId === c.id;
              return (
                <div
                  key={c.id}
                  onClick={() => !isEditing && handleSelectChat(c.id)}
                  className={`group flex cursor-pointer items-center justify-between gap-1.5 rounded-xl px-2.5 py-2 text-xs transition ${
                    isCurrent
                      ? 'bg-slate-800 text-white ring-1 ring-slate-700'
                      : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                  }`}
                >
                  {isEditing ? (
                    <div
                      className="flex flex-1 items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        autoFocus
                        value={editingTitle}
                        onChange={(e) => setEditingTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleRenameChat(c.id);
                          if (e.key === 'Escape') setEditingChatId(null);
                        }}
                        className="w-full rounded bg-slate-700 px-2 py-0.5 text-xs text-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleRenameChat(c.id)}
                        className="rounded p-1 text-emerald-400 hover:bg-slate-700"
                      >
                        <Check className="h-3 w-3" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{c.title}</div>
                        <div className="mt-0.5 flex items-center gap-2 text-[10px] text-slate-400">
                          <span>{c.messageCount} msgs</span>
                          {c.jobsShownCount > 0 && (
                            <span className="text-emerald-400">
                              · {c.jobsShownCount} unique jobs
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                        <button
                          type="button"
                          title="Rename chat"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingChatId(c.id);
                            setEditingTitle(c.title);
                          }}
                          className="rounded p-1 text-slate-400 hover:bg-slate-700 hover:text-white"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          title="Delete chat"
                          onClick={(e) => handleDeleteChat(c.id, e)}
                          className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom quick exports */}
      <div className="border-t border-slate-800 p-3.5">
        <div className="mb-2 px-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
          Export Active Chat
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            disabled={!activeChat.latestCV && activeChat.latestJobs.length === 0}
            onClick={() => handleDownload('excel')}
            className="flex flex-col items-center gap-1 rounded-xl border border-emerald-500/30 bg-emerald-500/10 py-2 text-[11px] font-semibold text-emerald-300 transition hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Excel
          </button>
          <button
            type="button"
            disabled={!activeChat.latestCV && activeChat.latestJobs.length === 0}
            onClick={() => handleDownload('word')}
            className="flex flex-col items-center gap-1 rounded-xl border border-blue-500/30 bg-blue-500/10 py-2 text-[11px] font-semibold text-blue-300 transition hover:bg-blue-500/20 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <FileText className="h-3.5 w-3.5" />
            Word
          </button>
          <button
            type="button"
            disabled={!activeChat.latestCV && activeChat.latestJobs.length === 0}
            onClick={() => handleDownload('json')}
            className="flex flex-col items-center gap-1 rounded-xl border border-amber-500/30 bg-amber-500/10 py-2 text-[11px] font-semibold text-amber-300 transition hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <FileJson className="h-3.5 w-3.5" />
            JSON
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-50 md:flex-row">
      {/* Mobile Top Bar */}
      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-900 px-4 py-2.5 text-white md:hidden">
        <button
          type="button"
          onClick={() => setMobileSidebarOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg px-2 py-1 text-xs font-semibold hover:bg-slate-800"
        >
          <Menu className="h-4 w-4" />
          Chats ({chatList.length})
        </button>
        <span className="truncate text-xs font-bold">{activeChat.title}</span>
        <button
          type="button"
          onClick={handleNewChat}
          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold"
        >
          <Plus className="h-3.5 w-3.5" />
          New
        </button>
      </div>

      {/* Desktop Sidebar */}
      <aside className="hidden w-72 shrink-0 md:block">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="w-72 max-w-[85vw]">{sidebarContent}</div>
          <div
            className="flex-1 bg-slate-950/50"
            onClick={() => setMobileSidebarOpen(false)}
          />
        </div>
      )}

      {/* Main Content */}
      <main className="relative flex-1 overflow-hidden">
        {nav === 'chat' && (
          <ChatView
            chatTitle={activeChat.title}
            messages={activeChat.messages}
            seenJobsCount={activeChat.seenJobKeys?.length || 0}
            autoPrompts={settings.autoPrompts}
            activePreset={activePreset}
            aiProviders={settings.aiProviders}
            activeAiProviderId={settings.activeAiProviderId}
            aiMode={aiMode}
            searchScope={searchScope}
            sending={isSending}
            applyingJobId={applyingJobId}
            draftText={draftText}
            onDraftConsumed={() => setDraftText(null)}
            onChangeAiProvider={handleSelectAiProvider}
            onChangeAiMode={handleChangeAiMode}
            onChangeSearchScope={setSearchScope}
            onSendMessage={handleSendMessage}
            onApplyJob={handleApplyJob}
            onDownload={handleDownload}
            onGoToSettings={() => setNav('settings')}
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
                    Active Chat: <strong>{activeChat.title}</strong> — review your CV, ranked
                    worldwide job matches, and download Excel, Word, or JSON.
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

              {!activeChat.latestCV &&
              activeChat.latestJobs.length === 0 &&
              !activeChat.latestSearchMeta?.researchBrief ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
                  <p className="text-sm font-medium text-slate-600">
                    No CV or job results in this chat yet. Head to <strong>AI Chat</strong> and
                    click <strong>Jobs</strong> to get started!
                  </p>
                </div>
              ) : (
                <>
                  {(activeChat.latestJobs.length > 0 ||
                    activeChat.latestSearchMeta?.researchBrief) && (
                    <JobResultsCard
                      jobs={activeChat.latestJobs}
                      bestJobId={activeChat.bestJobId}
                      searchMeta={activeChat.latestSearchMeta}
                      applyingJobId={applyingJobId}
                      onApply={async (job) => {
                        await handleApplyJob(job);
                        setNav('apply');
                      }}
                      onDownload={handleDownload}
                      onFindMoreUniqueJobs={() => {
                        setNav('chat');
                        handleSendMessage(
                          'Find more unique, non-repeated worldwide jobs across all enabled platforms and countries for my current CV, excluding everything already shown in this chat.',
                        );
                      }}
                    />
                  )}
                  {activeChat.latestCV && (
                    <CVCard cv={activeChat.latestCV} onDownload={handleDownload} />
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
                    Select any matched job from <strong>{activeChat.title}</strong> to generate
                    tailored copy-paste answers.
                  </p>
                </div>

                {activeChat.latestJobs.length > 0 && (
                  <select
                    value={activeChat.latestApplyKit?.jobId || ''}
                    onChange={(e) => {
                      const job = activeChat.latestJobs.find((j) => j.id === e.target.value);
                      if (job) handleApplyJob(job);
                    }}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="" disabled>
                      Switch target job...
                    </option>
                    {activeChat.latestJobs.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.matchScore}% — {j.title} ({j.company})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {activeChat.latestApplyKit ? (
                <ApplyKitCard
                  applyKit={activeChat.latestApplyKit}
                  onDownload={handleDownload}
                />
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
