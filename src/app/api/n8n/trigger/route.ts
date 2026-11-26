import { NextRequest } from 'next/server';
import { dispatch, n8nStatus, lastCallbackAt } from '@/lib/n8n';
import { getSettings } from '@/lib/secrets';
import { baseUrlFrom } from '@/lib/agent/tools';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET() {
  const s = getSettings();
  return Response.json({ status: n8nStatus(), callbackUrl: `${baseUrlFrom()}/api/n8n/callback`, lastCallbackAt: lastCallbackAt(), baseUrl: s.n8nBaseUrl });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const event = String(body.event ?? '');
  if (!['job.search', 'application.apply', 'gmail.sync', 'notion.sync'].includes(event)) {
    return Response.json({ error: 'event must be job.search, application.apply, gmail.sync or notion.sync' }, { status: 400 });
  }
  const result = await dispatch(event, { ...(body.payload ?? {}), callbackUrl: `${baseUrlFrom(req)}/api/n8n/callback` });
  return Response.json(result);
}
