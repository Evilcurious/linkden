import { NextRequest } from 'next/server';
import { compileAutomation, joberBaseForN8n, normaliseConfig, getRecipe, describeSchedule } from '@/lib/automations';
import { sanitizeWorkflow } from '@/lib/n8n-api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST = compile a recipe to n8n JSON without deploying. Secret is redacted. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const recipeId = String(body.recipeId ?? 'daily-hunt');
  if (!getRecipe(recipeId)) return Response.json({ error: `Unknown recipe "${recipeId}".` }, { status: 400 });

  const config = normaliseConfig(recipeId, body.config ?? {});
  const compiled = compileAutomation({
    id: String(body.id ?? 'preview'),
    name: String(body.name ?? getRecipe(recipeId)!.name),
    recipeId,
    config,
    joberBaseUrl: joberBaseForN8n(),
    secret: 'REPLACE_WITH_YOUR_JOBER_CALLBACK_SECRET',
  });

  return Response.json({
    workflow: sanitizeWorkflow(compiled.workflow),
    steps: compiled.steps,
    schedule: describeSchedule(config),
    webhookPath: compiled.webhookPath,
    nodeCount: compiled.workflow.nodes.length,
  });
}
