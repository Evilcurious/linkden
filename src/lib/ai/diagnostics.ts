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
/** How to start each self-hosted server, so a refused connection is actionable. */
const LOCAL_SERVERS: Record<string, { port: string; start: string }> = {
  lmstudio: { port: '1234', start: 'In LM Studio open the Developer tab, load a model, and click Start Server.' },
  vllm: { port: '8000', start: 'Start it with `vllm serve MODEL --host 0.0.0.0 --port 8000`.' },
  llamacpp: { port: '8080', start: 'Start it with `llama-server -m model.gguf --host 0.0.0.0 --port 8080`.' },
  jan: { port: '1337', start: 'In Jan open Settings → Local API Server and start it.' },
  litellm: { port: '4000', start: 'Start the proxy with `litellm --config config.yaml --port 4000`.' },
  'curiosity-spark': { port: '8080', start: 'Start Curiosity Spark and load a model in its Discover tab.' },
};

export function describeNetworkError(e: unknown, ctx: { baseUrl: string; kind?: string; timeoutMs?: number }): Diagnosis {
  const err = e as { name?: string; message?: string; cause?: { code?: string; message?: string; errno?: number } };
  const code = err?.cause?.code ?? '';
  const raw = err?.message ?? String(e);
  const host = hostOf(ctx.baseUrl);
  const isLoopback = LOOPBACK.test(host);
  const inContainer = runningInContainer();
  const ollama = ctx.kind === 'ollama' || /:11434/.test(ctx.baseUrl);

  const localStart = LOCAL_SERVERS[ctx.kind ?? ''];
  const localHint = localStart
    ? inContainer && isLoopback
      ? `Jober is in a container, so 127.0.0.1 is the container itself. Point the base URL at http://host.docker.internal:${localStart.port}/v1 (Docker Desktop) or the host's LAN IP, and make the server listen on 0.0.0.0. ${localStart.start}`
      : `${localStart.start} Then check it with \`curl ${ctx.baseUrl}/models\`. If it runs on another machine, use that machine's IP and bind the server to 0.0.0.0.`
    : '';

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
        hint: ollama ? ollamaHint : localHint || `Nothing is serving ${ctx.baseUrl}. Check the port and that the service is running. From inside Docker, 127.0.0.1 is the container itself.`,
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
        hint: ollama ? ollamaHint : localHint || 'The address is not reachable from the machine running Jober. Check firewalls and whether the host is on a different network.',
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

function isCuriosityRouter(kind?: string): boolean {
  return kind === 'curiosity' || kind === 'curiosity-anthropic';
}

function authHint(kind: string | undefined, baseUrl: string): string {
  if (kind === 'ollama') return 'Ollama needs no API key. Clear the key field, and make sure OLLAMA_HOST allows this client.';
  if (isCuriosityRouter(kind)) {
    return 'Curiosity expects a workspace endpoint token from Manage → Access → Tokens (it acts as the chosen user). A browser session cookie or an upstream provider key will not work here.';
  }
  if (kind === 'curiosity-spark') return 'Spark keys start with sk-spark- and are created in the Spark console. Regenerate one if this was rotated.';
  if (kind === 'azure') return `Azure uses the api-key header, which Jober sends for you. Copy KEY 1 from the Azure resource (current endpoint: ${baseUrl}).`;
  if (kind === 'litellm') return 'If your LiteLLM proxy sets a master key, use that as the API key here; otherwise clear the field.';
  return 'Check the API key is correct, unexpired, and has credit. Some gateways also require the key to match the model you selected.';
}

export function explainHttpStatus(status: number, body: string, ctx: { kind?: string; baseUrl: string }): Diagnosis {
  const base = `${status}: ${body.slice(0, 240)}`;
  if (status === 401 || status === 403) {
    // "Missing Authentication header" is not a rejected key — no header was sent
    // at all, which means Jober had no usable key for this provider.
    if (/missing authentication header|missing authorization|no auth credentials|missing api key|api key not found|unauthorized.*no key/i.test(body)) {
      return {
        note: `The provider received no API key (${status}). ${body.slice(0, 160)}`,
        hint: 'This request went out without an Authorization header, so it is not a wrong or expired key — Jober had no usable key to send. Either none is saved for this provider, or one is saved but cannot be decrypted because the encryption secret changed (data/.app-secret or JOBER_APP_SECRET). Open the provider and paste the key again; the card shows "stored, cannot decrypt" in the second case.',
      };
    }
    return {
      note: `Authentication rejected (${status}). ${body.slice(0, 160)}`,
      hint: authHint(ctx.kind, ctx.baseUrl),
    };
  }
  if (status === 404) {
    const curiosity = isCuriosityRouter(ctx.kind);
    return {
      note: `Not found (404). ${body.slice(0, 160)}`,
      hint: curiosity
        ? /model_not_found/.test(body)
          ? 'Curiosity could not resolve that model. Each "model" is the UID of a provider configured in the workspace (an unambiguous display name also works). Use Fetch models to copy a real UID.'
          : `Check the router path. It must be https://YOUR-SERVER/llm-router/openai/v1 for the OpenAI protocol, or …/llm-router/anthropic/v1 for the Anthropic one (current: ${ctx.baseUrl}).`
        : ctx.kind === 'azure'
          ? `Azure needs the deployment-scoped path https://RESOURCE.openai.azure.com/openai/deployments/DEPLOYMENT, and Model must be the deployment name (current: ${ctx.baseUrl}).`
          : `Either the path or the model is wrong. The base URL normally ends in /v1 (current: ${ctx.baseUrl}). Use Diagnose to list the models this server offers.`,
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
  if (status === 503 && isCuriosityRouter(ctx.kind)) {
    return {
      note: `Curiosity resolved the model but cannot serve it (503). ${body.slice(0, 160)}`,
      hint: 'The provider behind that UID is disabled, missing its own API key, or its upstream is down. Open Manage → AI → LLM Providers in Curiosity and test it there.',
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
export function modelsUrlFor(opts: { baseUrl: string; kind?: string }): string {
  const base = opts.baseUrl.replace(/\/+$/, '');
  if (opts.kind === 'azure') {
    // Deployment-scoped path → resource-scoped model list.
    const root = base.replace(/\/openai\/deployments\/.*$/, '/openai');
    const version = process.env.JOBER_AZURE_API_VERSION || '2024-10-21';
    return `${root}/models?api-version=${version}`;
  }
  return `${base}/models`;
}

export async function probeModels(opts: { baseUrl: string; key?: string; model: string; kind?: string; timeoutMs?: number }): Promise<ModelProbe> {
  const url = modelsUrlFor(opts);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 15000);
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (opts.key) {
      if (opts.kind === 'azure') headers['api-key'] = opts.key;
      else headers.Authorization = `Bearer ${opts.key}`;
    }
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
      const byKind: Record<string, string> = {
        ollama: 'Ollama has no models downloaded yet. Run `ollama pull llama3.1` on the Ollama machine.',
        'curiosity-spark': 'Spark has no model loaded. Add one under Discover in the Spark console, then Fetch models again.',
        curiosity: 'The Curiosity workspace has no LLM provider configured, or the token lacks the OpenAI-compatible API claim. Check Manage → AI → LLM Providers and Manage → Access → Tokens.',
        lmstudio: 'LM Studio has no model loaded. Load a model, then start the server in the Developer tab.',
        jan: 'Jan has no model downloaded, or its local API server is off. Enable it in Jan settings.',
        vllm: 'vLLM is running but serving no model. Start it with `vllm serve MODEL`.',
      };
      return {
        reachable: true,
        status: res.status,
        models: [],
        modelKnown: null,
        note: 'Endpoint reachable, but it listed no models.',
        hint: byKind[opts.kind ?? ''] ?? 'This endpoint may not implement /models. That is not fatal — the chat test is the real check.',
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
      hint: known
        ? undefined
        : isCuriosityRouter(opts.kind)
          ? `Curiosity advertises each configured provider as a "model" whose id is its UID. Use one of: ${models.slice(0, 8).join(', ')}${models.length > 8 ? ', …' : ''}`
          : `Pick one of: ${models.slice(0, 8).join(', ')}${models.length > 8 ? ', …' : ''}`,
    };
  } catch (e) {
    const d = describeNetworkError(e, { baseUrl: opts.baseUrl, kind: opts.kind, timeoutMs: opts.timeoutMs });
    return { reachable: false, models: [], modelKnown: null, note: d.note, hint: d.hint };
  } finally {
    clearTimeout(timer);
  }
}
