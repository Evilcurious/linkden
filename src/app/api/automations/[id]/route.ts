import { NextRequest } from 'next/server';
import {
  getAutomation, updateAutomation, deleteAutomation, compileAutomation,
  joberBaseForN8n, normaliseConfig, runUrlFor,
} from '@/lib/automations';
import { getSettings } from '@/lib/secrets';
import { updateWorkflow, deleteWorkflow, setWorkflowActive, N8nApiError, editorUrlFor, n8nApiConfig } from '@/lib/n8n-api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const a = getAutomation(id);
  if (!a) return Response.json({ error: 'Automation not found.' }, { status: 404 });
  const compiled = compileAutomation({
    id: a.id, name: a.name, recipeId: a.recipeId, config: a.config,
    joberBaseUrl: joberBaseForN8n(), secret: 'REPLACE_WITH_YOUR_JOBER_CALLBACK_SECRET',
  });
  return Response.json({
    automation: { ...a, runUrl: runUrlFor(a), editorUrl: a.n8nWorkflowId ? editorUrlFor(a.n8nWorkflowId) : null },
    preview: compiled.workflow,
    steps: compiled.steps,
  });
}

/** PATCH = edit and re-deploy. Body: { name?, config?, deploy?: boolean } */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const a = getAutomation(id);
  if (!a) return Response.json({ error: 'Automation not found.' }, { status: 404 });
  const body = await req.json().catch(() => ({}));

  const name = body.name !== undefined ? String(body.name).trim() || a.name : a.name;
  const config = body.config !== undefined ? normaliseConfig(a.recipeId, { ...a.config, ...body.config }) : a.config;
  updateAutomation(id, { name, config });

  if (body.deploy === false || !a.n8nWorkflowId) {
    return Response.json({ automation: getAutomation(id), deployed: false, note: 'Saved. Deploy to push the change to n8n.' });
  }
  if (!n8nApiConfig().configured) {
    return Response.json({ automation: getAutomation(id), deployed: false, note: 'Saved locally. Connect n8n to push the change.' });
  }

  const compiled = compileAutomation({
    id, name, recipeId: a.recipeId, config,
    joberBaseUrl: joberBaseForN8n(), secret: getSettings().n8nCallbackSecret,
  });

  try {
    await updateWorkflow(a.n8nWorkflowId, compiled.workflow);
    // n8n deactivates a workflow on update in some versions — restore the desired state.
    let active = a.active;
    try {
      await setWorkflowActive(a.n8nWorkflowId, a.active);
      active = a.active;
    } catch { /* leave as-is */ }
    const saved = updateAutomation(id, {
      webhookPath: compiled.webhookPath,
      n8nWorkflowName: name,
      active,
      lastDeployedAt: new Date().toISOString(),
      lastError: null,
    });
    return Response.json({ automation: saved, deployed: true, note: 'Updated in n8n.' });
  } catch (e) {
    const err = e instanceof N8nApiError ? e : null;
    const note = err ? `${err.message} ${err.hint}`.trim() : e instanceof Error ? e.message : String(e);
    updateAutomation(id, { lastError: note.slice(0, 500) });
    return Response.json({ automation: getAutomation(id), deployed: false, error: note }, { status: 502 });
  }
}

/** DELETE ?remote=1 also removes the workflow from n8n. */
export async function DELETE(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const a = getAutomation(id);
  if (!a) return Response.json({ error: 'Automation not found.' }, { status: 404 });
  const remote = req.nextUrl.searchParams.get('remote') === '1';
  let note = 'Automation removed from Jober.';
  if (remote && a.n8nWorkflowId && n8nApiConfig().configured) {
    try {
      await deleteWorkflow(a.n8nWorkflowId);
      note = 'Automation removed from Jober and deleted in n8n.';
    } catch (e) {
      note = `Removed from Jober, but n8n delete failed: ${e instanceof Error ? e.message : String(e)}`;
    }
  } else if (a.n8nWorkflowId) {
    note = 'Removed from Jober. The workflow still exists in n8n.';
  }
  deleteAutomation(id);
  return Response.json({ ok: true, note });
}
