export type AIProviderType =
  | 'smart-builtin'
  | 'openai'
  | 'anthropic'
  | 'gemini'
  | 'openrouter'
  | 'groq'
  | 'deepseek'
  | 'mistral'
  | 'xai'
  | 'fireworks'
  | 'cerebras'
  | 'nvidia'
  | 'ollama'
  | 'lmstudio'
  | 'custom';

export interface ProviderCatalogEntry {
  name: string;
  kind: 'builtin' | 'compatible' | 'anthropic' | 'gemini';
  baseUrl: string;
  model: string;
  editableUrl?: boolean;
  optionalKey?: boolean;
}

export const PROVIDER_CATALOG: Record<AIProviderType, ProviderCatalogEntry> = {
  'smart-builtin': {
    name: 'Local Smart Engine (No API Key)',
    kind: 'builtin',
    baseUrl: '',
    model: 'smart-local-engine',
    optionalKey: true,
  },
  openai: {
    name: 'OpenAI',
    kind: 'compatible',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
  anthropic: {
    name: 'Anthropic (Claude)',
    kind: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    model: 'claude-3-5-sonnet-latest',
  },
  gemini: {
    name: 'Google Gemini',
    kind: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.5-flash',
  },
  openrouter: {
    name: 'OpenRouter',
    kind: 'compatible',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/gpt-4o-mini',
  },
  groq: {
    name: 'Groq',
    kind: 'compatible',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
  },
  deepseek: {
    name: 'DeepSeek',
    kind: 'compatible',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
  },
  mistral: {
    name: 'Mistral AI',
    kind: 'compatible',
    baseUrl: 'https://api.mistral.ai/v1',
    model: 'mistral-small-latest',
  },
  xai: {
    name: 'xAI (Grok)',
    kind: 'compatible',
    baseUrl: 'https://api.x.ai/v1',
    model: 'grok-2-latest',
  },
  fireworks: {
    name: 'Fireworks AI',
    kind: 'compatible',
    baseUrl: 'https://api.fireworks.ai/inference/v1',
    model: '',
  },
  cerebras: {
    name: 'Cerebras',
    kind: 'compatible',
    baseUrl: 'https://api.cerebras.ai/v1',
    model: '',
  },
  nvidia: {
    name: 'NVIDIA NIM',
    kind: 'compatible',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    model: '',
  },
  ollama: {
    name: 'Ollama (Local)',
    kind: 'compatible',
    baseUrl: 'http://127.0.0.1:11434/v1',
    model: '',
    editableUrl: true,
    optionalKey: true,
  },
  lmstudio: {
    name: 'LM Studio (Local)',
    kind: 'compatible',
    baseUrl: 'http://127.0.0.1:1234/v1',
    model: '',
    editableUrl: true,
    optionalKey: true,
  },
  custom: {
    name: 'Custom (OpenAI-compatible)',
    kind: 'compatible',
    baseUrl: '',
    model: '',
    editableUrl: true,
    optionalKey: true,
  },
};
