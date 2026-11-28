import { NextRequest } from 'next/server';
import { probeModels } from '@/lib/ai/diagnostics';
import { metaFor, isProviderKind } from '@/lib/ai/catalog';
import { providerKey, listProviders } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * List the models an endpoint actually serves, before the provider is saved.
 * Essential for Curiosity (where each "model" is a provider UID), Ollama, LM
 * Studio, vLLM, LiteLLM and Azure — none of which have guessable model ids.
 *
 * Accepts either { providerId } to reuse the stored key, or raw
 * { kind, baseUrl, apiKey } from the unsaved form. The key is never echoed back.
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const kind = String(body.kind ?? 'openai');
  if (!isProviderKind(kind)) {
    return Response.json({ error: `Unknown provider kind "${kind}".` }, { status: 400 });
  }
  const meta = metaFor(kind);

  let key = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  let baseUrl = String(body.baseUrl ?? '').trim() || meta.baseUrl;
  const providerId = typeof body.providerId === 'string' ? body.providerId : '';
  if (providerId) {
    // Fall back to the stored key when the form field was left blank.
    if (!key) key = providerKey(providerId);
    if (!baseUrl) {
      const saved = listProviders().find((p) => p.id === providerId);
      if (saved) baseUrl = saved.baseUrl || meta.baseUrl;
    }
  }

  if (!baseUrl) {
    return Response.json({ error: `Set a base URL first — ${meta.label} has no default endpoint.` }, { status: 400 });
  }

  const probe = await probeModels({ baseUrl, key: key || undefined, model: String(body.model ?? ''), kind });
  return Response.json({
    ok: probe.reachable && probe.models.length > 0,
    models: probe.models,
    reachable: probe.reachable,
    httpStatus: probe.status ?? null,
    note: probe.note,
    hint: probe.hint,
    baseUrl,
    kind,
  });
}
