import { NextRequest } from 'next/server';
import { syncGmail, gmailStatus, listMail, testGmail } from '@/lib/gmail';
import { getSettings } from '@/lib/secrets';
import { buildStats } from '@/lib/stats';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

function authorised(req: NextRequest): boolean {
  const secret = req.headers.get('x-jober-secret');
  if (secret && secret === getSettings().n8nCallbackSecret) return true;
  const host = req.headers.get('host');
  const origin = req.headers.get('origin');
  if (!origin) return true; // server-to-server / same-origin fetch without Origin
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function GET() {
  return Response.json({ status: gmailStatus(), messages: listMail({ limit: 50, relevantOnly: true }) });
}

export async function POST(req: NextRequest) {
  if (!authorised(req)) return new Response(JSON.stringify({ error: 'Unauthorised' }), { status: 401 });
  const body = await req.json().catch(() => ({}));
  if (body.test) return Response.json({ test: await testGmail(), status: gmailStatus() });
  const result = await syncGmail({ days: body.days ? Number(body.days) : undefined, max: body.max ? Number(body.max) : undefined });
  return Response.json({ ...result, status: gmailStatus(), stats: buildStats() });
}
