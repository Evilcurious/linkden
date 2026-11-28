import { NextRequest } from 'next/server';
import { testConnection, n8nApiConfig, listWorkflows, N8nApiError } from '@/lib/n8n-api';
import { getSettings, patchSettings } from '@/lib/secrets';
import { joberBaseForN8n } from '@/lib/automations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET() {
  const { base, configured } = n8nApiConfig();
  const status = await testConnection();
  return Response.json({
    ...status,
    configured,
    baseUrl: base,
    joberCallbackUrl: `${joberBaseForN8n()}/api/n8n/callback`,
    joberPublicUrl: joberBaseForN8n(),
    apiKeySet: Boolean(getSettings().n8nApiKey),
  });
}

/** POST = save credentials and/or test. Body: { baseUrl?, apiKey?, test?: true } */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const patch: Record<string, unknown> = {};
  if (typeof body.baseUrl === 'string') patch.n8nBaseUrl = body.baseUrl.trim().replace(/\/+$/, '');
  if (typeof body.apiKey === 'string' && body.apiKey.trim()) patch.n8nApiKey = body.apiKey.trim();
  if (body.clearApiKey === true) patch.n8nApiKey = '';
  if (Object.keys(patch).length) {
    patchSettings(patch);
    // Saving credentials implies the user wants the integration on.
    if (n8nApiConfig().configured) patchSettings({ n8nEnabled: true });
  }

  const status = await testConnection();
  let workflows: unknown[] = [];
  if (status.ok) {
    try {
      workflows = (await listWorkflows({ limit: 100 })).map((w) => ({
        id: w.id, name: w.name, active: w.active, updatedAt: w.updatedAt, nodeCount: w.nodes?.length ?? 0,
      }));
    } catch (e) {
      if (!(e instanceof N8nApiError)) throw e;
    }
  }
  return Response.json({ ...status, workflows }, { status: status.ok ? 200 : 400 });
}
