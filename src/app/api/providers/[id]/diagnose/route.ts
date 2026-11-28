import { NextRequest } from 'next/server';
import { resolveProvider, testProvider } from '@/lib/ai/client';
import { providerKeyStatus } from '@/lib/store';
import { probeModels, runningInContainer, hostOf } from '@/lib/ai/diagnostics';
import { metaFor } from '@/lib/ai/catalog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 180;

/**
 * Full provider diagnosis: is the host reachable, does /models answer, is the
 * configured model actually offered, and does a real completion work.
 * Separates "wrong URL" from "wrong model" from "server down" from "budget too small".
 */
export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  let p;
  try {
    p = resolveProvider(id);
  } catch {
    return Response.json({ error: 'Provider not found.' }, { status: 404 });
  }

  const meta = metaFor(p.kind);
  const keyStatus = providerKeyStatus(id);
  const probe = await probeModels({ baseUrl: p.baseUrl, key: p.key, model: p.model, kind: p.kind });
  const chat = await testProvider(id);

  const host = hostOf(p.baseUrl);
  const loopback = /^(localhost|127\.0\.0\.1|\[::1\]|::1)$/i.test(host);
  const fallbackPort: Record<string, string> = { ollama: '11434', lmstudio: '1234', vllm: '8000', llamacpp: '8080', 'curiosity-spark': '8080', litellm: '4000', jan: '1337' };
  let port = fallbackPort[p.kind] ?? '11434';
  try { port = new URL(p.baseUrl).port || port; } catch { /* keep fallback */ }
  const containerWarning = loopback && runningInContainer()
    ? `Jober is running in a container, so "${host}" refers to the container itself. If the model server runs on your host or another machine, use http://host.docker.internal:${port}/v1 or its LAN IP.`
    : null;

  const keyDetail = keyStatus === 'ok'
    ? 'Stored and decrypted successfully'
    : keyStatus === 'undecryptable'
      ? 'A key is stored but cannot be decrypted with the current app secret'
      : meta.needsKey
        ? 'No key stored — requests would carry no Authorization header'
        : 'No key needed for this provider';
  const keyCheckOk = keyStatus === 'ok' || !meta.needsKey;

  const checks = [
    { label: 'Base URL', ok: Boolean(p.baseUrl), detail: p.baseUrl || '(empty)' },
    { label: 'API key', ok: keyCheckOk, detail: keyDetail },
    { label: 'Host reachable', ok: probe.reachable, detail: probe.note },
    {
      label: 'Model available',
      // Only claim OK when the server actually confirmed it.
      ok: probe.modelKnown === true,
      detail: probe.modelKnown === false
        ? `"${p.model}" is not offered by this endpoint`
        : probe.modelKnown === true
          ? `"${p.model}" confirmed by the server`
          : `Could not verify "${p.model}" — the model list was unavailable`,
    },
    { label: 'Completion', ok: chat.ok, detail: chat.note },
  ];

  // probe and chat often produce the same advice for a dead host — show it once.
  const keyHint = keyStatus === 'undecryptable'
    ? 'Restore the original data/.app-secret (or JOBER_APP_SECRET) that this database was encrypted with, or paste the API key again. Back up data/jober.db and data/.app-secret together — one without the other cannot restore your keys.'
    : null;
  const hints = [...new Set([keyHint, containerWarning, probe.hint, chat.hint].filter(Boolean) as string[])];

  return Response.json({
    providerId: id,
    kind: p.kind,
    family: meta.family,
    baseUrl: p.baseUrl,
    model: p.model,
    needsKey: meta.needsKey,
    keySet: Boolean(p.key),
    keyStatus,
    reachable: probe.reachable,
    httpStatus: probe.status ?? null,
    models: probe.models,
    modelKnown: probe.modelKnown,
    inContainer: runningInContainer(),
    loopback,
    checks,
    chat,
    ok: probe.reachable && chat.ok && probe.modelKnown !== false,
    hint: hints.join('\n\n') || undefined,
  });
}
