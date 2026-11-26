import { NextRequest } from 'next/server';
import { scoreJobs } from '@/lib/ai/match';
import { listJobs } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const res = await scoreJobs({
    jobIds: Array.isArray(body.jobIds) ? body.jobIds : undefined,
    limit: body.limit ? Number(body.limit) : 25,
    force: Boolean(body.force),
    profileId: body.profileId,
  });
  return Response.json({ ...res, jobs: listJobs({ limit: 200 }) });
}
