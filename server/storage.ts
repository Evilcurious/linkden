import fs from 'fs';
import path from 'path';
import {
  AppSettings,
  ApplyKit,
  ChatMessage,
  GeneratedCV,
  MatchedJob,
  SearchMeta,
} from '../shared/types.js';
import { DEFAULT_SETTINGS } from './defaults.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'user-config.json');
const SESSION_FILE = path.join(DATA_DIR, 'workspace-session.json');

export interface WorkspaceSession {
  messages: ChatMessage[];
  latestCV: GeneratedCV | null;
  latestJobs: MatchedJob[];
  bestJobId: string | null;
  latestApplyKit: ApplyKit | null;
  latestSearchMeta: SearchMeta | null;
}

const DEFAULT_SESSION: WorkspaceSession = {
  messages: [],
  latestCV: null,
  latestJobs: [],
  bestJobId: null,
  latestApplyKit: null,
  latestSearchMeta: null,
};

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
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

    // Merge job platforms cleanly so defaults exist even if new ones are added
    const savedPlatformMap = new Map(
      (parsed.jobPlatforms || []).map((p) => [p.id, p]),
    );
    const mergedPlatforms = DEFAULT_SETTINGS.jobPlatforms.map((def) => {
      const saved = savedPlatformMap.get(def.id);
      return saved ? { ...def, ...saved } : def;
    });

    const merged: AppSettings = {
      ai: { ...DEFAULT_SETTINGS.ai, ...(parsed.ai || {}) },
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
    return merged;
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

export function saveSettings(settings: AppSettings): AppSettings {
  ensureDataDir();
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(settings, null, 2), 'utf-8');
  return settings;
}

export function loadSession(): WorkspaceSession {
  ensureDataDir();
  if (!fs.existsSync(SESSION_FILE)) {
    return structuredClone(DEFAULT_SESSION);
  }
  try {
    const raw = fs.readFileSync(SESSION_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<WorkspaceSession>;
    return {
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      latestCV: parsed.latestCV ?? null,
      latestJobs: Array.isArray(parsed.latestJobs) ? parsed.latestJobs : [],
      bestJobId: parsed.bestJobId ?? null,
      latestApplyKit: parsed.latestApplyKit ?? null,
      latestSearchMeta: parsed.latestSearchMeta ?? null,
    };
  } catch {
    return structuredClone(DEFAULT_SESSION);
  }
}

export function saveSession(session: WorkspaceSession): WorkspaceSession {
  ensureDataDir();
  fs.writeFileSync(SESSION_FILE, JSON.stringify(session, null, 2), 'utf-8');
  return session;
}
