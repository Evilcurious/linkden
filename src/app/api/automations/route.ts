import { NextRequest } from 'next/server';
import {
  RECIPES, listAutomations, createAutomation, updateAutomation, getAutomation,
  compileAutomation, joberBaseForN8n, runUrlFor, normaliseConfig,
} from '@/lib/automations';
import { getSettings } from '@/lib/secrets';
import { createWorkflow, setWorkflowActive, N8nApiError, n8nApiConfig, editorUrlFor } from '@/lib/n8n-api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function GET() {
  const { configured } = n8nApiConfig();
  const automations = listAutomations().map((a) => ({
    ...a,
    runUrl: runUrlFor(a),
    editorUrl: a.n8nWorkflowId ? editorUrlFor(a.n8nWorkflowId) : null,
  }));
  return Response.json({ automations, recipes: RECIPES, n8nConnected: configured });
}

/**
 * POST = create an automation and (by default) deploy it straight to n8n.
 * Body: { name, recipeId, config, deploy?: boolean, activate?: boolean }
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const recipeId = String(body.recipeId ?? '');
  if (!RECIPES.some((r) => r.id === recipeId)) {
    return Response.json({ error: `Unknown recipe "${recipeId}".` }, { status: 400 });
  }

  const config = normaliseConfig(recipeId, body.config ?? {});
  const name = String(body.name ?? '').trim() || RECIPES.find((r) => r.id === recipeId)!.name;
  const automation = createAutomation({ name, recipeId, config, description: body.description });

  if (body.deploy === false) {
    return Response.json({ automation: getAutomation(automation.id), deployed: false, note: 'Saved as a draft. Deploy it when you are ready.' });
  }

  const { configured } = n8nApiConfig();
  if (!configured) {
    return Response.json({
      automation: getAutomation(automation.id),
      deployed: false,
      note: 'Saved, but not sent to n8n yet — connect your n8n URL and API key first.',
      hint: 'In n8n: Settings → n8n API → Create an API key.',
    });
  }

  const compiled = compileAutomation({
    id: automation.id,
    name,
    recipeId,
    config,
    joberBaseUrl: joberBaseForN8n(),
    secret: getSettings().n8nCallbackSecret,
  });

  try {
    const created = await createWorkflow(compiled.workflow);
    let active = false;
    if (body.activate !== false && created.id) {
      try {
        await setWorkflowActive(created.id, true);
        active = true;
      } catch {
        active = false;
      }
    }
    const saved = updateAutomation(automation.id, {
      n8nWorkflowId: created.id ?? null,
      n8nWorkflowName: created.name ?? name,
      webhookPath: compiled.webhookPath,
      active,
      lastDeployedAt: new Date().toISOString(),
      lastError: null,
    });
    return Response.json({
      automation: saved,
      deployed: true,
      active,
      editorUrl: created.id ? editorUrlFor(created.id) : null,
      runUrl: saved ? runUrlFor(saved) : null,
      note: active
        ? 'Live in n8n. It will run on its schedule, and you can press Run now any time.'
        : 'Created in n8n but not activated — open it in n8n to check the trigger, then activate.',
    });
  } catch (e) {
    const err = e instanceof N8nApiError ? e : null;
    const note = err ? `${err.message} ${err.hint}`.trim() : e instanceof Error ? e.message : String(e);
    updateAutomation(automation.id, { lastError: note.slice(0, 500) });
    return Response.json({ automation: getAutomation(automation.id), deployed: false, error: note }, { status: 502 });
  }
}
