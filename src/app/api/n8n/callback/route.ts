import { NextRequest } from 'next/server';
import { handleCallback, markCallback, type N8nCallback } from '@/lib/n8n';
import { buildStats } from '@/lib/stats';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as N8nCallback;
  const result = handleCallback(body);
  if (!result.ok) return Response.json(result, { status: 400 });
  markCallback();
  return Response.json({ ...result, stats: buildStats() });
}

export async function GET() {
  return Response.json({ ok: true, hint: 'POST { secret, event, applicationId, status, liveUrl, filledFields } to this endpoint from n8n.' });
}
