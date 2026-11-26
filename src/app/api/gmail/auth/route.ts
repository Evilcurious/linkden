import { NextRequest } from 'next/server';
import { gmailAuthUrl } from '@/lib/gmail';
import { getSettings, patchSettings } from '@/lib/secrets';
import { baseUrlFrom } from '@/lib/agent/tools';
import crypto from 'node:crypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const s = getSettings();
  if (!s.gmailClientId || !s.gmailClientSecret) {
    return Response.redirect(`${baseUrlFrom(req)}/settings?tab=gmail&error=missing_client`, 302);
  }
  const state = crypto.randomBytes(16).toString('hex');
  patchSettings({ gmailOauthState: state });
  const redirectUri = `${baseUrlFrom(req)}/api/gmail/callback`;
  return Response.redirect(gmailAuthUrl(redirectUri, state), 302);
}
