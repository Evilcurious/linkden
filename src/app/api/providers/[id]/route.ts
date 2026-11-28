import { NextRequest } from 'next/server';
import { listProviders, saveProvider, deleteProvider } from '@/lib/store';
import { testProvider } from '@/lib/ai/client';
import { run } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const provider = saveProvider({ id, ...body });
  if (body.test) {
    const result = await testProvider(id);
    run(
      `UPDATE providers SET last_test_at=datetime('now'), last_test_ok=?, last_test_note=? WHERE id=?`,
      result.ok, `${result.note}${result.hint ? ` — ${result.hint}` : ''} (${result.latencyMs}ms)`.slice(0, 1200), id,
    );
    return Response.json({ provider, providers: listProviders(), test: result });
  }
  return Response.json({ provider, providers: listProviders() });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  deleteProvider(id);
  return Response.json({ ok: true, providers: listProviders() });
}
