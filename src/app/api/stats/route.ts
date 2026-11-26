import { buildStats } from '@/lib/stats';
import { recentRuns } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json({ stats: buildStats(), runs: recentRuns(12) });
}
