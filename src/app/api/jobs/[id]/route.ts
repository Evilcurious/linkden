import { NextRequest } from 'next/server';
import { getJob, updateJob, getApplicationForJob } from '@/lib/store';
import { hydrateJobDescription } from '@/lib/jobs/search';
import { scoreJobs } from '@/lib/ai/match';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const job = getJob(id);
  if (!job) return new Response('Not found', { status: 404 });
  if (req.nextUrl.searchParams.get('hydrate') === '1') {
    const description = await hydrateJobDescription(job);
    return Response.json({ job: { ...getJob(id)!, description }, application: getApplicationForJob(id) ?? null });
  }
  return Response.json({ job, application: getApplicationForJob(id) ?? null });
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  if (body.rescore) {
    const res = await scoreJobs({ jobIds: [id], force: true });
    return Response.json({ job: getJob(id), scoring: res });
  }
  const job = updateJob(id, body);
  return Response.json({ job });
}
