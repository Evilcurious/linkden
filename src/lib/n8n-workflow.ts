/**
 * Generates an importable n8n workflow with every URL and secret already wired
 * to this Jober instance. Four independent chains in one workflow:
 *   1. Job-search bridge   (webhook  → scrape/API → return jobs)
 *   2. Application prefill (webhook  → browser service → callback with live URL)
 *   3. Gmail watcher       (schedule → Jober /api/gmail/sync)
 *   4. Notion mirror       (schedule → Jober /api/notion/sync)
 */
export function buildWorkflow(opts: { baseUrl: string; secret: string; browserServiceUrl: string; gmailMinutes: number; notionMinutes: number }) {
  const base = opts.baseUrl.replace(/\/+$/, '');
  const callback = `${base}/api/n8n/callback`;
  const browser = opts.browserServiceUrl.replace(/\/+$/, '');

  const node = (id: string, name: string, type: string, typeVersion: number, position: [number, number], parameters: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
    parameters, id, name, type, typeVersion, position, ...extra,
  });

  const nodes = [
    /* ---------------------------- 1. search bridge --------------------------- */
    node('wh-search', 'Jober: search jobs', 'n8n-nodes-base.webhook', 2, [-620, 0], {
      httpMethod: 'POST',
      path: 'jober-search',
      responseMode: 'responseNode',
      options: {},
    }, { webhookId: 'jober-search' }),
    node('http-search', 'Fetch platform page', 'n8n-nodes-base.httpRequest', 4.2, [-400, 0], {
      method: 'GET',
      url: "={{ ($json.body.platform.config && $json.body.platform.config.searchUrl ? $json.body.platform.config.searchUrl : $json.body.platform.url).replace('{query}', encodeURIComponent($json.body.query.keywords)).replace('{keywords}', encodeURIComponent($json.body.query.keywords)).replace('{location}', encodeURIComponent($json.body.query.location || '')) }}",
      sendHeaders: true,
      headerParameters: {
        parameters: [
          { name: 'User-Agent', value: 'Mozilla/5.0 (compatible; Jober/1.0)' },
          { name: 'Accept', value: 'application/json, text/html;q=0.9, */*;q=0.8' },
        ],
      },
      options: { timeout: 45000, response: { response: { neverError: true, responseFormat: 'text', outputPropertyName: 'page' } } },
    }),
    node('code-extract', 'Extract listings', 'n8n-nodes-base.code', 2, [-180, 0], {
      jsCode: `// Jober job extractor. Handles JSON feeds, schema.org JobPosting and link mining.
const input = $input.first().json;
const req = $('Jober: search jobs').first().json.body;
const page = typeof input.page === 'string' ? input.page : JSON.stringify(input.page ?? input);
const origin = (() => { try { return new URL(req.platform.url).origin; } catch { return ''; } })();
const abs = (h) => { try { return new URL(h, origin).toString(); } catch { return h; } };
const strip = (h) => String(h || '').replace(/<script[\\s\\S]*?<\\/script>/gi,' ').replace(/<style[\\s\\S]*?<\\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/\\s{2,}/g,' ').trim();
const jobs = [];

// 1) JSON feed
try {
  const data = JSON.parse(page);
  const findArr = (o, d = 0) => {
    if (Array.isArray(o)) return o;
    if (d > 3 || !o || typeof o !== 'object') return null;
    for (const k of ['jobs','results','data','items','listings','positions','hits']) if (Array.isArray(o[k])) return o[k];
    for (const v of Object.values(o)) { const f = findArr(v, d + 1); if (f && f.length) return f; }
    return null;
  };
  const list = findArr(data) || [];
  for (const j of list) {
    const title = j.title || j.jobTitle || j.position || j.name || j.role;
    const url = j.url || j.link || j.apply_url || j.applyUrl || j.absolute_url;
    if (!title || !url) continue;
    jobs.push({ title, url: abs(url), applyUrl: abs(j.apply_url || j.applyUrl || url),
      company: j.company || j.company_name || j.companyName || j.organization || req.platform.name,
      location: j.location || j.jobGeo || j.candidate_required_location || '',
      remote: /remote/i.test(JSON.stringify(j).slice(0, 400)),
      employmentType: j.job_type || j.employmentType || j.type || '',
      salaryText: j.salary || j.salary_range || '',
      description: strip(j.description || j.jobDescription || j.contents || j.excerpt || '').slice(0, 12000),
      tags: Array.isArray(j.tags) ? j.tags : String(j.tags || '').split(',').map(s => s.trim()).filter(Boolean),
      postedAt: j.publication_date || j.pubDate || j.created_at || j.datePosted || null,
      externalId: String(j.id || j.slug || url) });
  }
} catch (e) { /* not JSON */ }

// 2) schema.org JobPosting
if (!jobs.length) {
  const blocks = page.match(/<script[^>]*application\\/ld\\+json[^>]*>([\\s\\S]*?)<\\/script>/gi) || [];
  const flat = (n) => Array.isArray(n) ? n.flatMap(flat) : (n && typeof n === 'object' ? [n, ...flat(n['@graph'] || []), ...flat(n.itemListElement || [])] : []);
  for (const b of blocks) {
    try {
      const parsed = JSON.parse(b.replace(/^<script[^>]*>/i,'').replace(/<\\/script>$/i,''));
      for (const n of flat(parsed)) {
        if (!String(n['@type'] || '').toLowerCase().includes('jobposting')) continue;
        const addr = (n.jobLocation && n.jobLocation.address) || {};
        jobs.push({ title: n.title, company: (n.hiringOrganization && n.hiringOrganization.name) || req.platform.name,
          url: abs(n.url || req.platform.url), applyUrl: abs(n.url || req.platform.url),
          location: [addr.addressLocality, addr.addressRegion, addr.addressCountry].filter(Boolean).join(', '),
          remote: /remote/i.test(String(n.jobLocationType || '') + String(n.title || '')),
          employmentType: Array.isArray(n.employmentType) ? n.employmentType.join(', ') : (n.employmentType || ''),
          description: strip(n.description).slice(0, 12000), tags: [n.industry].filter(Boolean),
          postedAt: n.datePosted || null, externalId: String(n.identifier && n.identifier.value || n.url || n.title) });
      }
    } catch (e) {}
  }
}

// 3) link mining
if (!jobs.length) {
  const seen = new Set();
  const re = /<a\\s[^>]*href=["']([^"'#]+)["'][^>]*>([\\s\\S]*?)<\\/a>/gi;
  let m;
  while ((m = re.exec(page))) {
    const text = strip(m[2]);
    if (text.length < 6 || text.length > 140) continue;
    if (!/(job|career|position|vacanc|opening|role|apply)/i.test(m[1] + ' ' + text)) continue;
    if (/^(mailto|tel|javascript):/i.test(m[1])) continue;
    const url = abs(m[1]);
    if (seen.has(url) || /\\.(pdf|png|jpe?g|svg|css|js)$/i.test(url)) continue;
    seen.add(url);
    jobs.push({ title: text, company: req.platform.name, url, applyUrl: url, location: req.query.location || '', tags: [], description: '' });
  }
}

const terms = String(req.query.keywords || '').toLowerCase().split(/[\\s,]+/).filter(t => t.length > 2);
const relevant = terms.length ? jobs.filter(j => {
  const hay = (j.title + ' ' + (j.tags || []).join(' ') + ' ' + (j.description || '')).toLowerCase();
  const title = (j.title + ' ' + (j.tags || []).join(' ')).toLowerCase();
  return terms.some(t => title.includes(t)) || terms.filter(t => hay.includes(t)).length >= Math.min(2, terms.length);
}) : jobs;

return [{ json: { jobs: relevant.slice(0, req.query.limit || 25), platform: req.platform.name, scanned: jobs.length } }];`,
    }),
    node('resp-search', 'Return jobs to Jober', 'n8n-nodes-base.respondToWebhook', 1.1, [40, 0], {
      respondWith: 'json',
      responseBody: '={{ JSON.stringify($json) }}',
      options: {},
    }),

    /* --------------------------- 2. application prefill ---------------------- */
    node('wh-apply', 'Jober: prefill application', 'n8n-nodes-base.webhook', 2, [-620, 260], {
      httpMethod: 'POST',
      path: 'jober-apply',
      responseMode: 'responseNode',
      options: {},
    }, { webhookId: 'jober-apply' }),
    node('http-browser', 'Open + fill in remote browser', 'n8n-nodes-base.httpRequest', 4.2, [-380, 260], {
      method: 'POST',
      url: `${browser}/session`,
      sendBody: true,
      specifyBody: 'json',
      jsonBody: `={{ JSON.stringify({
        applicationId: $json.body.applicationId,
        applyUrl: $json.body.applyUrl,
        payloadUrl: $json.body.payloadUrl,
        callbackUrl: $json.body.callbackUrl,
        secret: $json.body.callbackSecret,
        autoSubmit: false
      }) }}`,
      options: { timeout: 180000, response: { response: { neverError: true } } },
    }),
    node('code-callback', 'Build Jober callback', 'n8n-nodes-base.code', 2, [-140, 260], {
      jsCode: `const req = $('Jober: prefill application').first().json.body;
const r = $input.first().json;
const ok = !r.error && (r.sessionId || r.filled !== undefined);
return [{ json: {
  secret: req.callbackSecret,
  event: 'application.prefilled',
  applicationId: req.applicationId,
  status: ok ? 'prefilled' : 'ready',
  sessionId: r.sessionId || null,
  liveUrl: r.liveUrl || null,
  screenshotUrl: r.screenshotUrl || null,
  filledFields: r.filled || 0,
  missed: r.missed || [],
  message: ok
    ? ('Remote browser prefilled ' + (r.filled || 0) + ' fields — open the live view to review and submit.')
    : ('Prefill failed: ' + (r.error || 'browser service unreachable') + '. Use the bookmarklet instead.')
} }];`,
    }),
    node('http-callback', 'Report back to Jober', 'n8n-nodes-base.httpRequest', 4.2, [100, 260], {
      method: 'POST',
      url: callback,
      sendBody: true,
      specifyBody: 'json',
      jsonBody: '={{ JSON.stringify($json) }}',
      options: { timeout: 30000, response: { response: { neverError: true } } },
    }),
    node('resp-apply', 'Acknowledge', 'n8n-nodes-base.respondToWebhook', 1.1, [340, 260], {
      respondWith: 'json',
      responseBody: '={{ JSON.stringify({ ok: true, applicationId: $(\'Jober: prefill application\').first().json.body.applicationId }) }}',
      options: {},
    }),

    /* ------------------------------ 3. gmail watcher ------------------------- */
    node('cron-gmail', 'Every N minutes', 'n8n-nodes-base.scheduleTrigger', 1.2, [-620, 520], {
      rule: { interval: [{ field: 'minutes', minutesInterval: opts.gmailMinutes }] },
    }),
    node('http-gmail', 'Sync Gmail into Jober', 'n8n-nodes-base.httpRequest', 4.2, [-380, 520], {
      method: 'POST',
      url: `${base}/api/gmail/sync`,
      sendHeaders: true,
      headerParameters: { parameters: [{ name: 'X-Jober-Secret', value: opts.secret }] },
      sendBody: true,
      specifyBody: 'json',
      jsonBody: '={{ JSON.stringify({ scheduled: true }) }}',
      options: { timeout: 180000, response: { response: { neverError: true } } },
    }),
    node('noop-gmail', 'Gmail synced', 'n8n-nodes-base.noOp', 1, [-140, 520], {}),

    /* ------------------------------ 4. notion mirror ------------------------- */
    node('cron-notion', 'Hourly', 'n8n-nodes-base.scheduleTrigger', 1.2, [-620, 700], {
      rule: { interval: [{ field: 'minutes', minutesInterval: opts.notionMinutes }] },
    }),
    node('http-notion', 'Mirror jobs to Notion', 'n8n-nodes-base.httpRequest', 4.2, [-380, 700], {
      method: 'POST',
      url: `${base}/api/notion/sync`,
      sendHeaders: true,
      headerParameters: { parameters: [{ name: 'X-Jober-Secret', value: opts.secret }] },
      sendBody: true,
      specifyBody: 'json',
      jsonBody: '={{ JSON.stringify({ direction: "both", limit: 100 }) }}',
      options: { timeout: 180000, response: { response: { neverError: true } } },
    }),
    node('noop-notion', 'Notion mirrored', 'n8n-nodes-base.noOp', 1, [-140, 700], {}),

    /* --------------------------- sticky documentation ------------------------ */
    {
      parameters: {
        content: `## Jober ↔ n8n bridge\n\nGenerated for **${base}**.\n\n**1 · Search bridge** — Jober calls \`/webhook/jober-search\` for platforms whose adapter is \`n8n\` (LinkedIn, Indeed, anything without a public API). Swap the *Fetch platform page* node for a Browserless/Playwright call if the site needs JS.\n\n**2 · Prefill** — Jober calls \`/webhook/jober-apply\`; the browser service opens the real form, fills it, and returns a **live review URL**. Nobody clicks Submit except the candidate.\n\n**3 · Gmail watcher** — polls Jober so employer replies update the pipeline automatically.\n\n**4 · Notion mirror** — keeps the Notion job database in step.\n\nAll callbacks are authenticated with the shared secret already embedded below.`,
        height: 300, width: 460, color: 5,
      },
      id: 'sticky-doc', name: 'Sticky Note', type: 'n8n-nodes-base.stickyNote', typeVersion: 1, position: [-1180, -60],
    },
  ];

  const connections = {
    'Jober: search jobs': { main: [[{ node: 'Fetch platform page', type: 'main', index: 0 }]] },
    'Fetch platform page': { main: [[{ node: 'Extract listings', type: 'main', index: 0 }]] },
    'Extract listings': { main: [[{ node: 'Return jobs to Jober', type: 'main', index: 0 }]] },
    'Jober: prefill application': { main: [[{ node: 'Open + fill in remote browser', type: 'main', index: 0 }]] },
    'Open + fill in remote browser': { main: [[{ node: 'Build Jober callback', type: 'main', index: 0 }]] },
    'Build Jober callback': { main: [[{ node: 'Report back to Jober', type: 'main', index: 0 }]] },
    'Report back to Jober': { main: [[{ node: 'Acknowledge', type: 'main', index: 0 }]] },
    'Every N minutes': { main: [[{ node: 'Sync Gmail into Jober', type: 'main', index: 0 }]] },
    'Sync Gmail into Jober': { main: [[{ node: 'Gmail synced', type: 'main', index: 0 }]] },
    Hourly: { main: [[{ node: 'Mirror jobs to Notion', type: 'main', index: 0 }]] },
    'Mirror jobs to Notion': { main: [[{ node: 'Notion mirrored', type: 'main', index: 0 }]] },
  };

  return {
    name: 'Jober — job search, prefill, Gmail & Notion bridge',
    nodes,
    connections,
    active: false,
    settings: { executionOrder: 'v1', saveManualExecutions: true },
    pinData: {},
    tags: [{ name: 'jober' }],
    meta: { instanceId: 'jober-generated' },
  };
}
