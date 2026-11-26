import { NextRequest } from 'next/server';
import { listProviders, saveProvider } from '@/lib/store';
import { metaFor } from '@/lib/ai/catalog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json({ providers: listProviders() });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const meta = metaFor(body.kind ?? 'openai');
  const provider = saveProvider({
    label: body.label || meta.label,
    kind: body.kind ?? 'openai',
    baseUrl: body.baseUrl ?? meta.baseUrl,
    model: body.model || meta.defaultModel,
    apiKey: body.apiKey,
    enabled: body.enabled ?? true,
    isDefault: body.isDefault,
    temperature: body.temperature,
  });
  return Response.json({ provider, providers: listProviders() });
}
