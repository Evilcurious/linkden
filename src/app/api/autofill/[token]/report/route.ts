import { NextRequest } from 'next/server';
import { getApplicationByToken, updateApplication, addEvent } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ token: string }> };

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

/** Called by the bookmarklet / extension after it fills a form. */
export async function POST(req: NextRequest, ctx: Ctx) {
  const { token } = await ctx.params;
  const app = getApplicationByToken(token);
  if (!app) return new Response(JSON.stringify({ error: 'Unknown token' }), { status: 404, headers: CORS });
  const body = await req.json().catch(() => ({}));
  const filled = Number(body.filled ?? 0);
  const missed: string[] = Array.isArray(body.missed) ? body.missed.map(String) : [];
  updateApplication(app.id, { autofillFills: Math.max(app.autofillFills, filled), status: app.status === 'ready' ? 'prefilled' : app.status });
  addEvent(
    app.id,
    'autofill',
    `Form prefilled in your browser — ${filled} fields`,
    `${body.url ?? ''}${missed.length ? ` | not matched: ${missed.slice(0, 10).join(', ')}` : ''}`,
    'user',
  );
  return new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json', ...CORS } });
}
