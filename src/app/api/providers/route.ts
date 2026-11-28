import { NextRequest } from 'next/server';
import { listProviders, saveProvider } from '@/lib/store';
import { metaFor, isProviderKind } from '@/lib/ai/catalog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json({ providers: listProviders() });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const kind = String(body.kind ?? 'openai');
  if (!isProviderKind(kind)) {
    return Response.json({ error: `Unknown provider kind "${kind}".` }, { status: 400 });
  }
  const meta = metaFor(kind);
  const baseUrl = String(body.baseUrl ?? '').trim() || meta.baseUrl;
  if (!baseUrl) {
    return Response.json({ error: `${meta.label} needs a base URL — it has no default endpoint.` }, { status: 400 });
  }
  const model = String(body.model ?? '').trim() || meta.defaultModel;
  if (!model) {
    return Response.json({
      error: `${meta.label} has no default model id. Use "Fetch models" to list what your endpoint serves, then pick one.`,
    }, { status: 400 });
  }
  const provider = saveProvider({
    label: body.label || meta.label,
    kind,
    baseUrl,
    model,
    apiKey: body.apiKey,
    enabled: body.enabled ?? true,
    isDefault: body.isDefault,
    temperature: body.temperature,
  });
  return Response.json({ provider, providers: listProviders() });
}
