/**
 * Provider diagnostics.
 *
 * Two field failures motivated this module:
 *
 *   "fetch failed (10ms)"      — Node's fetch throws a bare TypeError; the useful
 *                                part lives in `error.cause.code`. 10ms means the
 *                                socket was refused, not a timeout.
 *
 *   "Empty response (24529ms)" — a reasoning model returned HTTP 200 with
 *                                message.content = null (text in reasoning_content)
 *                                and finish_reason = "length", because the test
 *                                only granted 20 completion tokens.
 *
 * Pure helpers only — this file must not import client.ts (client imports it).
 */

export type Diagnosis = { note: string; hint?: string };

const LOOPBACK = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|::1)$/i;

export function hostOf(baseUrl: string): string {
  try { return new URL(baseUrl).hostname; } catch { return ''; }
}

/** True when Jober itself is inside a container, so loopback means the container. */
export function runningInContainer(): boolean {
  if (process.env.JOBER_INTERNAL_URL || process.env.JOBER_CONTAINER === '1') return true;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('node:fs') as typeof import('node:fs');
    if (fs.existsSync('/.dockerenv')) return true;
    const cgroup = fs.readFileSync('/proc/1/cgroup', 'utf8');
    return /docker|containerd|kubepods|lxc/.test(cgroup);
  } catch {
    return false;
  }
}

/**
 * Turn a thrown fetch error into something a person can act on.
 * Node puts the real reason in `cause` (ECONNREFUSED, ENOTFOUND, …).
 */
export function describeNetworkError(e: unknown, ctx: { baseUrl: string; kind?: string; timeoutMs?: number }): Diagnosis {
  const err = e as { name?: string; message?: string; cause?: { code?: string; message?: string; errno?: number } };
  const code = err?.cause?.code ?? '';
  const raw = err?.message ?? String(e);
  const host = hostOf(ctx.baseUrl);
  const isLoopback = LOOPBACK.test(host);
  const inContainer = runningInContainer();
  const ollama = ctx.kind === 'ollama' || /:11434/.test(ctx.baseUrl);

  const ollamaHint = inContainer && isLoopback
    ? `Jober is running in a container, so 127.0.0.1 points at the container — not the machine where Ollama runs. Use http://host.docker.internal:11434/v1 (Docker Desktop) or the host's LAN IP, e.g. http://192.168.1.20:11434/v1. Start Ollama with OLLAMA_HOST=0.0.0.0 so it accepts non-loopback connections.`
    : `Start Ollama on the machine running Jober: \`ollama serve\`, then \`ollama pull llama3.1\`. Check it with \`curl http://127.0.0.1:11434/api/tags\`. If Ollama is on another machine, use its IP and set OLLAMA_HOST=0.0.0.0 there.`;

  if (err?.name === 'AbortError' || /aborted|timeout/i.test(raw)) {
    return {
      note: `Timed out after ${Math.round((ctx.timeoutMs ?? 120000) / 1000)}s waiting for ${host || 'the provider'}.`,
      hint: ollama
        ? 'The model may still be loading into memory. Try again, or use a smaller model. Raise JOBER_AI_TIMEOUT_MS if your hardware is slow.'
        : 'The endpoint accepted the connection but never finished. Free proxies are often slow or queued — retry, or raise JOBER_AI_TIMEOUT_MS.',
    };
  }

  switch (code) {
    case 'ECONNREFUSED':
      return {
        note: `Connection refused by ${host || ctx.baseUrl} — nothing is listening on that port.`,
        hint: ollama ? ollamaHint : `Nothing is serving ${ctx.baseUrl}. Check the port and that the service is running. From inside Docker, 127.0.0.1 is the container itself.`,
      };
    case 'ENOTFOUND':
    case 'EAI_AGAIN':
      return {
        note: `Could not resolve the hostname "${host}".`,
        hint: 'Check the URL for typos and that DNS works on the machine running Jober. Inside Docker, use the compose service name (e.g. http://ollama:11434/v1).',
      };
    case 'EHOSTUNREACH':
    case 'ENETUNREACH':
      return {
        note: `No route to ${host}.`,
        hint: ollama ? ollamaHint : 'The address is not reachable from the machine running Jober. Check firewalls and whether the host is on a different network.',
      };
    case 'ETIMEDOUT':
      return {
        note: `Connection to ${host} timed out.`,
        hint: 'A firewall is probably dropping the packets. Check the port is open and the host is up.',
      };
    case 'CERT_HAS_EXPIRED':
    case 'DEPTH_ZERO_SELF_SIGNED_CERT':
    case 'SELF_SIGNED_CERT_IN_CHAIN':
    case 'UNABLE_TO_VERIFY_LEAF_SIGNATURE':
    case 'ERR_TLS_CERT_ALTNAME_INVALID':
      return {
        note: `TLS certificate for ${host} was rejected (${code}).`,
        hint: 'Use a valid certificate (Caddy does this automatically), or plain http:// on a trusted private network. Do not disable TLS verification.',
      };
    case 'ECONNRESET':
      return {
        note: `Connection to ${host} was reset mid-request.`,
        hint: 'Common with free proxies and rate limits. Retry; if it persists the endpoint is likely closing long requests.',
      };
    case 'EPROTO':
    case 'ERR_SSL_WRONG_VERSION_NUMBER':
      return {
        note: `Protocol mismatch talking to ${host}.`,
        hint: 'You are probably using https:// against a plain-HTTP port (or the reverse). Ollama is http:// by default.',
      };
    default:
      break;
  }

  if (/fetch failed/i.test(raw)) {
    return {
      note: `Could not reach ${ctx.baseUrl}${code ? ` (${code})` : ''}.`,
      hint: ollama ? ollamaHint : 'Check the base URL, that the service is running, and that the machine running Jober can reach it.',
    };
  }
  return { note: raw.slice(0, 300) };
}

/* ---------------------------- response extraction -------------------------- */

type AnyMsg = Record<string, unknown>;

/** Pull assistant text out of the many shapes OpenAI-compatible servers return. */
export function extractOpenAiText(msg: AnyMsg | undefined | null): { text: string; reasoning: string } {
  if (!msg) return { text: '', reasoning: '' };

  const fromContent = (c: unknown): string => {
    if (typeof c === 'string') return c;
    if (Array.isArray(c)) {
      return c
        .map((b) => {
          if (typeof b === 'string') return b;
          const o = b as AnyMsg;
          if (typeof o?.text === 'string') return o.text;
          if (typeof o?.content === 'string') return o.content;
          return '';
        })
        .join('');
    }
    if (c && typeof c === 'object') {
      const o = c as AnyMsg;
      if (typeof o.text === 'string') return o.text;
    }
    return '';
  };

  const text = fromContent(msg.content);
  const reasoning = [msg.reasoning_content, msg.reasoning, (msg as AnyMsg).reasoning_details]
    .map((r) => (typeof r === 'string' ? r : Array.isArray(r) ? fromContent(r) : ''))
    .filter(Boolean)
    .join('\n');

  return { text, reasoning };
}

/** Some gateways return an error object with HTTP 200. */
export function embeddedError(data: AnyMsg): string | null {
  const e = data?.error;
  if (!e) return null;
  if (typeof e === 'string') return e;
  const o = e as AnyMsg;
  return String(o.message ?? o.error ?? o.code ?? 'Provider returned an error');
}

/** Explain an empty completion using finish_reason and whatever text did arrive. */
export function explainEmpty(opts: {
  finishReason?: string;
  reasoning: string;
  maxTokens: number;
  kind?: string;
  model: string;
  rawSnippet?: string;
}): Diagnosis {
  const { finishReason, reasoning, maxTokens, model } = opts;

  if (finishReason === 'length') {
    return {
      note: `The model stopped at the ${maxTokens}-token limit before writing an answer (finish_reason: length).`,
      hint: `This is typical of reasoning models — they spend the budget thinking. Jober now grants a larger budget for tests. If it persists, "${model}" may need more room: raise the provider's max tokens, or pick a non-reasoning model.`,
    };
  }
  if (reasoning) {
    return {
      note: 'The model returned reasoning text but no final answer.',
      hint: `"${model}" looks like a reasoning model that puts output in reasoning_content. Jober reads that field, but this response had no answer section. Try a non-reasoning model, or increase the token budget.`,
    };
  }
  if (finishReason === 'content_filter') {
    return { note: 'The provider filtered the response (content_filter).', hint: 'Try a different model or provider.' };
  }
  return {
    note: `The provider returned HTTP 200 with no usable message content${opts.rawSnippet ? `: ${opts.rawSnippet}` : ''}.`,
    hint: `Check that "${model}" exists on this endpoint and that the base URL ends in /v1. Use the Diagnose button to list the models the server actually offers.`,
  };
}

export function explainBadJson(snippet: string, baseUrl: string): Diagnosis {
  const looksHtml = /^\s*(<|<!doctype)/i.test(snippet);
  return {
    note: looksHtml
      ? 'The endpoint returned an HTML page instead of JSON.'
      : `The endpoint returned a non-JSON body: ${snippet.slice(0, 160)}`,
    hint: looksHtml
      ? `That is usually a login page, a proxy error page, or the wrong path. The base URL should be the API root, e.g. https://host/v1 — not the website. Current: ${baseUrl}`
      : 'Confirm the base URL points at an OpenAI-compatible API and that no proxy is rewriting the response.',
  };
}

export function explainHttpStatus(status: number, body: string, ctx: { kind?: string; baseUrl: string }): Diagnosis {
  const base = `${status}: ${body.slice(0, 240)}`;
  if (status === 401 || status === 403) {
    return {
      note: `Authentication rejected (${status}). ${body.slice(0, 160)}`,
      hint: ctx.kind === 'ollama'
        ? 'Ollama needs no API key. Clear the key field, and make sure OLLAMA_HOST allows this client.'
        : 'Check the API key is correct, unexpired, and has credit. Some gateways also require the key to match the model you selected.',
    };
  }
  if (status === 404) {
    return {
      note: `Not found (404). ${body.slice(0, 160)}`,
      hint: `Either the path or the model is wrong. The base URL normally ends in /v1 (current: ${ctx.baseUrl}). Use Diagnose to list the models this server offers.`,
    };
  }
  if (status === 429) {
    return { note: `Rate limited (429). ${body.slice(0, 160)}`, hint: 'Wait and retry, or add a second provider as a fallback. Free tiers throttle aggressively.' };
  }
  if (status === 400 || status === 422) {
    return {
      note: `Request rejected (${status}). ${body.slice(0, 200)}`,
      hint: 'Often an unknown model name or an unsupported parameter. Use Diagnose to check the model list.',
    };
  }
  if (status >= 500) {
    return { note: `Provider server error (${status}). ${body.slice(0, 160)}`, hint: 'The endpoint is failing on its side. Retry later or switch provider.' };
  }
  return { note: base };
}

/* -------------------------------- model probe ------------------------------ */

export type ModelProbe = {
  reachable: boolean;
  status?: number;
  models: string[];
  modelKnown: boolean | null;
  note: string;
  hint?: string;
};

/**
 * GET {base}/models — separates "wrong URL" from "wrong model" from "server down".
 * Ollama and most OpenAI-compatible servers implement it.
 */
export async function probeModels(opts: { baseUrl: string; key?: string; model: string; kind?: string; timeoutMs?: number }): Promise<ModelProbe> {
  const url = `${opts.baseUrl.replace(/\/+$/, '')}/models`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 15000);
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (opts.key) headers.Authorization = `Bearer ${opts.key}`;
    const res = await fetch(url, { headers, signal: ctrl.signal });
    const text = await res.text();

    if (!res.ok) {
      const d = explainHttpStatus(res.status, text, opts);
      return { reachable: true, status: res.status, models: [], modelKnown: null, note: `Endpoint answered, but /models failed. ${d.note}`, hint: d.hint };
    }
    let data: AnyMsg;
    try { data = JSON.parse(text) as AnyMsg; } catch {
      const d = explainBadJson(text, opts.baseUrl);
      return { reachable: true, status: res.status, models: [], modelKnown: null, note: d.note, hint: d.hint };
    }
    const rows = (Array.isArray(data.data) ? data.data : Array.isArray(data.models) ? data.models : []) as AnyMsg[];
    const models = rows
      .map((r) => String((r?.id ?? r?.name ?? (typeof r === 'string' ? r : '')) as string))
      .filter(Boolean)
      .slice(0, 200);

    if (!models.length) {
      return {
        reachable: true,
        status: res.status,
        models: [],
        modelKnown: null,
        note: 'Endpoint reachable, but it listed no models.',
        hint: opts.kind === 'ollama'
          ? 'Ollama has no models downloaded yet. Run `ollama pull llama3.1` on the Ollama machine.'
          : 'This endpoint may not implement /models. That is not fatal — the chat test is the real check.',
      };
    }
    const known = models.includes(opts.model);
    return {
      reachable: true,
      status: res.status,
      models,
      modelKnown: known,
      note: known
        ? `Endpoint reachable. "${opts.model}" is available (${models.length} model${models.length === 1 ? '' : 's'} offered).`
        : `Endpoint reachable, but "${opts.model}" is not in its model list.`,
      hint: known ? undefined : `Pick one of: ${models.slice(0, 8).join(', ')}${models.length > 8 ? ', …' : ''}`,
    };
  } catch (e) {
    const d = describeNetworkError(e, { baseUrl: opts.baseUrl, kind: opts.kind, timeoutMs: opts.timeoutMs });
    return { reachable: false, models: [], modelKnown: null, note: d.note, hint: d.hint };
  } finally {
    clearTimeout(timer);
  }
}
