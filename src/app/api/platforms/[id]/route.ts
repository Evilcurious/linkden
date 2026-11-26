import { NextRequest } from 'next/server';
import { listPlatforms, savePlatform, deletePlatform } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const platform = savePlatform({ id, ...body });
  return Response.json({ platform, platforms: listPlatforms() });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  deletePlatform(id);
  return Response.json({ ok: true, platforms: listPlatforms() });
}
