import { NextRequest, NextResponse } from 'next/server';

/**
 * Optional single-operator gate for public VPS deployments.
 * Set JOBER_ACCESS_TOKEN in the environment and every request must carry it as
 * a `jober_token` cookie or `?token=` query parameter. The first visit with
 * ?token=… sets the cookie so the UI keeps working.
 *
 * Machine-to-machine routes (n8n callbacks, autofill payload for the bookmarklet,
 * scheduled syncs) authenticate with their own shared secret and are exempt.
 */
const EXEMPT = [
  '/api/n8n/callback',
  '/api/autofill/',
  '/api/gmail/callback',
  '/_next/',
  '/favicon',
];

/**
 * The only routes that may authenticate with the shared n8n secret instead of the
 * access token. Each of these validates the secret itself before doing anything.
 * This list must stay narrow: a blanket header bypass would let anyone reach
 * /api/settings/secret and read the very secret that protects the callbacks.
 */
const SECRET_AUTH_ROUTES = ['/api/gmail/sync', '/api/notion/sync', '/api/automation/execute'];

export function middleware(req: NextRequest) {
  const required = process.env.JOBER_ACCESS_TOKEN;
  if (!required) return NextResponse.next();

  const { pathname, searchParams } = req.nextUrl;
  if (EXEMPT.some((p) => pathname.startsWith(p))) return NextResponse.next();

  // Scheduled n8n jobs authenticate with the shared secret header — but only on the
  // two sync routes, which verify it against the stored secret themselves.
  if (req.headers.get('x-jober-secret') && SECRET_AUTH_ROUTES.some((p) => pathname === p)) {
    return NextResponse.next();
  }

  const supplied = req.cookies.get('jober_token')?.value || searchParams.get('token') || req.headers.get('x-jober-token');
  if (supplied === required) {
    const res = NextResponse.next();
    if (searchParams.get('token') === required && req.cookies.get('jober_token')?.value !== required) {
      res.cookies.set('jober_token', required, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 30 });
    }
    return res;
  }

  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'Unauthorised. Append ?token=YOUR_JOBER_ACCESS_TOKEN once to establish a session.' }, { status: 401 });
  }
  return new NextResponse(
    `<!doctype html><html><head><meta charset="utf-8"><title>Jober — locked</title>
     <style>body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#FDF9EC;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;color:#262623}
     .c{background:#fff;border:1px solid #E9C96D;border-radius:18px;padding:28px;max-width:420px;box-shadow:0 12px 32px -8px rgba(184,145,42,.25)}
     h1{font-size:18px;margin:0 0 8px}p{font-size:13.5px;line-height:1.6;color:#6E6E67;margin:0 0 14px}
     input{width:100%;padding:9px 11px;border:1px solid #E2E2DD;border-radius:10px;font-size:14px;box-sizing:border-box}
     button{margin-top:10px;width:100%;padding:10px;border:0;border-radius:10px;background:linear-gradient(135deg,#E9C96D,#D4AF37);color:#fff;font-weight:600;font-size:14px;cursor:pointer}</style></head>
     <body><div class="c"><h1>Jober is locked</h1><p>This instance is protected by an access token. Enter the <code>JOBER_ACCESS_TOKEN</code> from your server's environment.</p>
     <form method="get"><input name="token" type="password" placeholder="Access token" autofocus><button type="submit">Unlock</button></form></div></body></html>`,
    { status: 401, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  );
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.svg).*)'],
};
