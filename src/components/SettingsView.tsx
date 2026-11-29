import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Briefcase,
  Check,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { PROVIDER_CATALOG } from '../../shared/providers';
import {
  AIMode,
  AIProviderProfile,
  AIProviderType,
  AppSettings,
  AutoPromptPreset,
  CandidatePreset,
  JobPlatformId,
} from '../../shared/types';

interface SettingsViewProps {
  settings: AppSettings;
  onSaveSettings: (next: AppSettings, opts?: { silent?: boolean }) => Promise<void>;
  onUsePresetInChat: (preset: CandidatePreset) => void;
}

type SettingsTab = 'ai' | 'platforms' | 'candidates' | 'autoprompts';

interface ProviderModalProps {
  existing: AIProviderProfile | null;
  onClose: () => void;
  onSaveProfile: (profile: AIProviderProfile) => void;
}

const ProviderModal: React.FC<ProviderModalProps> = ({
  existing,
  onClose,
  onSaveProfile,
}) => {
  const initialType: AIProviderType = existing?.providerType || 'openai';
  const [fields, setFields] = useState<AIProviderProfile>(() =>
    existing
      ? { ...existing }
      : {
          id: `ai-${Date.now()}`,
          name: '',
          providerType: initialType,
          apiKey: '',
          baseUrl: PROVIDER_CATALOG[initialType].baseUrl,
          model: PROVIDER_CATALOG[initialType].model,
          availableModels: PROVIDER_CATALOG[initialType].model
            ? [PROVIDER_CATALOG[initialType].model]
            : [],
          temperature: 0.4,
          customHeaders: '',
        },
  );
  const [showKey, setShowKey] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [fetchMsg, setFetchMsg] = useState<string | null>(null);

  const def = PROVIDER_CATALOG[fields.providerType];
  const showBaseUrl =
    def.editableUrl ||
    def.kind === 'compatible';

  const handleChangeType = (nextType: AIProviderType) => {
    const nextDef = PROVIDER_CATALOG[nextType];
    setFetchMsg(null);
    setFields((prev) => ({
      ...prev,
      providerType: nextType,
      baseUrl: nextDef.baseUrl,
      model: nextDef.model,
      availableModels: nextDef.model ? [nextDef.model] : [],
    }));
  };

  const handleFetchModels = async () => {
    setFetching(true);
    setFetchMsg(null);
    try {
      const res = await fetch('/api/ai/fetch-models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerType: fields.providerType,
          apiKey: fields.apiKey,
          baseUrl: fields.baseUrl,
          customHeaders: fields.customHeaders,
        }),
      });
      const data = (await res.json()) as {
        models: string[];
        source: 'live' | 'fallback';
        message: string;
      };
      const models = Array.isArray(data.models) ? data.models : [];
      setFields((prev) => ({
        ...prev,
        availableModels: models,
        model: prev.model && models.includes(prev.model) ? prev.model : models[0] || prev.model,
      }));
      setFetchMsg(data.message);
    } catch {
      setFetchMsg('Failed to fetch models from endpoint.');
    } finally {
      setFetching(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveProfile({
      ...fields,
      name: fields.name.trim() || def.name,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {existing ? 'Edit AI Provider' : 'Add an AI Provider'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Save a named profile with its own API key, base URL, and model—add as many as you
              want.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="max-h-[78vh] space-y-4 overflow-y-auto p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Provider
              </label>
              <select
                value={fields.providerType}
                onChange={(e) => handleChangeType(e.target.value as AIProviderType)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none"
              >
                {Object.entries(PROVIDER_CATALOG).map(([key, val]) => (
                  <option key={key} value={key}>
                    {val.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Profile Name
              </label>
              <input
                type="text"
                value={fields.name}
                maxLength={60}
                placeholder={def.name}
                onChange={(e) => setFields((p) => ({ ...p, name: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          {showBaseUrl && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                API Base URL
              </label>
              <input
                type="url"
                value={fields.baseUrl}
                onChange={(e) => setFields((p) => ({ ...p, baseUrl: e.target.value }))}
                placeholder="https://api.openai.com/v1 or http://127.0.0.1:11434/v1"
                required={fields.providerType === 'custom'}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Include the API path (usually ending in <code>/v1</code>). Works with OpenAI,
                OpenRouter, Ollama, LM Studio, or any custom Cline-style endpoint.
              </p>
            </div>
          )}

          {fields.providerType !== 'smart-builtin' && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                {def.optionalKey ? 'API Key (Optional)' : 'API Key'}
              </label>
              <div className="relative">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={fields.apiKey}
                  onChange={(e) => setFields((p) => ({ ...p, apiKey: e.target.value }))}
                  placeholder="Paste your API key"
                  className="w-full rounded-xl border border-slate-200 py-2.5 pl-3 pr-10 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((s) => !s)}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                >
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Chat Model ID
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={fields.model}
                disabled={fields.providerType === 'smart-builtin'}
                onChange={(e) => setFields((p) => ({ ...p, model: e.target.value }))}
                placeholder="Enter model ID or click Fetch models"
                spellCheck={false}
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2.5 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none disabled:bg-slate-50"
              />
              {fields.providerType !== 'smart-builtin' && (
                <button
                  type="button"
                  disabled={fetching}
                  onClick={handleFetchModels}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-60"
                >
                  {fetching ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Fetch models
                </button>
              )}
            </div>
          </div>

          {fields.availableModels && fields.availableModels.length > 0 && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Available Models ({fields.availableModels.length})
              </label>
              <select
                value={fields.availableModels.includes(fields.model) ? fields.model : ''}
                onChange={(e) => {
                  if (e.target.value) setFields((p) => ({ ...p, model: e.target.value }));
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">Choose a model</option>
                {fields.availableModels.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          )}

          {fetchMsg && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-xs text-indigo-900">
              {fetchMsg}
            </div>
          )}

          {fields.providerType !== 'smart-builtin' && (
            <details className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <summary className="cursor-pointer text-xs font-semibold text-slate-700">
                Advanced (Temperature & Custom Headers)
              </summary>
              <div className="mt-3 space-y-3">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Temperature ({fields.temperature})
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.1"
                    value={fields.temperature}
                    onChange={(e) =>
                      setFields((p) => ({ ...p, temperature: Number(e.target.value) }))
                    }
                    className="w-full accent-indigo-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Custom Headers JSON (Optional)
                  </label>
                  <input
                    type="text"
                    value={fields.customHeaders || ''}
                    onChange={(e) =>
                      setFields((p) => ({ ...p, customHeaders: e.target.value }))
                    }
                    placeholder='{"HTTP-Referer": "https://linkden.local"}'
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>
            </details>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
            >
              <Check className="h-3.5 w-3.5" />
              Save profile
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onSaveSettings,
  onUsePresetInChat,
}) => {
  const [tab, setTab] = useState<SettingsTab>('ai');
  const [draft, setDraft] = useState<AppSettings>(() => structuredClone(settings));
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  // Curiousity-style AI providers state
  const [providerSearch, setProviderSearch] = useState('');
  const [providerFilter, setProviderFilter] = useState('');
  const [providerDialog, setProviderDialog] = useState<'new' | AIProviderProfile | null>(null);

  // Platform & candidate states
  const [visiblePlatformKeys, setVisiblePlatformKeys] = useState<Record<string, boolean>>({});
  const [editingPresetId, setEditingPresetId] = useState<string>(
    settings.candidatePresets[0]?.id || '',
  );
  const [skillsInput, setSkillsInput] = useState<string>(() => {
    const p = settings.candidatePresets[0];
    return p ? p.skills.join(', ') : '';
  });

  const handleSave = async (nextDraft: AppSettings = draft) => {
    setSaving(true);
    try {
      await onSaveSettings(nextDraft);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  const isFirstRender = useRef(true);
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    const timer = setTimeout(() => {
      onSaveSettings(draft, { silent: true }).catch(() => {});
    }, 550);
    return () => clearTimeout(timer);
  }, [draft]);

  // --- Curiousity-style AI Providers Helpers ---
  const activeProvider =
    draft.aiProviders.find((p) => p.id === draft.activeAiProviderId) ||
    draft.aiProviders[0];

  const filteredProviders = draft.aiProviders.filter((p) => {
    const matchesType = !providerFilter || p.providerType === providerFilter;
    const blob = `${p.name} ${PROVIDER_CATALOG[p.providerType]?.name || ''} ${p.model} ${p.baseUrl}`.toLowerCase();
    return matchesType && blob.includes(providerSearch.trim().toLowerCase());
  });

  const usedProviderTypes = Object.entries(PROVIDER_CATALOG).filter(([type]) =>
    draft.aiProviders.some((p) => p.providerType === type),
  );

  const handleSaveProviderProfile = (profile: AIProviderProfile) => {
    setDraft((prev) => {
      const exists = prev.aiProviders.some((p) => p.id === profile.id);
      const nextProviders = exists
        ? prev.aiProviders.map((p) => (p.id === profile.id ? profile : p))
        : [...prev.aiProviders, profile];
      return {
        ...prev,
        aiProviders: nextProviders,
        activeAiProviderId: exists ? prev.activeAiProviderId : profile.id,
      };
    });
    setProviderDialog(null);
  };

  const handleActivateProvider = (id: string) => {
    setDraft((prev) => ({ ...prev, activeAiProviderId: id }));
  };

  const handleDeleteProvider = (id: string) => {
    if (draft.aiProviders.length <= 1) return;
    setDraft((prev) => {
      const remaining = prev.aiProviders.filter((p) => p.id !== id);
      return {
        ...prev,
        aiProviders: remaining,
        activeAiProviderId:
          prev.activeAiProviderId === id ? remaining[0].id : prev.activeAiProviderId,
      };
    });
  };

  // --- Candidate Preset Helpers ---
  const selectPresetForEdit = (preset: CandidatePreset) => {
    setEditingPresetId(preset.id);
    setSkillsInput(preset.skills.join(', '));
  };

  const editingPreset =
    draft.candidatePresets.find((p) => p.id === editingPresetId) ||
    draft.candidatePresets[0] ||
    null;

  const updateEditingPreset = (patch: Partial<CandidatePreset>) => {
    if (!editingPreset) return;
    setDraft((prev) => ({
      ...prev,
      candidatePresets: prev.candidatePresets.map((p) =>
        p.id === editingPreset.id
          ? { ...p, ...patch, updatedAt: new Date().toISOString() }
          : p,
      ),
    }));
  };

  const handleAddCandidatePreset = () => {
    const id = `preset-${Date.now()}`;
    const newPreset: CandidatePreset = {
      id,
      presetName: `Custom Candidate ${draft.candidatePresets.length + 1}`,
      fullName: '',
      email: '',
      phone: '',
      location: '',
      linkedin: '',
      portfolio: '',
      targetRole: '',
      experienceLevel: 'Mid-Senior',
      yearsOfExperience: '3',
      workPreference: 'Remote',
      salaryExpectation: '',
      summary: '',
      skills: [],
      experience: '',
      education: '',
      certifications: '',
      customNotes: '',
      updatedAt: new Date().toISOString(),
    };
    setDraft((prev) => ({
      ...prev,
      candidatePresets: [...prev.candidatePresets, newPreset],
      activeCandidatePresetId: prev.activeCandidatePresetId || id,
    }));
    setEditingPresetId(id);
    setSkillsInput('');
  };

  const handleDuplicatePreset = (preset: CandidatePreset) => {
    const id = `preset-${Date.now()}`;
    const copy: CandidatePreset = {
      ...structuredClone(preset),
      id,
      presetName: `${preset.presetName} (Copy)`,
      updatedAt: new Date().toISOString(),
    };
    setDraft((prev) => ({
      ...prev,
      candidatePresets: [...prev.candidatePresets, copy],
    }));
    setEditingPresetId(id);
    setSkillsInput(copy.skills.join(', '));
  };

  const handleDeletePreset = (id: string) => {
    if (draft.candidatePresets.length <= 1) return;
    const remaining = draft.candidatePresets.filter((p) => p.id !== id);
    setDraft((prev) => ({
      ...prev,
      candidatePresets: remaining,
      activeCandidatePresetId:
        prev.activeCandidatePresetId === id ? remaining[0]?.id || null : prev.activeCandidatePresetId,
    }));
    if (editingPresetId === id && remaining[0]) {
      setEditingPresetId(remaining[0].id);
      setSkillsInput(remaining[0].skills.join(', '));
    }
  };

  const updatePlatform = (
    id: JobPlatformId,
    patch: Partial<AppSettings['jobPlatforms'][number]>,
  ) => {
    setDraft((prev) => ({
      ...prev,
      jobPlatforms: prev.jobPlatforms.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  };

  const updateAutoPrompt = (id: string, patch: Partial<AutoPromptPreset>) => {
    setDraft((prev) => ({
      ...prev,
      autoPrompts: prev.autoPrompts.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    }));
  };

  const addAutoPrompt = () => {
    const id = `prompt-${Date.now()}`;
    setDraft((prev) => ({
      ...prev,
      autoPrompts: [
        ...prev.autoPrompts,
        {
          id,
          label: 'Custom Job Prompt',
          badge: 'Custom',
          description: 'Custom prompt inserted into chat',
          promptTemplate:
            'Create an ATS CV and find best suited jobs for my details below:\n\nCandidate Details:\n',
        },
      ],
    }));
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-slate-50">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-4">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900">Settings & Presets</h2>
          <p className="text-xs text-slate-500">
            Manage AI providers (Curiousity-style catalog), real job platform APIs, candidate
            presets, and auto-prompts.
          </p>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => handleSave()}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
        >
          {savedToast ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
          {savedToast ? 'Saved!' : saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-6 pt-2">
        {[
          { id: 'ai', label: `AI Providers (${draft.aiProviders.length})`, icon: Bot },
          { id: 'platforms', label: 'Job Platform APIs', icon: KeyRound },
          {
            id: 'candidates',
            label: `Candidate Presets (${draft.candidatePresets.length})`,
            icon: Users,
          },
          { id: 'autoprompts', label: 'Chat Auto-Prompts', icon: Wand2 },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as SettingsTab)}
              className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold transition ${
                active
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-6">
        {tab === 'ai' && (
          <div className="mx-auto max-w-4xl space-y-6">
            {/* Heading + Add Provider Button (Curiousity layout) */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
                  WORKSPACE / AI
                </div>
                <h3 className="text-xl font-bold tracking-tight text-slate-900">AI Providers</h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Add your own API keys and models from OpenAI, Anthropic, Gemini, OpenRouter,
                  Groq, DeepSeek, Mistral, xAI, Ollama, LM Studio, or any custom endpoint.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProviderDialog('new')}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
              >
                <Plus className="h-4 w-4" />
                Add provider
              </button>
            </div>

            {/* Active Provider Banner */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50/90 to-white p-5 shadow-sm">
              <div className="flex items-start gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-600">
                    YOUR ACTIVE AI MODEL
                  </div>
                  <div className="mt-0.5 text-base font-bold text-slate-900">
                    {activeProvider?.name || 'Local Smart Engine'}
                  </div>
                  <p className="text-xs text-slate-600">
                    {activeProvider?.providerType === 'smart-builtin'
                      ? 'Local parsing and matching engine. No API key required.'
                      : `${PROVIDER_CATALOG[activeProvider.providerType]?.name || activeProvider.providerType} · ${activeProvider.model || 'Default model'}`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={draft.defaultAiMode}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, defaultAiMode: e.target.value as AIMode }))
                  }
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="ai-research">Default Mode: AI Research</option>
                  <option value="standard">Default Mode: Standard</option>
                  <option value="ats-coach">Default Mode: ATS Coach</option>
                </select>
                {activeProvider?.providerType !== 'smart-builtin' && (
                  <button
                    type="button"
                    onClick={() => handleActivateProvider('ai-smart-builtin')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Cpu className="h-3.5 w-3.5" />
                    Use local engine
                  </button>
                )}
              </div>
            </div>

            {/* Section Title + Search/Filter Toolbar */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-slate-900">Your provider profiles</h4>
                <span className="text-xs text-slate-500">{draft.aiProviders.length} saved</span>
              </div>

              <div className="flex flex-wrap gap-2">
                <label className="relative flex-1 min-w-[220px]">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="search"
                    value={providerSearch}
                    onChange={(e) => setProviderSearch(e.target.value)}
                    placeholder="Search profiles, models or endpoints…"
                    className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </label>
                <select
                  value={providerFilter}
                  onChange={(e) => setProviderFilter(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">All providers</option>
                  {usedProviderTypes.map(([key, val]) => (
                    <option key={key} value={key}>
                      {val.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Profiles List */}
              <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                {filteredProviders.length > 0 ? (
                  filteredProviders.map((prof) => {
                    const isActive = prof.id === draft.activeAiProviderId;
                    const catalogEntry = PROVIDER_CATALOG[prof.providerType];
                    return (
                      <div
                        key={prof.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 transition hover:bg-slate-50/70"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                            <Cpu className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-sm font-bold text-slate-900">
                              {prof.name}
                            </div>
                            <div className="truncate text-xs text-slate-500">
                              {catalogEntry?.name || prof.providerType} ·{' '}
                              <span className="font-mono">{prof.model || 'No model selected'}</span>
                              {prof.apiKey ? ' · Key saved' : ''}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {isActive ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                              Default
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleActivateProvider(prof.id)}
                              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                            >
                              Use model
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setProviderDialog(prof)}
                            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Edit
                          </button>

                          {draft.aiProviders.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleDeleteProvider(prof.id)}
                              className="rounded-xl p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              title="Remove provider"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="p-8 text-center text-xs text-slate-500">
                    No matching provider profiles.{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setProviderSearch('');
                        setProviderFilter('');
                      }}
                      className="font-semibold text-indigo-600 hover:underline"
                    >
                      Reset filters
                    </button>
                  </div>
                )}
              </div>
            </div>

            {providerDialog && (
              <ProviderModal
                existing={providerDialog === 'new' ? null : providerDialog}
                onClose={() => setProviderDialog(null)}
                onSaveProfile={handleSaveProviderProfile}
              />
            )}
          </div>
        )}

        {tab === 'platforms' && (
          <div className="mx-auto max-w-5xl space-y-4">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs leading-relaxed text-emerald-950">
              <strong>100% Real Online Job Platforms:</strong> Public feeds (<strong>Remotive</strong>,{' '}
              <strong>Arbeitnow</strong>, <strong>RemoteOK</strong>, <strong>The Muse</strong>) work
              immediately with zero API key. Add API keys below for{' '}
              <strong>JSearch (LinkedIn/Indeed/Glassdoor)</strong>,{' '}
              <strong>SerpAPI (Google Jobs)</strong>, <strong>Serper.dev (Google Search)</strong>,{' '}
              <strong>Tavily</strong>, <strong>Adzuna</strong>, or <strong>Jooble</strong> to unlock
              even more live listings. No fake/dummy jobs are ever injected.
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {draft.jobPlatforms.map((platform) => {
                const showKey = !!visiblePlatformKeys[platform.id];
                return (
                  <div
                    key={platform.id}
                    className={`rounded-2xl border bg-white p-5 shadow-sm transition ${
                      platform.enabled
                        ? 'border-indigo-300 ring-1 ring-indigo-100'
                        : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <Briefcase className="h-4 w-4 text-indigo-600" />
                          <h4 className="text-sm font-bold text-slate-900">{platform.name}</h4>
                          {!platform.requiresKey && (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                              Free / No Key
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-slate-500">{platform.description}</p>
                      </div>

                      <label className="relative inline-flex cursor-pointer items-center">
                        <input
                          type="checkbox"
                          checked={platform.enabled}
                          onChange={(e) =>
                            updatePlatform(platform.id, { enabled: e.target.checked })
                          }
                          className="peer sr-only"
                        />
                        <div className="h-5 w-9 rounded-full bg-slate-200 transition peer-checked:bg-indigo-600 after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition after:content-[''] peer-checked:after:translate-x-4" />
                      </label>
                    </div>

                    <div className="mt-4 space-y-3">
                      {platform.requiresKey && (
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                            {platform.id === 'adzuna' ? 'App Key' : 'API Key'}
                          </label>
                          <div className="relative">
                            <input
                              type={showKey ? 'text' : 'password'}
                              value={platform.apiKey}
                              placeholder="Enter API key..."
                              onChange={(e) =>
                                updatePlatform(platform.id, { apiKey: e.target.value })
                              }
                              className="w-full rounded-lg border border-slate-200 py-1.5 pl-3 pr-9 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setVisiblePlatformKeys((prev) => ({
                                  ...prev,
                                  [platform.id]: !showKey,
                                }))
                              }
                              className="absolute right-2.5 top-1.5 text-slate-400 hover:text-slate-600"
                            >
                              {showKey ? (
                                <EyeOff className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                      )}

                      {(platform.id === 'adzuna' ||
                        platform.id === 'jsearch' ||
                        platform.id === 'custom') && (
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                            {platform.id === 'adzuna'
                              ? 'App ID'
                              : platform.id === 'jsearch'
                                ? 'RapidAPI Host'
                                : 'Auth Header Name'}
                          </label>
                          <input
                            type="text"
                            value={platform.secondaryKey}
                            onChange={(e) =>
                              updatePlatform(platform.id, { secondaryKey: e.target.value })
                            }
                            className="w-full rounded-lg border border-slate-200 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                          />
                        </div>
                      )}

                      {platform.id === 'custom' && (
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                            Custom Endpoint URL
                          </label>
                          <input
                            type="url"
                            placeholder="https://jobs.example.com/api/search"
                            value={platform.endpointUrl}
                            onChange={(e) =>
                              updatePlatform(platform.id, { endpointUrl: e.target.value })
                            }
                            className="w-full rounded-lg border border-slate-200 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                          />
                        </div>
                      )}

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Default Region / Country
                        </label>
                        <input
                          type="text"
                          value={platform.region}
                          onChange={(e) =>
                            updatePlatform(platform.id, { region: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'candidates' && (
          <div className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-[280px_1fr]">
            <div className="space-y-3">
              <button
                type="button"
                onClick={handleAddCandidatePreset}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/70 px-4 py-2.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
              >
                <Plus className="h-4 w-4" />
                Add Candidate Preset
              </button>

              <div className="space-y-2">
                {draft.candidatePresets.map((preset) => {
                  const isEditing = editingPreset?.id === preset.id;
                  const isActive = draft.activeCandidatePresetId === preset.id;

                  return (
                    <div
                      key={preset.id}
                      onClick={() => selectPresetForEdit(preset)}
                      className={`cursor-pointer rounded-xl border p-3 transition ${
                        isEditing
                          ? 'border-indigo-500 bg-white shadow-sm ring-1 ring-indigo-200'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-slate-900">
                            {preset.presetName || 'Untitled Preset'}
                          </div>
                          <div className="truncate text-[11px] text-slate-500">
                            {preset.fullName || 'No name'} · {preset.targetRole || 'No role'}
                          </div>
                        </div>
                        {isActive && (
                          <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                            Active
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {editingPreset && (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      {editingPreset.presetName || 'Candidate Preset'}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Customize every detail—use this preset in Chat with one click.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const updated = {
                          ...draft,
                          activeCandidatePresetId: editingPreset.id,
                        };
                        setDraft(updated);
                        handleSave(updated);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        draft.activeCandidatePresetId === editingPreset.id
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      {draft.activeCandidatePresetId === editingPreset.id
                        ? 'Active Preset'
                        : 'Set as Active'}
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        await handleSave({
                          ...draft,
                          activeCandidatePresetId: editingPreset.id,
                        });
                        onUsePresetInChat(editingPreset);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Use in Chat
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDuplicatePreset(editingPreset)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      title="Duplicate preset"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>

                    {draft.candidatePresets.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeletePreset(editingPreset.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                        title="Delete preset"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Preset Name
                    </label>
                    <input
                      type="text"
                      value={editingPreset.presetName}
                      onChange={(e) => updateEditingPreset({ presetName: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Target Role / Headline
                    </label>
                    <input
                      type="text"
                      value={editingPreset.targetRole}
                      onChange={(e) => updateEditingPreset({ targetRole: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Full Name
                    </label>
                    <input
                      type="text"
                      value={editingPreset.fullName}
                      onChange={(e) => updateEditingPreset({ fullName: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Email
                    </label>
                    <input
                      type="email"
                      value={editingPreset.email}
                      onChange={(e) => updateEditingPreset({ email: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Phone
                    </label>
                    <input
                      type="text"
                      value={editingPreset.phone}
                      onChange={(e) => updateEditingPreset({ phone: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Location
                    </label>
                    <input
                      type="text"
                      value={editingPreset.location}
                      onChange={(e) => updateEditingPreset({ location: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      LinkedIn URL
                    </label>
                    <input
                      type="text"
                      value={editingPreset.linkedin}
                      onChange={(e) => updateEditingPreset({ linkedin: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Portfolio / GitHub URL
                    </label>
                    <input
                      type="text"
                      value={editingPreset.portfolio}
                      onChange={(e) => updateEditingPreset({ portfolio: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Years of Experience
                    </label>
                    <input
                      type="text"
                      value={editingPreset.yearsOfExperience}
                      onChange={(e) =>
                        updateEditingPreset({ yearsOfExperience: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Work Preference & Salary
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={editingPreset.workPreference}
                        onChange={(e) =>
                          updateEditingPreset({ workPreference: e.target.value })
                        }
                        className="rounded-xl border border-slate-200 px-2.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                      >
                        <option value="Remote">Remote</option>
                        <option value="Hybrid">Hybrid</option>
                        <option value="Onsite">Onsite</option>
                        <option value="Flexible">Flexible</option>
                      </select>
                      <input
                        type="text"
                        placeholder="Salary expectation"
                        value={editingPreset.salaryExpectation}
                        onChange={(e) =>
                          updateEditingPreset({ salaryExpectation: e.target.value })
                        }
                        className="rounded-xl border border-slate-200 px-2.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Skills (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={skillsInput}
                      onChange={(e) => {
                        setSkillsInput(e.target.value);
                        updateEditingPreset({
                          skills: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        });
                      }}
                      placeholder="TypeScript, React, Node.js, SQL, AWS..."
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Professional Summary
                    </label>
                    <textarea
                      rows={3}
                      value={editingPreset.summary}
                      onChange={(e) => updateEditingPreset({ summary: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Work Experience (Role | Company | Period + bullet lines)
                    </label>
                    <textarea
                      rows={5}
                      value={editingPreset.experience}
                      onChange={(e) => updateEditingPreset({ experience: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Education
                    </label>
                    <input
                      type="text"
                      value={editingPreset.education}
                      onChange={(e) => updateEditingPreset({ education: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Certifications
                    </label>
                    <input
                      type="text"
                      value={editingPreset.certifications}
                      onChange={(e) => updateEditingPreset({ certifications: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Custom Candidate Notes
                    </label>
                    <textarea
                      rows={2}
                      value={editingPreset.customNotes}
                      onChange={(e) => updateEditingPreset({ customNotes: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'autoprompts' && (
          <div className="mx-auto max-w-4xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Chat Auto-Prompt Presets</h3>
                <p className="text-xs text-slate-500">
                  These buttons appear right in Chat. Clicking <strong>Jobs</strong> auto-fills the
                  entire prompt so you only need to add your CV details.
                </p>
              </div>
              <button
                type="button"
                onClick={addAutoPrompt}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                <Plus className="h-4 w-4" />
                Add Prompt Preset
              </button>
            </div>

            {draft.autoPrompts.map((ap) => (
              <div
                key={ap.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Button Label
                    </label>
                    <input
                      type="text"
                      value={ap.label}
                      onChange={(e) => updateAutoPrompt(ap.id, { label: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-semibold focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Badge
                    </label>
                    <input
                      type="text"
                      value={ap.badge}
                      onChange={(e) => updateAutoPrompt(ap.id, { badge: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Short Description
                    </label>
                    <input
                      type="text"
                      value={ap.description}
                      onChange={(e) => updateAutoPrompt(ap.id, { description: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>
                <div className="mt-3">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Prompt Text Inserted Into Chat
                  </label>
                  <textarea
                    rows={5}
                    value={ap.promptTemplate}
                    onChange={(e) => updateAutoPrompt(ap.id, { promptTemplate: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
