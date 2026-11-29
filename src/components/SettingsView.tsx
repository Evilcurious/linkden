import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Briefcase,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  Wand2,
} from 'lucide-react';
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

const PROVIDER_DEFAULTS: Record<
  AIProviderType,
  { label: string; baseUrl: string; defaultModel: string; models: string[] }
> = {
  'smart-builtin': {
    label: 'Built-in Smart Engine (No API Key)',
    baseUrl: '',
    defaultModel: 'smart-local-engine',
    models: ['smart-local-engine'],
  },
  openai: {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1', 'o3-mini'],
  },
  anthropic: {
    label: 'Anthropic (Claude)',
    baseUrl: 'https://api.anthropic.com',
    defaultModel: 'claude-3-5-sonnet-latest',
    models: ['claude-3-7-sonnet-latest', 'claude-3-5-sonnet-latest', 'claude-3-5-haiku-latest'],
  },
  gemini: {
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com',
    defaultModel: 'gemini-2.5-flash',
    models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
  },
  openrouter: {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openai/gpt-4o-mini',
    models: [
      'openai/gpt-4o-mini',
      'anthropic/claude-3.5-sonnet',
      'google/gemini-2.5-flash',
      'deepseek/deepseek-chat',
    ],
  },
  deepseek: {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    models: ['deepseek-chat', 'deepseek-reasoner'],
  },
  groq: {
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
  },
  ollama: {
    label: 'Ollama (Local)',
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: 'llama3.2',
    models: ['llama3.2', 'qwen2.5:14b', 'mistral'],
  },
  'openai-compatible': {
    label: 'Custom API (OpenAI-Compatible / Cline Style)',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'custom-model',
    models: ['custom-model'],
  },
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

  // AI provider editor states
  const [editingAiId, setEditingAiId] = useState<string>(
    settings.activeAiProviderId || settings.aiProviders[0]?.id || '',
  );
  const [showAIKey, setShowAIKey] = useState(false);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [fetchModelsMsg, setFetchModelsMsg] = useState<string | null>(null);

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
    }, 650);
    return () => clearTimeout(timer);
  }, [draft]);

  // --- AI Provider Helpers ---
  const editingAi =
    draft.aiProviders.find((p) => p.id === editingAiId) || draft.aiProviders[0] || null;

  const updateEditingAi = (patch: Partial<AIProviderProfile>) => {
    if (!editingAi) return;
    setDraft((prev) => ({
      ...prev,
      aiProviders: prev.aiProviders.map((p) =>
        p.id === editingAi.id ? { ...p, ...patch } : p,
      ),
    }));
  };

  const handleAddAiProvider = () => {
    const id = `ai-${Date.now()}`;
    const newProf: AIProviderProfile = {
      id,
      name: `Custom Provider ${draft.aiProviders.length + 1}`,
      providerType: 'openai-compatible',
      apiKey: '',
      baseUrl: 'https://api.openai.com/v1',
      model: '',
      availableModels: [],
      temperature: 0.4,
      customHeaders: '',
    };
    setDraft((prev) => ({
      ...prev,
      aiProviders: [...prev.aiProviders, newProf],
    }));
    setEditingAiId(id);
    setFetchModelsMsg(null);
  };

  const handleDuplicateAiProvider = (prof: AIProviderProfile) => {
    const id = `ai-${Date.now()}`;
    const copy: AIProviderProfile = {
      ...structuredClone(prof),
      id,
      name: `${prof.name} (Copy)`,
    };
    setDraft((prev) => ({
      ...prev,
      aiProviders: [...prev.aiProviders, copy],
    }));
    setEditingAiId(id);
  };

  const handleDeleteAiProvider = (id: string) => {
    if (draft.aiProviders.length <= 1) return;
    const remaining = draft.aiProviders.filter((p) => p.id !== id);
    setDraft((prev) => ({
      ...prev,
      aiProviders: remaining,
      activeAiProviderId:
        prev.activeAiProviderId === id ? remaining[0].id : prev.activeAiProviderId,
    }));
    if (editingAiId === id) {
      setEditingAiId(remaining[0].id);
    }
  };

  const handleFetchModels = async (overrideProfile?: AIProviderProfile) => {
    const target = overrideProfile || editingAi;
    if (!target) return;
    setFetchingModels(true);
    setFetchModelsMsg(null);
    try {
      const res = await fetch('/api/ai/fetch-models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerType: target.providerType,
          apiKey: target.apiKey,
          baseUrl: target.baseUrl,
          customHeaders: target.customHeaders,
        }),
      });
      const data = (await res.json()) as {
        models: string[];
        source: 'live' | 'fallback';
        message: string;
      };
      const models = Array.isArray(data.models) ? data.models : [];
      updateEditingAi({
        availableModels: models,
        model: target.model && models.includes(target.model) ? target.model : models[0] || target.model,
      });
      setFetchModelsMsg(data.message);
    } catch {
      setFetchModelsMsg('Failed to contact model fetcher.');
    } finally {
      setFetchingModels(false);
    }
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
          <h2 className="text-lg font-bold text-slate-900">Settings & Presets</h2>
          <p className="text-xs text-slate-500">
            Add unlimited AI Providers (with live model fetching & custom APIs), Job Platform keys,
            Candidate Presets, and Auto-Prompts.
          </p>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => handleSave()}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
        >
          {savedToast ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
          {savedToast ? 'Saved!' : saving ? 'Saving...' : 'Save All Settings'}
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
          <div className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-[290px_1fr]">
            {/* Left column: Unlimited AI Providers list */}
            <div className="space-y-3">
              <button
                type="button"
                onClick={handleAddAiProvider}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/70 px-4 py-2.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
              >
                <Plus className="h-4 w-4" />
                Add AI Provider / Custom API
              </button>

              <div className="space-y-2">
                {draft.aiProviders.map((prof) => {
                  const isEditing = editingAi?.id === prof.id;
                  const isActive = draft.activeAiProviderId === prof.id;

                  return (
                    <div
                      key={prof.id}
                      onClick={() => {
                        setEditingAiId(prof.id);
                        setFetchModelsMsg(null);
                      }}
                      className={`cursor-pointer rounded-xl border p-3 transition ${
                        isEditing
                          ? 'border-indigo-500 bg-white shadow-sm ring-1 ring-indigo-200'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-slate-900">
                            {prof.name || 'Unnamed Provider'}
                          </div>
                          <div className="truncate text-[11px] text-slate-500">
                            {prof.providerType} · {prof.model || 'No model'}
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

              <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Default AI Mode in Chat
                </label>
                <select
                  value={draft.defaultAiMode}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      defaultAiMode: e.target.value as AIMode,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="ai-research">AI Job Research + API Search</option>
                  <option value="standard">Standard Match (APIs + Smart Index)</option>
                  <option value="ats-coach">Strict ATS Coach</option>
                </select>
              </div>
            </div>

            {/* Right column: Cline-style AI Provider & Model Fetcher Editor */}
            {editingAi && (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      {editingAi.name || 'AI Provider Configuration'}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Cline-style provider setup: choose any provider or custom OpenAI-compatible
                      Base URL, enter API key, and fetch live models.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const updated = { ...draft, activeAiProviderId: editingAi.id };
                        setDraft(updated);
                        handleSave(updated);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        draft.activeAiProviderId === editingAi.id
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                      {draft.activeAiProviderId === editingAi.id
                        ? 'Active Provider'
                        : 'Set Active'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDuplicateAiProvider(editingAi)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      title="Duplicate provider"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>

                    {draft.aiProviders.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteAiProvider(editingAi.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                        title="Delete provider"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Profile Name
                    </label>
                    <input
                      type="text"
                      value={editingAi.name}
                      onChange={(e) => updateEditingAi({ name: e.target.value })}
                      placeholder="e.g. My OpenRouter / Custom Cline API"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      API Provider Type
                    </label>
                    <select
                      value={editingAi.providerType}
                      onChange={(e) => {
                        const providerType = e.target.value as AIProviderType;
                        const def = PROVIDER_DEFAULTS[providerType];
                        updateEditingAi({
                          providerType,
                          baseUrl: def.baseUrl,
                          model: def.defaultModel,
                          availableModels: def.models,
                        });
                        setFetchModelsMsg(null);
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                    >
                      {Object.entries(PROVIDER_DEFAULTS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {editingAi.providerType !== 'smart-builtin' && (
                    <>
                      <div className="sm:col-span-2">
                        <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                          API Key
                        </label>
                        <div className="flex gap-2">
                          <div className="relative flex-1">
                            <input
                              type={showAIKey ? 'text' : 'password'}
                              placeholder="Paste API key (sk-..., AIza..., or custom token)..."
                              value={editingAi.apiKey}
                              onChange={(e) => updateEditingAi({ apiKey: e.target.value })}
                              className="w-full rounded-xl border border-slate-200 py-2 pl-3 pr-10 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setShowAIKey((s) => !s)}
                              className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                            >
                              {showAIKey ? (
                                <EyeOff className="h-4 w-4" />
                              ) : (
                                <Eye className="h-4 w-4" />
                              )}
                            </button>
                          </div>

                          <button
                            type="button"
                            disabled={fetchingModels}
                            onClick={() => handleFetchModels()}
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-60"
                          >
                            {fetchingModels ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <RefreshCw className="h-3.5 w-3.5" />
                            )}
                            Fetch Models
                          </button>
                        </div>
                      </div>

                      {(editingAi.providerType === 'openai' ||
                        editingAi.providerType === 'openrouter' ||
                        editingAi.providerType === 'deepseek' ||
                        editingAi.providerType === 'groq' ||
                        editingAi.providerType === 'ollama' ||
                        editingAi.providerType === 'openai-compatible') && (
                        <div className="sm:col-span-2">
                          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                            Base URL (OpenAI-Compatible Endpoint)
                          </label>
                          <input
                            type="text"
                            value={editingAi.baseUrl}
                            placeholder="https://api.openai.com/v1 or http://localhost:11434/v1"
                            onChange={(e) => updateEditingAi({ baseUrl: e.target.value })}
                            className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                          />
                        </div>
                      )}
                    </>
                  )}

                  {/* Fetched Models Dropdown + Custom Model ID */}
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Select Model ({editingAi.availableModels?.length || 0} available)
                    </label>
                    <select
                      value={
                        editingAi.availableModels?.includes(editingAi.model)
                          ? editingAi.model
                          : ''
                      }
                      disabled={editingAi.providerType === 'smart-builtin'}
                      onChange={(e) => {
                        if (e.target.value) updateEditingAi({ model: e.target.value });
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none disabled:bg-slate-50"
                    >
                      <option value="">-- Choose fetched model --</option>
                      {(editingAi.availableModels || []).map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Model ID (editable / custom)
                    </label>
                    <input
                      type="text"
                      value={editingAi.model}
                      disabled={editingAi.providerType === 'smart-builtin'}
                      placeholder="e.g. gpt-4o-mini or custom/model-id"
                      onChange={(e) => updateEditingAi({ model: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none disabled:bg-slate-50"
                    />
                  </div>

                  {fetchModelsMsg && (
                    <div className="sm:col-span-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2 text-xs text-indigo-900">
                      {fetchModelsMsg}
                    </div>
                  )}

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Temperature ({editingAi.temperature})
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.1"
                      value={editingAi.temperature}
                      onChange={(e) =>
                        updateEditingAi({ temperature: Number(e.target.value) })
                      }
                      className="w-full accent-indigo-600"
                    />
                  </div>

                  {editingAi.providerType !== 'smart-builtin' && (
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Custom Headers JSON (Optional, Cline-style)
                      </label>
                      <input
                        type="text"
                        placeholder='{"HTTP-Referer": "https://myapp.local"}'
                        value={editingAi.customHeaders || ''}
                        onChange={(e) => updateEditingAi({ customHeaders: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'platforms' && (
          <div className="mx-auto max-w-4xl space-y-4">
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 text-xs text-indigo-900">
              <strong>How Job Platform APIs work:</strong> Enable any platforms below and add their
              API keys. When you search for jobs in Chat, the AI queries all enabled platforms in
              parallel, combines them with <strong>AI Job Research</strong> (when enabled), ranks
              every job against your CV, and supplements with the Smart Job Index if offline.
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
