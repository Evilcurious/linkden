import { metaFor } from './catalog';
import { getProviderRow, providerKey } from '../store';
import type { ChatMessage, ProviderKind, ToolCall, ToolSpec } from '../types';

export type CompleteOptions = {
  messages: ChatMessage[];
  tools?: ToolSpec[];
  temperature?: number;
  maxTokens?: number;
  json?: boolean;
  providerId?: string;
  signal?: AbortSignal;
};

export type CompleteResult = {
  text: string;
  toolCalls: ToolCall[];
  providerId: string;
  model: string;
  finishReason: string;
};

export class NoProviderError extends Error {
  constructor() {
    super('No AI provider configured. Open Settings → AI providers and add an API key.');
    this.name = 'NoProviderError';
  }
}

type Resolved = {
  id: string;
  kind: ProviderKind;
  family: 'openai' | 'anthropic' | 'gemini';
  baseUrl: string;
  model: string;
  key: string;
  temperature: number;
};

export function resolveProvider(providerId?: string): Resolved {
  const row = getProviderRow(providerId);
  if (!row) throw new NoProviderError();
  const kind = row.kind as ProviderKind;
  const meta = metaFor(kind);
  return {
    id: row.id as string,
    kind,
    family: meta.family,
    baseUrl: ((row.base_url as string) || meta.baseUrl).replace(/\/+$/, ''),
    model: row.model as string,
    key: providerKey(row.id as string),
    temperature: Number(row.temperature ?? 0.4),
  };
}

export function hasProvider(): boolean {
  try {
    resolveProvider();
    return true;
  } catch {
    return false;
  }
}

const TIMEOUT_MS = Number(process.env.JOBER_AI_TIMEOUT_MS || 120_000);

async function fetchWithTimeout(url: string, init: RequestInit, signal?: AbortSignal): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

async function readError(res: Response): Promise<string> {
  const body = await res.text().catch(() => '');
  try {
    const j = JSON.parse(body);
    return j?.error?.message || j?.message || j?.error || body.slice(0, 400);
  } catch {
    return body.slice(0, 400) || `HTTP ${res.status}`;
  }
}

/* ------------------------------ OpenAI family ------------------------------ */

function openAiBody(p: Resolved, o: CompleteOptions, stream: boolean) {
  const messages = o.messages.map((m) => {
    if (m.role === 'tool') {
      return { role: 'tool', tool_call_id: m.toolCallId, content: m.content };
    }
    if (m.role === 'assistant' && m.toolCalls?.length) {
      return {
        role: 'assistant',
        content: m.content || null,
        tool_calls: m.toolCalls.map((t) => ({
          id: t.id,
          type: 'function',
          function: { name: t.name, arguments: JSON.stringify(t.arguments ?? {}) },
        })),
      };
    }
    return { role: m.role, content: m.content };
  });
  const body: Record<string, unknown> = {
    model: p.model,
    messages,
    temperature: o.temperature ?? p.temperature,
    max_tokens: o.maxTokens ?? 4096,
    stream,
  };
  if (o.tools?.length) {
    body.tools = o.tools.map((t) => ({
      type: 'function',
      function: { name: t.name, description: t.description, parameters: t.parameters },
    }));
    body.tool_choice = 'auto';
  }
  if (o.json) body.response_format = { type: 'json_object' };
  return body;
}

function openAiHeaders(p: Resolved): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (p.key) h.Authorization = `Bearer ${p.key}`;
  if (p.kind === 'openrouter') {
    h['HTTP-Referer'] = process.env.JOBER_PUBLIC_URL || 'https://jober.local';
    h['X-Title'] = 'Jober';
  }
  return h;
}

/* -------------------------------- Anthropic -------------------------------- */

function anthropicBody(p: Resolved, o: CompleteOptions, stream: boolean) {
  const system = o.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const messages: Record<string, unknown>[] = [];
  for (const m of o.messages) {
    if (m.role === 'system') continue;
    if (m.role === 'tool') {
      messages.push({
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: m.toolCallId, content: m.content }],
      });
      continue;
    }
    if (m.role === 'assistant' && m.toolCalls?.length) {
      const content: Record<string, unknown>[] = [];
      if (m.content) content.push({ type: 'text', text: m.content });
      for (const t of m.toolCalls) content.push({ type: 'tool_use', id: t.id, name: t.name, input: t.arguments ?? {} });
      messages.push({ role: 'assistant', content });
      continue;
    }
    messages.push({ role: m.role, content: m.content });
  }
  const body: Record<string, unknown> = {
    model: p.model,
    max_tokens: o.maxTokens ?? 4096,
    temperature: o.temperature ?? p.temperature,
    messages,
    stream,
  };
  if (system) body.system = system;
  if (o.tools?.length) {
    body.tools = o.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }));
  }
  return body;
}

/* ---------------------------------- Gemini --------------------------------- */

function geminiBody(o: CompleteOptions) {
  const system = o.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const contents: Record<string, unknown>[] = [];
  for (const m of o.messages) {
    if (m.role === 'system') continue;
    if (m.role === 'tool') {
      contents.push({
        role: 'user',
        parts: [{ functionResponse: { name: m.name || 'tool', response: safeParse(m.content) } }],
      });
      continue;
    }
    if (m.role === 'assistant' && m.toolCalls?.length) {
      const parts: Record<string, unknown>[] = [];
      if (m.content) parts.push({ text: m.content });
      for (const t of m.toolCalls) parts.push({ functionCall: { name: t.name, args: t.arguments ?? {} } });
      contents.push({ role: 'model', parts });
      continue;
    }
    contents.push({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] });
  }
  const body: Record<string, unknown> = {
    contents,
    generationConfig: {
      temperature: o.temperature ?? 0.4,
      maxOutputTokens: o.maxTokens ?? 4096,
      ...(o.json ? { responseMimeType: 'application/json' } : {}),
    },
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  if (o.tools?.length) {
    body.tools = [
      {
        functionDeclarations: o.tools.map((t) => ({
          name: t.name,
          description: t.description,
          parameters: stripUnsupported(t.parameters),
        })),
      },
    ];
  }
  return body;
}

/** Gemini's schema subset rejects some JSON-Schema keywords. */
function stripUnsupported(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(stripUnsupported);
  if (schema && typeof schema === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(schema as Record<string, unknown>)) {
      if (['additionalProperties', '$schema', 'default', 'examples', 'exclusiveMinimum', 'exclusiveMaximum'].includes(k)) continue;
      out[k] = stripUnsupported(v);
    }
    return out;
  }
  return schema;
}

function safeParse(s: string): Record<string, unknown> {
  try {
    const v = JSON.parse(s);
    return typeof v === 'object' && v !== null ? v : { result: v };
  } catch {
    return { result: s };
  }
}

/* --------------------------------- complete -------------------------------- */

export async function complete(o: CompleteOptions): Promise<CompleteResult> {
  const p = resolveProvider(o.providerId);

  if (p.family === 'openai') {
    const res = await fetchWithTimeout(`${p.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: openAiHeaders(p),
      body: JSON.stringify(openAiBody(p, o, false)),
    }, o.signal);
    if (!res.ok) throw new Error(`${p.kind}: ${await readError(res)}`);
    const data = await res.json();
    const msg = data.choices?.[0]?.message ?? {};
    const toolCalls: ToolCall[] = (msg.tool_calls ?? []).map((t: Record<string, any>) => ({
      id: t.id,
      name: t.function?.name,
      arguments: safeParse(t.function?.arguments ?? '{}'),
    }));
    return {
      text: typeof msg.content === 'string' ? msg.content : '',
      toolCalls,
      providerId: p.id,
      model: p.model,
      finishReason: data.choices?.[0]?.finish_reason ?? 'stop',
    };
  }

  if (p.family === 'anthropic') {
    const res = await fetchWithTimeout(`${p.baseUrl}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': p.key,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(anthropicBody(p, o, false)),
    }, o.signal);
    if (!res.ok) throw new Error(`anthropic: ${await readError(res)}`);
    const data = await res.json();
    const blocks: Record<string, any>[] = data.content ?? [];
    const text = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('');
    const toolCalls: ToolCall[] = blocks
      .filter((b) => b.type === 'tool_use')
      .map((b) => ({ id: b.id, name: b.name, arguments: b.input ?? {} }));
    return { text, toolCalls, providerId: p.id, model: p.model, finishReason: data.stop_reason ?? 'stop' };
  }

  const url = `${p.baseUrl}/models/${encodeURIComponent(p.model)}:generateContent?key=${encodeURIComponent(p.key)}`;
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(geminiBody(o)),
  }, o.signal);
  if (!res.ok) throw new Error(`gemini: ${await readError(res)}`);
  const data = await res.json();
  const parts: Record<string, any>[] = data.candidates?.[0]?.content?.parts ?? [];
  const text = parts.filter((x) => typeof x.text === 'string').map((x) => x.text).join('');
  const toolCalls: ToolCall[] = parts
    .filter((x) => x.functionCall)
    .map((x, i) => ({ id: `gem_${i}_${Date.now()}`, name: x.functionCall.name, arguments: x.functionCall.args ?? {} }));
  return { text, toolCalls, providerId: p.id, model: p.model, finishReason: data.candidates?.[0]?.finishReason ?? 'STOP' };
}

/* -------------------------- streaming (OpenAI SSE) ------------------------- */

export type StreamEvent =
  | { type: 'text'; value: string }
  | { type: 'tool'; calls: ToolCall[] }
  | { type: 'done'; finishReason: string };

/**
 * True token streaming for OpenAI-compatible endpoints.
 * Other families fall back to a single completion emitted as one chunk, so the
 * agent loop has one uniform contract regardless of provider.
 */
export async function* streamComplete(o: CompleteOptions): AsyncGenerator<StreamEvent> {
  const p = resolveProvider(o.providerId);

  if (p.family !== 'openai') {
    const r = await complete(o);
    if (r.text) yield { type: 'text', value: r.text };
    if (r.toolCalls.length) yield { type: 'tool', calls: r.toolCalls };
    yield { type: 'done', finishReason: r.finishReason };
    return;
  }

  const res = await fetchWithTimeout(`${p.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: openAiHeaders(p),
    body: JSON.stringify(openAiBody(p, o, true)),
  }, o.signal);
  if (!res.ok) throw new Error(`${p.kind}: ${await readError(res)}`);
  if (!res.body) {
    const r = await complete(o);
    if (r.text) yield { type: 'text', value: r.text };
    if (r.toolCalls.length) yield { type: 'tool', calls: r.toolCalls };
    yield { type: 'done', finishReason: r.finishReason };
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const acc = new Map<number, { id: string; name: string; args: string }>();
  let finish = 'stop';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      let json: Record<string, any>;
      try {
        json = JSON.parse(payload);
      } catch {
        continue;
      }
      const choice = json.choices?.[0];
      if (!choice) continue;
      if (choice.finish_reason) finish = choice.finish_reason;
      const delta = choice.delta ?? {};
      if (typeof delta.content === 'string' && delta.content) yield { type: 'text', value: delta.content };
      for (const tc of delta.tool_calls ?? []) {
        const idx = tc.index ?? 0;
        const cur = acc.get(idx) ?? { id: '', name: '', args: '' };
        if (tc.id) cur.id = tc.id;
        if (tc.function?.name) cur.name += tc.function.name;
        if (tc.function?.arguments) cur.args += tc.function.arguments;
        acc.set(idx, cur);
      }
    }
  }

  const calls: ToolCall[] = [...acc.values()]
    .filter((c) => c.name)
    .map((c, i) => ({ id: c.id || `call_${i}_${Date.now()}`, name: c.name, arguments: safeParse(c.args || '{}') }));
  if (calls.length) yield { type: 'tool', calls };
  yield { type: 'done', finishReason: finish };
}

/* ------------------------------- JSON helper ------------------------------- */

export function extractJson<T>(text: string): T | null {
  if (!text) return null;
  const cleaned = text.replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/i, '').trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    /* fall through */
  }
  const start = cleaned.search(/[[{]/);
  if (start === -1) return null;
  const opener = cleaned[start];
  const closer = opener === '{' ? '}' : ']';
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (esc) { esc = false; continue; }
    if (ch === '\\') { esc = true; continue; }
    if (ch === '"') { inStr = !inStr; continue; }
    if (inStr) continue;
    if (ch === opener) depth++;
    else if (ch === closer) {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(cleaned.slice(start, i + 1)) as T;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

export async function completeJson<T>(o: Omit<CompleteOptions, 'json'> & { retries?: number }): Promise<T> {
  const retries = o.retries ?? 1;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const r = await complete({ ...o, json: true, tools: undefined });
    const parsed = extractJson<T>(r.text);
    if (parsed !== null) return parsed;
    lastErr = new Error(`Model did not return valid JSON: ${r.text.slice(0, 200)}`);
  }
  throw lastErr instanceof Error ? lastErr : new Error('JSON parsing failed');
}

export async function testProvider(providerId: string): Promise<{ ok: boolean; note: string; latencyMs: number }> {
  const started = Date.now();
  try {
    const r = await complete({
      providerId,
      messages: [
        { role: 'system', content: 'You are a connection test. Reply with exactly: JOBER OK' },
        { role: 'user', content: 'ping' },
      ],
      maxTokens: 20,
      temperature: 0,
    });
    const latencyMs = Date.now() - started;
    const ok = Boolean(r.text);
    return { ok, note: ok ? `${r.model} replied "${r.text.trim().slice(0, 40)}"` : 'Empty response', latencyMs };
  } catch (e) {
    return { ok: false, note: e instanceof Error ? e.message : String(e), latencyMs: Date.now() - started };
  }
}
