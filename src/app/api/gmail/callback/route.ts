import { NextRequest } from 'next/server';
import { exchangeCode } from '@/lib/gmail';
import { patchSettings, getSettings } from '@/lib/secrets';
import { baseUrlFrom } from '@/lib/agent/tools';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const base = baseUrlFrom(req);
  const code = req.nextUrl.searchParams.get('code');
  const error = req.nextUrl.searchParams.get('error');
  if (error || !code) {
    return Response.redirect(`${base}/settings?tab=gmail&error=${encodeURIComponent(error || 'no_code')}`, 302);
  }
  const expected = getSettings().gmailOauthState;
  const got = req.nextUrl.searchParams.get('state');
  if (expected && got !== expected) {
    return Response.redirect(`${base}/settings?tab=gmail&error=state_mismatch`, 302);
  }
  patchSettings({ gmailOauthState: '' });
  try {
    const { refreshToken, email } = await exchangeCode(code, `${base}/api/gmail/callback`);
    patchSettings({ gmailRefreshToken: refreshToken, gmailAddress: email, gmailEnabled: true, gmailMode: 'oauth' });
    return Response.redirect(`${base}/settings?tab=gmail&connected=1`, 302);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return Response.redirect(`${base}/settings?tab=gmail&error=${encodeURIComponent(message.slice(0, 180))}`, 302);
  }
}
