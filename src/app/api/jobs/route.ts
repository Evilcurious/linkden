import { NextRequest } from 'next/server';
import { listJobs } from '@/lib/store';
import { searchJobs } from '@/lib/jobs/search';
import { scoreJobs } from '@/lib/ai/match';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const jobs = listJobs({
    status: p.get('status') ?? 'all',
    q: p.get('q') ?? undefined,
    minScore: p.get('minScore') ? Number(p.get('minScore')) : undefined,
    platformId: p.get('platformId') ?? undefined,
    limit: p.get('limit') ? Number(p.get('limit')) : 200,
  });
  return Response.json({ jobs });
}

/** POST = run a discovery pass (and optionally score the results). */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const outcome = await searchJobs({
    query: {
      keywords: body.keywords || undefined,
      location: body.location || undefined,
      remoteOnly: typeof body.remoteOnly === 'boolean' ? body.remoteOnly : undefined,
      limit: body.limit ? Number(body.limit) : undefined,
      postedWithinDays: body.postedWithinDays ? Number(body.postedWithinDays) : undefined,
    },
    platformIds: Array.isArray(body.platformIds) ? body.platformIds : undefined,
    profileId: body.profileId,
  });
  let scoring = null;
  if (body.score !== false && outcome.touchedIds.length) {
    scoring = await scoreJobs({ jobIds: outcome.touchedIds.slice(0, body.scoreLimit ? Number(body.scoreLimit) : 40), force: true });
  }
  return Response.json({
    query: outcome.query,
    outcomes: outcome.outcomes,
    usedDemo: outcome.usedDemo,
    scoring: scoring ? { scored: scoring.scored, usedAi: scoring.usedAi } : null,
    jobs: listJobs({ limit: 200 }),
  });
}
