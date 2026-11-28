import { NextRequest } from 'next/server';
import { getAutomation, updateAutomation, compileAutomation, joberBaseForN8n } from '@/lib/automations';
import { getSettings } from '@/lib/secrets';
import { createWorkflow, setWorkflowActive, N8nApiError, n8nApiConfig, editorUrlFor } from '@/lib/n8n-api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

/** POST { active: boolean } — activate/deactivate in n8n, deploying first if needed. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const a = getAutomation(id);
  if (!a) return Response.json({ error: 'Automation not found.' }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const want = body.active === undefined ? !a.active : Boolean(body.active);

  if (!n8nApiConfig().configured) {
    return Response.json({ error: 'Connect your n8n URL and API key in Settings → n8n first.' }, { status: 400 });
  }

  let workflowId = a.n8nWorkflowId;
  try {
    if (!workflowId) {
      const compiled = compileAutomation({
        id: a.id, name: a.name, recipeId: a.recipeId, config: a.config,
        joberBaseUrl: joberBaseForN8n(), secret: getSettings().n8nCallbackSecret,
      });
      const created = await createWorkflow(compiled.workflow);
      workflowId = created.id ?? null;
      updateAutomation(id, {
        n8nWorkflowId: workflowId,
        n8nWorkflowName: created.name ?? a.name,
        webhookPath: compiled.webhookPath,
        lastDeployedAt: new Date().toISOString(),
      });
    }
    if (!workflowId) throw new Error('n8n did not return a workflow id.');
    await setWorkflowActive(workflowId, want);
    const saved = updateAutomation(id, { active: want, lastError: null });
    return Response.json({
      automation: saved,
      active: want,
      editorUrl: editorUrlFor(workflowId),
      note: want ? 'Automation is live in n8n.' : 'Automation paused in n8n.',
    });
  } catch (e) {
    const err = e instanceof N8nApiError ? e : null;
    const note = err ? `${err.message} ${err.hint}`.trim() : e instanceof Error ? e.message : String(e);
    updateAutomation(id, { lastError: note.slice(0, 500) });
    return Response.json({ error: note }, { status: 502 });
  }
}
