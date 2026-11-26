import type { ProviderKind } from '../types';

export type ProviderMeta = {
  kind: ProviderKind;
  label: string;
  family: 'openai' | 'anthropic' | 'gemini';
  baseUrl: string;
  models: string[];
  defaultModel: string;
  keyUrl: string;
  keyPrefix?: string;
  needsKey: boolean;
  note: string;
};

export const PROVIDER_CATALOG: ProviderMeta[] = [
  {
    kind: 'openai',
    label: 'OpenAI',
    family: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    models: ['gpt-4o', 'gpt-4o-mini', 'gpt-4.1', 'gpt-4.1-mini', 'o4-mini'],
    defaultModel: 'gpt-4o-mini',
    keyUrl: 'https://platform.openai.com/api-keys',
    keyPrefix: 'sk-',
    needsKey: true,
    note: 'Best all-round tool calling. gpt-4o-mini is cheap and fast for matching.',
  },
  {
    kind: 'anthropic',
    label: 'Anthropic Claude',
    family: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    models: ['claude-sonnet-4-5', 'claude-haiku-4-5', 'claude-opus-4-1', 'claude-3-5-haiku-latest'],
    defaultModel: 'claude-sonnet-4-5',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    keyPrefix: 'sk-ant-',
    needsKey: true,
    note: 'Excellent long-form CV writing and nuanced screening-question answers.',
  },
  {
    kind: 'gemini',
    label: 'Google Gemini',
    family: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    models: ['gemini-2.0-flash', 'gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-1.5-flash'],
    defaultModel: 'gemini-2.0-flash',
    keyUrl: 'https://aistudio.google.com/app/apikey',
    keyPrefix: 'AIza',
    needsKey: true,
    note: 'Very large context — good for reading whole job descriptions.',
  },
  {
    kind: 'groq',
    label: 'Groq',
    family: 'openai',
    baseUrl: 'https://api.groq.com/openai/v1',
    models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'openai/gpt-oss-120b'],
    defaultModel: 'llama-3.3-70b-versatile',
    keyUrl: 'https://console.groq.com/keys',
    keyPrefix: 'gsk_',
    needsKey: true,
    note: 'Extremely fast inference — great for bulk scoring hundreds of jobs.',
  },
  {
    kind: 'openrouter',
    label: 'OpenRouter',
    family: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    models: ['openai/gpt-4o-mini', 'anthropic/claude-sonnet-4.5', 'google/gemini-2.0-flash-001', 'meta-llama/llama-3.3-70b-instruct'],
    defaultModel: 'openai/gpt-4o-mini',
    keyUrl: 'https://openrouter.ai/keys',
    keyPrefix: 'sk-or-',
    needsKey: true,
    note: 'One key, hundreds of models. Handy fallback if a provider rate-limits.',
  },
  {
    kind: 'mistral',
    label: 'Mistral AI',
    family: 'openai',
    baseUrl: 'https://api.mistral.ai/v1',
    models: ['mistral-large-latest', 'mistral-small-latest', 'open-mistral-nemo'],
    defaultModel: 'mistral-small-latest',
    keyUrl: 'https://console.mistral.ai/api-keys/',
    needsKey: true,
    note: 'Strong EU-hosted option for GDPR-sensitive CV data.',
  },
  {
    kind: 'deepseek',
    label: 'DeepSeek',
    family: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    defaultModel: 'deepseek-chat',
    keyUrl: 'https://platform.deepseek.com/api_keys',
    needsKey: true,
    note: 'Very low cost per token for high-volume job matching.',
  },
  {
    kind: 'together',
    label: 'Together AI',
    family: 'openai',
    baseUrl: 'https://api.together.xyz/v1',
    models: ['meta-llama/Llama-3.3-70B-Instruct-Turbo', 'Qwen/Qwen2.5-72B-Instruct-Turbo'],
    defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
    keyUrl: 'https://api.together.xyz/settings/api-keys',
    needsKey: true,
    note: 'Open-weight models at scale.',
  },
  {
    kind: 'ollama',
    label: 'Ollama (local)',
    family: 'openai',
    baseUrl: 'http://127.0.0.1:11434/v1',
    models: ['llama3.1', 'qwen2.5', 'mistral', 'phi4'],
    defaultModel: 'llama3.1',
    keyUrl: 'https://ollama.com/library',
    needsKey: false,
    note: 'Runs on your own VPS — no data leaves the machine. Needs a tool-capable model.',
  },
  {
    kind: 'custom',
    label: 'Custom / OpenAI-compatible',
    family: 'openai',
    baseUrl: '',
    models: [],
    defaultModel: '',
    keyUrl: '',
    needsKey: false,
    note: 'Any endpoint that speaks the OpenAI /chat/completions protocol (vLLM, LM Studio, LiteLLM, Azure proxy…).',
  },
];

export function metaFor(kind: ProviderKind): ProviderMeta {
  return PROVIDER_CATALOG.find((p) => p.kind === kind) || PROVIDER_CATALOG[0];
}
