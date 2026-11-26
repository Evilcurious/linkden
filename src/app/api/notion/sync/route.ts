import { NextRequest } from 'next/server';
import { syncJobsToNotion, pullStatusesFromNotion, notionStatus, testNotion, provisionDatabase } from '@/lib/notion';
import { getSettings } from '@/lib/secrets';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

function authorised(req: NextRequest): boolean {
  const secret = req.headers.get('x-jober-secret');
  if (secret && secret === getSettings().n8nCallbackSecret) return true;
  const origin = req.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.get('host');
  } catch {
    return false;
  }
}

export async function GET() {
  return Response.json({ status: notionStatus() });
}

export async function POST(req: NextRequest) {
  if (!authorised(req)) return new Response(JSON.stringify({ error: 'Unauthorised' }), { status: 401 });
  const body = await req.json().catch(() => ({}));
  if (body.test) return Response.json({ test: await testNotion(), status: notionStatus() });
  if (body.provision) {
    try {
      const res = await provisionDatabase();
      return Response.json({ ...res, status: notionStatus() });
    } catch (e) {
      return Response.json({ error: e instanceof Error ? e.message : String(e), status: notionStatus() }, { status: 400 });
    }
  }
  const direction = String(body.direction ?? 'push');
  const out: Record<string, unknown> = {};
  if (direction === 'push' || direction === 'both') out.push = await syncJobsToNotion({ limit: body.limit ? Number(body.limit) : 100 });
  if (direction === 'pull' || direction === 'both') out.pull = await pullStatusesFromNotion();
  return Response.json({ ...out, status: notionStatus() });
}
