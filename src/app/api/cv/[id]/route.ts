import { NextRequest } from 'next/server';
import { getCv, getJob, getProfile } from '@/lib/store';
import { improveCv } from '@/lib/ai/cv';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const cv = getCv(id);
  if (!cv) return new Response('Not found', { status: 404 });
  return Response.json({ cv, job: cv.jobId ? getJob(cv.jobId) : null, profile: getProfile(cv.profileId ?? undefined) ?? null });
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  if (!body.instructions) return new Response(JSON.stringify({ error: 'instructions required' }), { status: 400 });
  try {
    const cv = await improveCv(id, String(body.instructions));
    return Response.json({ cv });
  } catch (e) {
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }), { status: 400 });
  }
}
