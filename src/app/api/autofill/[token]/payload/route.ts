import { NextRequest } from 'next/server';
import { getApplicationByToken, getProfile, updateApplication } from '@/lib/store';
import { buildPayload } from '@/lib/autofill';
import { baseUrlFrom } from '@/lib/agent/tools';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ token: string }> };

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Cache-Control': 'no-store',
};

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function GET(req: NextRequest, ctx: Ctx) {
  const { token } = await ctx.params;
  const app = getApplicationByToken(token);
  if (!app || !app.job) return new Response(JSON.stringify({ error: 'Unknown or expired autofill token' }), { status: 404, headers: CORS });
  const profile = getProfile(app.profileId ?? undefined);
  const payload = buildPayload(app, app.job, profile?.data, baseUrlFrom(req));
  updateApplication(app.id, { autofillOpens: app.autofillOpens + 1 });
  return new Response(JSON.stringify({ ...payload, reportUrl: `${baseUrlFrom(req)}/api/autofill/${token}/report` }), {
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}
