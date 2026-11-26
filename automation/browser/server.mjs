/**
 * Jober remote browser service.
 *
 * Opens the employer's real application form in a headed Chromium running inside
 * Xvfb, prefills it with the answers Jober prepared, and returns a LIVE VIEW URL
 * (noVNC) so the candidate can see the filled form, correct anything, attach the
 * CV and press Submit themselves.
 *
 * It deliberately never clicks Submit: `autoSubmit` is accepted for API symmetry
 * but ignored. Consent checkboxes are left untouched by the filler.
 *
 * Endpoints
 *   GET  /health
 *   POST /session                 { applicationId, applyUrl, payloadUrl, callbackUrl, secret }
 *   GET  /session/:id             status
 *   GET  /session/:id/view        brings the tab to front, redirects to noVNC
 *   GET  /session/:id/screenshot  PNG
 *   POST /session/:id/refill      re-run the filler (after the candidate edits answers)
 *   POST /session/:id/close
 */
import express from 'express';
import { chromium } from 'playwright';
import { WebSocketServer } from 'ws';
import net from 'node:net';
import http from 'node:http';
import { readFileSync, mkdirSync, existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

const PORT = Number(process.env.PORT || 8080);
const PUBLIC_BASE = (process.env.PUBLIC_BASE_URL || `http://localhost:${PORT}`).replace(/\/+$/, '');
const SHARED_SECRET = process.env.JOBER_BROWSER_SECRET || '';
const DATA_DIR = process.env.DATA_DIR || '/data';
const SESSION_TTL_MS = Number(process.env.SESSION_TTL_MINUTES || 45) * 60_000;
const MAX_SESSIONS = Number(process.env.MAX_SESSIONS || 4);
const FILLER_PATH = process.env.FILLER_PATH || '/app/filler.js';
const NOVNC_DIR = process.env.NOVNC_DIR || '/usr/share/novnc';
const VNC_HOST = process.env.VNC_HOST || '127.0.0.1';
const VNC_PORT = Number(process.env.VNC_PORT || 5900);

mkdirSync(path.join(DATA_DIR, 'shots'), { recursive: true });
const FILLER = readFileSync(FILLER_PATH, 'utf8');

const app = express();
app.use(express.json({ limit: '4mb' }));

/** @type {Map<string, {id:string, applicationId:string, page:import('playwright').Page, createdAt:number, result:any, applyUrl:string}>} */
const sessions = new Map();
let browser = null;
let context = null;

async function ensureBrowser() {
  if (browser?.isConnected()) return;
  browser = await chromium.launch({
    headless: false,
    args: [
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--disable-blink-features=AutomationControlled',
      '--start-maximized',
      '--window-size=1440,900',
      '--no-first-run',
      '--no-default-browser-check',
    ],
  });
  context = await browser.newContext({
    viewport: { width: 1400, height: 860 },
    locale: 'en-US',
    timezoneId: process.env.TZ || 'UTC',
    userAgent:
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  });
  context.on('page', (p) => p.on('close', () => {}));
}

function authorise(req, res) {
  if (!SHARED_SECRET) return true;
  const supplied = req.headers['x-jober-secret'] || req.body?.secret || req.query?.secret;
  if (supplied === SHARED_SECRET) return true;
  res.status(401).json({ error: 'Invalid browser-service secret' });
  return false;
}

async function runFiller(page, payload) {
  await page.addScriptTag({ content: FILLER });
  return page.evaluate((p) => {
    if (typeof window.__joberFiller !== 'function') return { filled: 0, missed: p.fields.map((f) => f.question), error: 'filler missing' };
    // The report goes back through Jober's own endpoint from the server, not the page.
    return window.__joberFiller()(Object.assign({}, p, { reportUrl: '' }));
  }, payload);
}

async function reap() {
  const now = Date.now();
  for (const [id, s] of sessions) {
    if (now - s.createdAt > SESSION_TTL_MS) {
      await s.page.close().catch(() => {});
      sessions.delete(id);
      console.log(`[jober-browser] reaped expired session ${id}`);
    }
  }
  while (sessions.size > MAX_SESSIONS) {
    const oldest = [...sessions.values()].sort((a, b) => a.createdAt - b.createdAt)[0];
    await oldest.page.close().catch(() => {});
    sessions.delete(oldest.id);
  }
}
setInterval(() => void reap(), 60_000);

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'jober-browser', sessions: sessions.size, maxSessions: MAX_SESSIONS, liveView: `${PUBLIC_BASE}/vnc.html` });
});

app.post('/session', async (req, res) => {
  if (!authorise(req, res)) return;
  const { applicationId, applyUrl, payloadUrl, callbackUrl, secret } = req.body || {};
  if (!applyUrl || !payloadUrl) return res.status(400).json({ error: 'applyUrl and payloadUrl are required' });

  let payload;
  try {
    const r = await fetch(payloadUrl, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(`payload HTTP ${r.status}`);
    payload = await r.json();
  } catch (e) {
    return res.status(400).json({ error: `Could not load the Jober payload: ${e.message}` });
  }

  const id = randomUUID().replace(/-/g, '').slice(0, 16);
  try {
    await ensureBrowser();
    await reap();
    const page = await context.newPage();
    page.setDefaultTimeout(45_000);
    await page.goto(applyUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    // Let client-rendered ATS forms settle before filling.
    await page.waitForTimeout(2500);
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});

    const result = await runFiller(page, payload);
    const shotPath = path.join(DATA_DIR, 'shots', `${id}.png`);
    await page.screenshot({ path: shotPath, fullPage: false }).catch(() => {});

    sessions.set(id, { id, applicationId: applicationId || '', page, createdAt: Date.now(), result, applyUrl });

    const response = {
      sessionId: id,
      applicationId: applicationId || null,
      liveUrl: `${PUBLIC_BASE}/session/${id}/view`,
      screenshotUrl: `${PUBLIC_BASE}/session/${id}/screenshot`,
      filled: result.filled ?? 0,
      lowConfidence: result.lowConfidence ?? 0,
      consentPending: result.consentPending ?? 0,
      missed: result.missed ?? [],
      expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
      note: 'Open liveUrl to review the filled form and press Submit yourself.',
    };

    // Report back to Jober so the pipeline shows "Form prefilled" + the live link.
    if (callbackUrl) {
      fetch(callbackUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          secret,
          event: 'application.prefilled',
          applicationId,
          status: 'prefilled',
          sessionId: id,
          liveUrl: response.liveUrl,
          screenshotUrl: response.screenshotUrl,
          filledFields: response.filled,
          missed: response.missed,
          message: `Remote browser prefilled ${response.filled} fields. ${response.consentPending} consent checkbox(es) left for you.`,
        }),
      }).catch((e) => console.warn('[jober-browser] callback failed:', e.message));
    }

    // Tell Jober's own report endpoint too, so the counters line up with the bookmarklet path.
    if (payload.reportUrl) {
      fetch(payload.reportUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filled: response.filled, missed: response.missed, consentPending: response.consentPending, url: applyUrl }),
      }).catch(() => {});
    }

    res.json(response);
  } catch (e) {
    console.error('[jober-browser] session failed:', e);
    res.status(500).json({ error: e.message || String(e), applicationId: applicationId || null });
  }
});

app.get('/session/:id', (req, res) => {
  const s = sessions.get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Session expired or unknown. Create a new one from Jober.' });
  res.json({
    id: s.id,
    applicationId: s.applicationId,
    applyUrl: s.applyUrl,
    currentUrl: s.page.url(),
    createdAt: new Date(s.createdAt).toISOString(),
    expiresAt: new Date(s.createdAt + SESSION_TTL_MS).toISOString(),
    result: s.result,
    liveUrl: `${PUBLIC_BASE}/session/${s.id}/view`,
  });
});

app.get('/session/:id/view', async (req, res) => {
  const s = sessions.get(req.params.id);
  if (!s) return res.status(404).send('This Jober browser session has expired. Go back to Jober and prefill again.');
  await s.page.bringToFront().catch(() => {});
  s.createdAt = Date.now(); // viewing keeps it alive
  res.redirect(`${PUBLIC_BASE}/vnc.html?autoconnect=1&resize=scale&reconnect=1&path=websockify`);
});

app.get('/session/:id/screenshot', async (req, res) => {
  const s = sessions.get(req.params.id);
  const file = path.join(DATA_DIR, 'shots', `${req.params.id}.png`);
  if (s) {
    await s.page.screenshot({ path: file, fullPage: false }).catch(() => {});
  }
  if (!existsSync(file)) return res.status(404).send('No screenshot');
  res.type('png').send(readFileSync(file));
});

app.post('/session/:id/refill', async (req, res) => {
  if (!authorise(req, res)) return;
  const s = sessions.get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Session expired' });
  const payloadUrl = req.body?.payloadUrl;
  if (!payloadUrl) return res.status(400).json({ error: 'payloadUrl required' });
  try {
    const payload = await fetch(payloadUrl).then((r) => r.json());
    s.result = await runFiller(s.page, payload);
    s.createdAt = Date.now();
    res.json(s.result);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/session/:id/close', async (req, res) => {
  if (!authorise(req, res)) return;
  const s = sessions.get(req.params.id);
  if (!s) return res.json({ ok: true, note: 'already closed' });
  await s.page.close().catch(() => {});
  sessions.delete(s.id);
  res.json({ ok: true });
});

/* ---------------------- single-port noVNC live view ---------------------- */
// Serve the noVNC client and proxy its websocket to x11vnc, so the whole service
// (API + live desktop) is reachable on one port behind one reverse-proxy rule.
if (existsSync(NOVNC_DIR)) {
  app.use(express.static(NOVNC_DIR, { index: 'vnc.html' }));
} else {
  app.get('/vnc.html', (_req, res) =>
    res.status(503).send('noVNC is not installed in this image. Run the Docker image, or use the bookmarklet/extension instead.'),
  );
}

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url || '/', 'http://localhost');
  if (url.pathname !== '/websockify') {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    const tcp = net.connect(VNC_PORT, VNC_HOST);
    tcp.on('connect', () => {});
    tcp.on('data', (buf) => { if (ws.readyState === ws.OPEN) ws.send(buf); });
    tcp.on('error', () => ws.close());
    tcp.on('close', () => ws.close());
    ws.on('message', (data, isBinary) => { if (!tcp.destroyed) tcp.write(isBinary ? data : Buffer.from(data)); });
    ws.on('close', () => tcp.destroy());
    ws.on('error', () => tcp.destroy());
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[jober-browser] listening on 0.0.0.0:${PORT}`);
  console.log(`[jober-browser] public base: ${PUBLIC_BASE}`);
  console.log(`[jober-browser] live view:   ${PUBLIC_BASE}/vnc.html`);
});

process.on('SIGTERM', async () => {
  await browser?.close().catch(() => {});
  process.exit(0);
});
