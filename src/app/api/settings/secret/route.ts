import { NextRequest } from 'next/server';
import { getSettings } from '@/lib/secrets';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Returns the n8n shared secret to the operator's own browser tab only.
 *
 * This is the one endpoint that hands out a credential, so it must not be reachable
 * by a scripted client or a cross-site request:
 *   - `Sec-Fetch-Site: same-origin` is set by browsers for fetches made by our own
 *     page and cannot be forged by page script. curl/axios/n8n do not send it.
 *   - Older browsers without Fetch Metadata fall back to an Origin/Host match, and
 *     a missing Origin is rejected outright rather than treated as same-origin.
 */
export async function GET(req: NextRequest) {
  const site = req.headers.get('sec-fetch-site');
  const origin = req.headers.get('origin');
  const host = req.headers.get('host');

  let sameOrigin = false;
  if (site) {
    sameOrigin = site === 'same-origin';
  } else if (origin) {
    try {
      sameOrigin = new URL(origin).host === host;
    } catch {
      sameOrigin = false;
    }
  }

  if (!sameOrigin) {
    return Response.json(
      { error: 'This endpoint is only readable from the Jober UI in your own browser.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  return Response.json(
    { secret: getSettings().n8nCallbackSecret },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
