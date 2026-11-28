import { NextRequest } from 'next/server';
import { listExecutions, N8nApiError, n8nApiConfig } from '@/lib/n8n-api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** GET ?workflowId=&limit= — recent n8n runs, for the Automations page. */
export async function GET(req: NextRequest) {
  if (!n8nApiConfig().configured) {
    return Response.json({ executions: [], note: 'n8n is not connected.' });
  }
  const workflowId = req.nextUrl.searchParams.get('workflowId') ?? undefined;
  const limit = Number(req.nextUrl.searchParams.get('limit') ?? 20);
  try {
    const executions = await listExecutions({ workflowId, limit });
    return Response.json({
      executions: executions.map((e) => ({
        id: e.id,
        status: e.status ?? (e.finished ? 'success' : 'running'),
        mode: e.mode,
        startedAt: e.startedAt,
        stoppedAt: e.stoppedAt,
        workflowId: e.workflowId,
        durationMs: e.startedAt && e.stoppedAt ? new Date(e.stoppedAt).getTime() - new Date(e.startedAt).getTime() : null,
      })),
    });
  } catch (e) {
    const err = e instanceof N8nApiError ? e : null;
    return Response.json({ executions: [], error: err ? `${err.message} ${err.hint}`.trim() : String(e) }, { status: 200 });
  }
}
