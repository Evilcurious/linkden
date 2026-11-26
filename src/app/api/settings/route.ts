import { NextRequest } from 'next/server';
import { getSettings, patchSettings, publicSettings } from '@/lib/secrets';
import { listPlatforms, savePlatform } from '@/lib/store';
import { DEFAULT_PLATFORMS } from '@/lib/jobs/adapters';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json({ settings: publicSettings() });
}

export async function PATCH(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  // Never let a masked/empty secret overwrite a stored one.
  const patch = { ...body };
  for (const key of ['notionToken', 'gmailClientSecret', 'gmailRefreshToken', 'gmailImapPassword', 'n8nCallbackSecret']) {
    if (patch[key] === '' || patch[key] === undefined) delete patch[key];
  }
  patchSettings(patch);

  if (body.installDefaultPlatforms) {
    const existing = listPlatforms();
    let added = 0;
    for (const p of DEFAULT_PLATFORMS) {
      if (existing.some((e) => e.name.toLowerCase() === p.name.toLowerCase())) continue;
      savePlatform({ name: p.name, url: p.url, adapter: p.adapter, enabled: p.enabled, notes: p.notes, config: p.config ?? {} });
      added++;
    }
    return Response.json({ settings: publicSettings(), platformsAdded: added });
  }
  return Response.json({ settings: publicSettings(), active: getSettings().activeProfileId });
}
