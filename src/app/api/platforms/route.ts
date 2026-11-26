import { NextRequest } from 'next/server';
import { listPlatforms, savePlatform } from '@/lib/store';
import { DEFAULT_PLATFORMS } from '@/lib/jobs/adapters';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json({ platforms: listPlatforms() });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  if (body.installDefaults) {
    const existing = listPlatforms();
    let added = 0;
    for (const p of DEFAULT_PLATFORMS) {
      if (existing.some((e) => e.name.toLowerCase() === p.name.toLowerCase())) continue;
      savePlatform({ name: p.name, url: p.url, adapter: p.adapter, enabled: p.enabled, notes: p.notes, config: p.config ?? {} });
      added++;
    }
    return Response.json({ platforms: listPlatforms(), added });
  }
  const platform = savePlatform({
    name: body.name,
    url: body.url,
    adapter: body.adapter ?? 'custom',
    enabled: body.enabled ?? true,
    config: body.config ?? {},
    notes: body.notes,
    apiKey: body.apiKey,
  });
  return Response.json({ platform, platforms: listPlatforms() });
}
