import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  AIProviderProfile,
  AppSettings,
  ApplyKit,
  ChatMessage,
  ChatSummary,
  ChatThread,
  GeneratedCV,
  MatchedJob,
  SearchMeta,
} from '../shared/types.js';
import { DEFAULT_SETTINGS } from './defaults.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'user-config.json');
const SESSION_FILE = path.join(DATA_DIR, 'workspace-session.json');

export interface MultiChatStore {
  activeChatId: string;
  chats: ChatThread[];
}

function makeEmptyChat(title = 'New Job Search'): ChatThread {
  const now = new Date().toISOString();
  return {
    id: `chat-${crypto.randomUUID().slice(0, 8)}`,
    title,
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

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function getActiveAIProvider(settings: AppSettings): AIProviderProfile {
  const found = settings.aiProviders.find((p) => p.id === settings.activeAiProviderId);
  return found || settings.aiProviders[0] || DEFAULT_SETTINGS.aiProviders[0];
}

function syncLegacyAI(settings: AppSettings): AppSettings {
  const active = getActiveAIProvider(settings);
  return {
    ...settings,
    activeAiProviderId: active.id,
    ai: {
      provider: active.providerType,
      apiKey: active.apiKey,
      model: active.model,
      baseUrl: active.baseUrl,
      temperature: active.temperature,
    },
  };
}

export function loadSettings(): AppSettings {
  ensureDataDir();
  if (!fs.existsSync(CONFIG_FILE)) {
    saveSettings(DEFAULT_SETTINGS);
    return structuredClone(DEFAULT_SETTINGS);
  }
  try {
    const raw = fs.readFileSync(CONFIG_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<AppSettings>;

    const savedPlatformMap = new Map((parsed.jobPlatforms || []).map((p) => [p.id, p]));
    const mergedPlatforms = DEFAULT_SETTINGS.jobPlatforms.map((def) => {
      const saved = savedPlatformMap.get(def.id);
      return saved ? { ...def, ...saved } : def;
    });

    const aiProviders =
      Array.isArray(parsed.aiProviders) && parsed.aiProviders.length > 0
        ? parsed.aiProviders
        : structuredClone(DEFAULT_SETTINGS.aiProviders);

    const activeAiProviderId =
      parsed.activeAiProviderId && aiProviders.some((p) => p.id === parsed.activeAiProviderId)
        ? parsed.activeAiProviderId
        : aiProviders[0].id;

    const merged: AppSettings = {
      ai: { ...DEFAULT_SETTINGS.ai, ...(parsed.ai || {}) },
      aiProviders,
      activeAiProviderId,
      defaultAiMode: parsed.defaultAiMode || DEFAULT_SETTINGS.defaultAiMode,
      jobPlatforms: mergedPlatforms,
      candidatePresets:
        Array.isArray(parsed.candidatePresets) && parsed.candidatePresets.length > 0
          ? parsed.candidatePresets
          : structuredClone(DEFAULT_SETTINGS.candidatePresets),
      activeCandidatePresetId:
        parsed.activeCandidatePresetId !== undefined
          ? parsed.activeCandidatePresetId
          : DEFAULT_SETTINGS.activeCandidatePresetId,
      autoPrompts:
        Array.isArray(parsed.autoPrompts) && parsed.autoPrompts.length > 0
          ? parsed.autoPrompts
          : structuredClone(DEFAULT_SETTINGS.autoPrompts),
    };
    return syncLegacyAI(merged);
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

export function saveSettings(settings: AppSettings): AppSettings {
  ensureDataDir();
  const synced = syncLegacyAI(settings);
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(synced, null, 2), 'utf-8');
  return synced;
}

export function loadChatStore(): MultiChatStore {
  ensureDataDir();
  if (!fs.existsSync(SESSION_FILE)) {
    const initial = makeEmptyChat();
    const store: MultiChatStore = { activeChatId: initial.id, chats: [initial] };
    saveChatStore(store);
    return store;
  }
  try {
    const raw = fs.readFileSync(SESSION_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<MultiChatStore> & {
      messages?: ChatMessage[];
      latestCV?: GeneratedCV | null;
      latestJobs?: MatchedJob[];
      bestJobId?: string | null;
      latestApplyKit?: ApplyKit | null;
      latestSearchMeta?: SearchMeta | null;
    };

    // Multi-chat format
    if (Array.isArray(parsed.chats) && parsed.chats.length > 0) {
      const chats: ChatThread[] = parsed.chats.map((c) => ({
        id: c.id || `chat-${crypto.randomUUID().slice(0, 8)}`,
        title: c.title || 'New Job Search',
        createdAt: c.createdAt || new Date().toISOString(),
        updatedAt: c.updatedAt || c.createdAt || new Date().toISOString(),
        messages: Array.isArray(c.messages) ? c.messages : [],
        latestCV: c.latestCV ?? null,
        latestJobs: Array.isArray(c.latestJobs) ? c.latestJobs : [],
        bestJobId: c.bestJobId ?? null,
        latestApplyKit: c.latestApplyKit ?? null,
        latestSearchMeta: c.latestSearchMeta ?? null,
        seenJobKeys: Array.isArray(c.seenJobKeys) ? c.seenJobKeys : [],
      }));
      const activeChatId =
        parsed.activeChatId && chats.some((c) => c.id === parsed.activeChatId)
          ? parsed.activeChatId
          : chats[0].id;
      return { activeChatId, chats };
    }

    // Migrate legacy single-session format seamlessly
    const migrated = makeEmptyChat(
      parsed.latestCV?.headline
        ? `${parsed.latestCV.fullName || 'CV'} — ${parsed.latestCV.headline}`
        : 'Saved Session',
    );
    migrated.messages = Array.isArray(parsed.messages) ? parsed.messages : [];
    migrated.latestCV = parsed.latestCV ?? null;
    migrated.latestJobs = Array.isArray(parsed.latestJobs) ? parsed.latestJobs : [];
    migrated.bestJobId = parsed.bestJobId ?? null;
    migrated.latestApplyKit = parsed.latestApplyKit ?? null;
    migrated.latestSearchMeta = parsed.latestSearchMeta ?? null;

    const store: MultiChatStore = { activeChatId: migrated.id, chats: [migrated] };
    saveChatStore(store);
    return store;
  } catch {
    const initial = makeEmptyChat();
    return { activeChatId: initial.id, chats: [initial] };
  }
}

export function saveChatStore(store: MultiChatStore): MultiChatStore {
  ensureDataDir();
  fs.writeFileSync(SESSION_FILE, JSON.stringify(store, null, 2), 'utf-8');
  return store;
}

export function getActiveChat(store: MultiChatStore, chatId?: string): ChatThread {
  if (chatId) {
    const byId = store.chats.find((c) => c.id === chatId);
    if (byId) return byId;
  }
  return store.chats.find((c) => c.id === store.activeChatId) || store.chats[0];
}

export function createNewChat(title = 'New Job Search'): {
  store: MultiChatStore;
  chat: ChatThread;
} {
  const store = loadChatStore();
  const chat = makeEmptyChat(title);
  store.chats.unshift(chat);
  store.activeChatId = chat.id;
  saveChatStore(store);
  return { store, chat };
}

export function selectChat(chatId: string): {
  store: MultiChatStore;
  chat: ChatThread;
} | null {
  const store = loadChatStore();
  const chat = store.chats.find((c) => c.id === chatId);
  if (!chat) return null;
  store.activeChatId = chat.id;
  saveChatStore(store);
  return { store, chat };
}

export function renameChat(chatId: string, title: string): {
  store: MultiChatStore;
  chat: ChatThread;
} | null {
  const store = loadChatStore();
  const chat = store.chats.find((c) => c.id === chatId);
  if (!chat) return null;
  chat.title = title.trim().slice(0, 80) || chat.title;
  chat.updatedAt = new Date().toISOString();
  saveChatStore(store);
  return { store, chat };
}

export function deleteChat(chatId: string): {
  store: MultiChatStore;
  activeChat: ChatThread;
} {
  const store = loadChatStore();
  store.chats = store.chats.filter((c) => c.id !== chatId);
  if (store.chats.length === 0) {
    const fresh = makeEmptyChat();
    store.chats = [fresh];
    store.activeChatId = fresh.id;
  } else if (!store.chats.some((c) => c.id === store.activeChatId)) {
    store.activeChatId = store.chats[0].id;
  }
  saveChatStore(store);
  return { store, activeChat: getActiveChat(store) };
}

export function summarizeChats(store: MultiChatStore): ChatSummary[] {
  return [...store.chats]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .map((c) => ({
      id: c.id,
      title: c.title,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
      messageCount: c.messages.length,
      jobsShownCount: c.seenJobKeys.length,
      hasCV: Boolean(c.latestCV),
      headline: c.latestCV?.headline,
    }));
}

export function deriveChatTitle(message: string, cv?: GeneratedCV | null): string {
  if (cv?.headline && cv?.fullName && cv.fullName !== 'Candidate Profile') {
    return `${cv.fullName} · ${cv.headline}`.slice(0, 60);
  }
  if (cv?.headline) {
    return cv.headline.slice(0, 60);
  }
  const firstLine = message
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.length > 0 && !l.startsWith('-'));
  if (!firstLine) return 'Job Search Chat';
  return firstLine.length > 52 ? `${firstLine.slice(0, 52)}...` : firstLine;
}
