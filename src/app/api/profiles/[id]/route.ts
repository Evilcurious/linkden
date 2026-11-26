import { NextRequest } from 'next/server';
import { getProfile, saveProfile, deleteProfile, listProfiles } from '@/lib/store';
import { patchSettings, getSettings } from '@/lib/secrets';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const profile = getProfile(id);
  if (!profile) return new Response('Not found', { status: 404 });
  return Response.json({ profile });
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const profile = saveProfile({ id, label: body.label, data: body.data, isActive: body.isActive });
  if (profile.isActive) patchSettings({ activeProfileId: profile.id });
  return Response.json({ profile, profiles: listProfiles() });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  deleteProfile(id);
  const rest = listProfiles();
  const active = rest.find((p) => p.isActive);
  patchSettings({ activeProfileId: active?.id ?? getSettings().activeProfileId });
  return Response.json({ ok: true, profiles: rest });
}
