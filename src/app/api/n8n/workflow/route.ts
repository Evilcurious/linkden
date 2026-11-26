import { NextRequest } from 'next/server';
import { buildWorkflow } from '@/lib/n8n-workflow';
import { getSettings } from '@/lib/secrets';
import { baseUrlFrom } from '@/lib/agent/tools';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const s = getSettings();
  const workflow = buildWorkflow({
    baseUrl: baseUrlFrom(req),
    secret: s.n8nCallbackSecret,
    browserServiceUrl: String(req.nextUrl.searchParams.get('browser') || process.env.JOBER_BROWSER_URL || 'http://jober-browser:8080'),
    gmailMinutes: Number(req.nextUrl.searchParams.get('gmailMinutes') || 30),
    notionMinutes: Number(req.nextUrl.searchParams.get('notionMinutes') || 60),
  });
  if (req.nextUrl.searchParams.get('preview') === '1') return Response.json({ workflow });
  return new Response(JSON.stringify(workflow, null, 2), {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': 'attachment; filename="jober-n8n-workflow.json"',
    },
  });
}
