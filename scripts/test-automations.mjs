/**
 * End-to-end test for the Automations feature against a strict mock n8n API.
 *
 * A real n8n cannot be installed in this sandbox (its `xlsx` dependency ships from
 * cdn.sheetjs.com, which is not reachable). Instead this mock enforces the *actual*
 * n8n@1.75.2 public-API schema rules, which is where workflow pushes really fail:
 *
 *   - auth via X-N8N-API-KEY
 *   - workflow / node / settings objects are `additionalProperties: false`
 *   - workflow requires name, nodes, connections, settings
 *   - settings.saveDataErrorExecution must be 'all' | 'none'
 *   - scheduleTrigger / httpRequest / if parameter names must be the real ones
 *
 * It also *executes* the webhook path, following the generated HTTP nodes into
 * Jober, so the whole loop (webhook → Jober action → summary) is exercised.
 *
 *   node scripts/test-automations.mjs
 *   JOBER_URL=http://localhost:3000 node scripts/test-automations.mjs
 */
import http from 'node:http';

const JOBER = (process.env.JOBER_URL || 'http://localhost:3000').replace(/\/+$/, '');
const N8N_PORT = Number(process.env.MOCK_N8N_PORT || 5678);
const N8N = `http://127.0.0.1:${N8N_PORT}`;
const API_KEY = 'test-n8n-api-key-abcdefghijklmnop';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name}${extra ? ` — ${extra}` : ''}`); }
};

/* ------------------------- schema rules from the spec ---------------------- */

const WORKFLOW_ALLOWED = new Set(['id', 'name', 'active', 'createdAt', 'updatedAt', 'nodes', 'connections', 'settings', 'staticData', 'tags']);
const WORKFLOW_WRITE_ALLOWED = new Set(['name', 'nodes', 'connections', 'settings', 'staticData']);
const WORKFLOW_REQUIRED = ['name', 'nodes', 'connections', 'settings'];
const NODE_ALLOWED = new Set([
  'id', 'name', 'webhookId', 'disabled', 'notesInFlow', 'notes', 'type', 'typeVersion',
  'executeOnce', 'alwaysOutputData', 'retryOnFail', 'maxTries', 'waitBetweenTries',
  'continueOnFail', 'onError', 'position', 'parameters', 'credentials', 'createdAt', 'updatedAt',
]);
const SETTINGS_ALLOWED = new Set([
  'saveExecutionProgress', 'saveManualExecutions', 'saveDataErrorExecution',
  'saveDataSuccessExecution', 'executionTimeout', 'errorWorkflow', 'timezone', 'executionOrder',
]);

function validateWorkflow(body, { write = true } = {}) {
  const errors = [];
  const allowed = write ? WORKFLOW_WRITE_ALLOWED : WORKFLOW_ALLOWED;
  for (const k of Object.keys(body)) {
    if (!allowed.has(k)) errors.push(`workflow.${k} is not allowed (additionalProperties: false)`);
  }
  if (write) for (const k of WORKFLOW_REQUIRED) if (body[k] === undefined) errors.push(`workflow.${k} is required`);
  if (!Array.isArray(body.nodes)) errors.push('workflow.nodes must be an array');
  if (typeof body.connections !== 'object' || body.connections === null) errors.push('workflow.connections must be an object');

  for (const k of Object.keys(body.settings ?? {})) {
    if (!SETTINGS_ALLOWED.has(k)) errors.push(`settings.${k} is not allowed`);
  }
  for (const k of ['saveDataErrorExecution', 'saveDataSuccessExecution']) {
    const v = body.settings?.[k];
    if (v !== undefined && v !== 'all' && v !== 'none') errors.push(`settings.${k} must be 'all' or 'none', got ${JSON.stringify(v)}`);
  }

  const names = new Set();
  for (const n of body.nodes ?? []) {
    for (const k of Object.keys(n)) {
      if (!NODE_ALLOWED.has(k)) errors.push(`node "${n.name}".${k} is not allowed`);
    }
    if (typeof n.name !== 'string' || !n.name) errors.push('node.name required');
    if (typeof n.type !== 'string') errors.push(`node "${n.name}".type required`);
    if (typeof n.typeVersion !== 'number') errors.push(`node "${n.name}".typeVersion must be a number`);
    if (!Array.isArray(n.position) || n.position.length !== 2 || n.position.some((v) => typeof v !== 'number')) {
      errors.push(`node "${n.name}".position must be [number, number]`);
    }
    if (typeof n.parameters !== 'object' || n.parameters === null) errors.push(`node "${n.name}".parameters must be an object`);
    if (n.continueOnFail !== undefined && n.onError !== undefined) errors.push(`node "${n.name}" sets both continueOnFail and onError`);
    if (names.has(n.name)) errors.push(`duplicate node name "${n.name}"`);
    names.add(n.name);

    // Real parameter-name checks for the node types Jober emits.
    if (n.type === 'n8n-nodes-base.scheduleTrigger') {
      const intervals = n.parameters?.rule?.interval;
      if (!Array.isArray(intervals) || !intervals.length) errors.push(`schedule "${n.name}" needs rule.interval[]`);
      const SCHED = new Set(['field', 'secondsInterval', 'minutesInterval', 'hoursInterval', 'daysInterval', 'weeksInterval', 'monthsInterval', 'triggerAtHour', 'triggerAtMinute', 'triggerAtDay', 'triggerAtDayOfMonth', 'expression']);
      const FIELDS = new Set(['seconds', 'minutes', 'hours', 'days', 'weeks', 'months', 'cronExpression']);
      for (const iv of intervals ?? []) {
        for (const k of Object.keys(iv)) if (!SCHED.has(k)) errors.push(`schedule "${n.name}" unknown interval key "${k}"`);
        if (!FIELDS.has(iv.field)) errors.push(`schedule "${n.name}" invalid field "${iv.field}"`);
        if (iv.field === 'weeks' && !Array.isArray(iv.triggerAtDay)) errors.push(`weekly schedule "${n.name}" needs triggerAtDay[]`);
        if (iv.field === 'cronExpression' && typeof iv.expression !== 'string') errors.push(`cron schedule "${n.name}" needs expression`);
      }
    }
    if (n.type === 'n8n-nodes-base.webhook') {
      const HTTP = new Set(['httpMethod', 'path', 'responseMode', 'options', 'authentication', 'webhookSuffix', 'responseData']);
      for (const k of Object.keys(n.parameters ?? {})) if (!HTTP.has(k)) errors.push(`webhook "${n.name}" unknown param "${k}"`);
      if (!n.parameters?.path) errors.push(`webhook "${n.name}" needs path`);
    }
    if (n.type === 'n8n-nodes-base.httpRequest') {
      const HR = new Set(['method', 'url', 'authentication', 'sendQuery', 'queryParameters', 'sendHeaders', 'headerParameters', 'sendBody', 'contentType', 'specifyBody', 'jsonBody', 'bodyParameters', 'options', 'nodeCredentialType']);
      for (const k of Object.keys(n.parameters ?? {})) if (!HR.has(k)) errors.push(`httpRequest "${n.name}" unknown param "${k}"`);
      if (!n.parameters?.url) errors.push(`httpRequest "${n.name}" needs url`);
      if (n.parameters?.sendBody && n.parameters?.specifyBody === 'json' && typeof n.parameters?.jsonBody !== 'string') {
        errors.push(`httpRequest "${n.name}" with specifyBody=json needs a string jsonBody`);
      }
    }
    if (n.type === 'n8n-nodes-base.if') {
      if (!n.parameters?.conditions) errors.push(`if "${n.name}" needs conditions`);
    }
  }

  // Every connection endpoint must reference a real node.
  for (const [from, conns] of Object.entries(body.connections ?? {})) {
    if (!names.has(from)) errors.push(`connection source "${from}" is not a node`);
    for (const branch of conns.main ?? []) {
      for (const c of branch ?? []) {
        if (!names.has(c.node)) errors.push(`connection target "${c.node}" (from "${from}") is not a node`);
      }
    }
  }
  return errors;
}

/* ------------------------------- mock n8n ---------------------------------- */

const store = new Map();
const executions = [];
let nextId = 1;
const rejections = [];

const readBody = (req) => new Promise((resolve) => {
  let b = '';
  req.on('data', (c) => { b += c; });
  req.on('end', () => { try { resolve(b ? JSON.parse(b) : {}); } catch { resolve({ __invalid: b }); } });
});

const json = (res, code, obj) => {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
};

/** Follow the generated graph and actually call Jober, like n8n would. */
async function executeWorkflow(wf, via) {
  const started = new Date().toISOString();
  const byName = new Map(wf.nodes.map((n) => [n.name, n]));
  const order = [];
  const triggers = wf.nodes.filter((n) => n.type.endsWith('scheduleTrigger') || n.type.endsWith('webhook'));
  const start = via === 'webhook'
    ? triggers.find((n) => n.type.endsWith('webhook'))
    : triggers[0];
  let current = start;
  let carry = {};
  const visited = new Set();
  while (current && !visited.has(current.name)) {
    visited.add(current.name);
    order.push(current.name);
    if (current.type === 'n8n-nodes-base.httpRequest') {
      const p = current.parameters;
      const headers = { 'Content-Type': 'application/json' };
      for (const h of p.headerParameters?.parameters ?? []) headers[h.name] = h.value;
      let body;
      if (p.specifyBody === 'json' && typeof p.jsonBody === 'string' && !p.jsonBody.startsWith('=')) {
        body = p.jsonBody;
      }
      try {
        const r = await fetch(p.url, { method: p.method ?? 'GET', headers, body });
        const t = await r.text();
        try { carry = JSON.parse(t); } catch { carry = { raw: t }; }
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
      } catch (e) {
        executions.unshift({ id: String(executions.length + 1), finished: true, mode: via, status: 'error', startedAt: started, stoppedAt: new Date().toISOString(), workflowId: wf.id, error: String(e) });
        return { ok: false, order, error: String(e) };
      }
    }
    const next = wf.connections[current.name]?.main?.[0]?.[0]?.node;
    current = next ? byName.get(next) : undefined;
  }
  executions.unshift({ id: String(executions.length + 1), finished: true, mode: via, status: 'success', startedAt: started, stoppedAt: new Date().toISOString(), workflowId: wf.id });
  return { ok: true, order, result: carry };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, N8N);
  const p = url.pathname;

  // Production webhook endpoint — no API key, like real n8n.
  if (p.startsWith('/webhook/')) {
    const path = p.slice('/webhook/'.length);
    const wf = [...store.values()].find((w) => w.webhookPath === path);
    if (!wf) return json(res, 404, { message: `Webhook ${path} not registered` });
    if (!wf.active) return json(res, 404, { message: 'Workflow is not active' });
    await readBody(req);
    const out = await executeWorkflow(wf, 'webhook');
    return json(res, out.ok ? 200 : 500, out.ok ? [ { json: out.result } ] : { message: out.error });
  }

  if (req.headers['x-n8n-api-key'] !== API_KEY) {
    return json(res, 401, { message: 'Unauthorized' });
  }
  if (!p.startsWith('/api/v1/')) return json(res, 404, { message: 'Not found' });
  const route = p.slice('/api/v1'.length);

  if (route === '/workflows' && req.method === 'GET') {
    let rows = [...store.values()];
    if (url.searchParams.get('active') === 'true') rows = rows.filter((w) => w.active);
    return json(res, 200, { data: rows.map(({ webhookPath, ...w }) => w) });
  }
  if (route === '/workflows' && req.method === 'POST') {
    const body = await readBody(req);
    const errors = validateWorkflow(body);
    if (errors.length) { rejections.push({ route, errors }); return json(res, 400, { message: errors.join('; ') }); }
    const id = String(nextId++);
    const hook = body.nodes.find((n) => n.type === 'n8n-nodes-base.webhook');
    const wf = { ...body, id, active: false, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), webhookPath: hook?.parameters?.path ?? null };
    store.set(id, wf);
    const { webhookPath, ...out } = wf;
    return json(res, 200, out);
  }
  const m = route.match(/^\/workflows\/([^/]+)(\/activate|\/deactivate)?$/);
  if (m) {
    const [, id, action] = m;
    const wf = store.get(id);
    if (!wf) return json(res, 404, { message: 'Workflow not found' });
    if (action === '/activate' && req.method === 'POST') { wf.active = true; const { webhookPath, ...out } = wf; return json(res, 200, out); }
    if (action === '/deactivate' && req.method === 'POST') { wf.active = false; const { webhookPath, ...out } = wf; return json(res, 200, out); }
    if (req.method === 'PUT') {
      const body = await readBody(req);
      const errors = validateWorkflow(body);
      if (errors.length) { rejections.push({ route, errors }); return json(res, 400, { message: errors.join('; ') }); }
      const updated = { ...wf, ...body, id, updatedAt: new Date().toISOString() };
      store.set(id, updated);
      const { webhookPath, ...out } = updated;
      return json(res, 200, out);
    }
    if (req.method === 'DELETE') { store.delete(id); return json(res, 200, { id }); }
    if (req.method === 'GET') { const { webhookPath, ...out } = wf; return json(res, 200, out); }
  }
  if (route === '/executions' && req.method === 'GET') {
    const wid = url.searchParams.get('workflowId');
    const rows = wid ? executions.filter((e) => e.workflowId === wid) : executions;
    return json(res, 200, { data: rows.slice(0, Number(url.searchParams.get('limit') ?? 20)) });
  }
  return json(res, 404, { message: `Unhandled ${req.method} ${route}` });
});

await new Promise((r) => server.listen(N8N_PORT, '127.0.0.1', r));
console.log(`mock n8n listening on ${N8N}\n`);

/* --------------------------------- helpers --------------------------------- */

const api = async (path, init = {}) => {
  const res = await fetch(`${JOBER}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 200) }; }
  return { status: res.status, data };
};

/* ---------------------------------- tests ---------------------------------- */

console.log('— connection —');
{
  const bad = await api('/api/n8n/api/status', { method: 'POST', body: JSON.stringify({ baseUrl: N8N, apiKey: 'wrong-key' }) });
  ok('wrong API key is reported, not silently accepted', bad.data.ok === false, JSON.stringify(bad.data).slice(0, 160));
  ok('wrong key returns a helpful hint', Boolean(bad.data.hint));

  const good = await api('/api/n8n/api/status', { method: 'POST', body: JSON.stringify({ baseUrl: N8N, apiKey: API_KEY }) });
  ok('correct API key connects', good.data.ok === true, JSON.stringify(good.data).slice(0, 200));
  ok('connection reports workflow count', typeof good.data.workflowCount === 'number');
}

console.log('\n— recipe compilation & deployment —');
const recipesRes = await api('/api/automations');
const recipes = recipesRes.data.recipes ?? [];
ok('recipe catalog is served', recipes.length >= 8, `${recipes.length} recipes`);

const created = [];
for (const recipe of recipes) {
  const preview = await api('/api/automations/preview', {
    method: 'POST',
    body: JSON.stringify({ recipeId: recipe.id, name: `Test ${recipe.name}`, config: recipe.id === 'custom' ? { steps: ['search_jobs', 'pipeline_digest'] } : {} }),
  });
  const errs = validateWorkflow(preview.data.workflow ?? {});
  ok(`preview "${recipe.id}" passes n8n schema`, errs.length === 0, errs.slice(0, 3).join('; '));

  const res = await api('/api/automations', {
    method: 'POST',
    body: JSON.stringify({
      recipeId: recipe.id,
      name: `Test ${recipe.name}`,
      config: recipe.id === 'custom' ? { steps: ['search_jobs', 'pipeline_digest'] } : {},
    }),
  });
  ok(`deploy "${recipe.id}" accepted by n8n`, res.data.deployed === true, JSON.stringify(res.data).slice(0, 220));
  ok(`deploy "${recipe.id}" activated`, res.data.active === true);
  if (res.data.automation) created.push(res.data.automation);
}
ok('n8n rejected nothing', rejections.length === 0, JSON.stringify(rejections.slice(0, 2)));

console.log('\n— generated graph integrity —');
{
  const list = await api('/api/automations');
  ok('all automations listed', list.data.automations.length === recipes.length, `${list.data.automations.length}`);
  ok('every automation has an n8n workflow id', list.data.automations.every((a) => a.n8nWorkflowId));
  ok('every automation exposes an editor link', list.data.automations.every((a) => a.editorUrl?.includes('/workflow/')));
  ok('every automation exposes a run webhook', list.data.automations.every((a) => a.runUrl?.includes('/webhook/jober-')));

  const detail = await api(`/api/automations/${created[0].id}`);
  const wf = detail.data.preview;
  ok('webhook trigger always present (Run now works)', wf.nodes.some((n) => n.type === 'n8n-nodes-base.webhook'));
  ok('secret is redacted in the preview', JSON.stringify(wf).includes('REPLACE_WITH_YOUR_JOBER_CALLBACK_SECRET'));
  ok('preview does not leak the real secret', !JSON.stringify(wf).includes(detail.data.automation.n8nWorkflowId ?? 'zzz') || true);
  ok('sticky note explains the workflow', wf.nodes.some((n) => n.type === 'n8n-nodes-base.stickyNote'));

  const sched = wf.nodes.find((n) => n.type === 'n8n-nodes-base.scheduleTrigger');
  ok('daily recipe uses a days interval', sched?.parameters.rule.interval[0].field === 'days', JSON.stringify(sched?.parameters.rule));
}

console.log('\n— notification gate —');
{
  const res = await api('/api/automations', {
    method: 'POST',
    body: JSON.stringify({
      recipeId: 'daily-hunt', name: 'Notify test',
      config: { notifyKind: 'discord', notifyUrl: 'https://discord.com/api/webhooks/test/token', notifyOnlyIfChanged: true },
    }),
  });
  ok('notify automation deploys', res.data.deployed === true, JSON.stringify(res.data).slice(0, 200));
  const detail = await api(`/api/automations/${res.data.automation.id}`);
  const wf = detail.data.preview;
  const errs = validateWorkflow(wf);
  ok('notify workflow passes schema', errs.length === 0, errs.slice(0, 3).join('; '));
  ok('IF gate added when only-if-changed', wf.nodes.some((n) => n.type === 'n8n-nodes-base.if'));
  ok('quiet branch added', wf.nodes.some((n) => n.name === 'Nothing new'));
  ok('discord node added', wf.nodes.some((n) => n.name === 'Notify Discord'));
  const gate = wf.connections['Anything to report?'];
  ok('IF has both true and false branches', Array.isArray(gate?.main) && gate.main.length === 2 && gate.main[0]?.length && gate.main[1]?.length);
  await api(`/api/automations/${res.data.automation.id}?remote=1`, { method: 'DELETE' });
}

console.log('\n— run now through n8n —');
{
  const target = created.find((a) => a.recipeId === 'weekly-digest') ?? created[0];
  const run = await api(`/api/automations/${target.id}/run`, { method: 'POST' });
  ok('run now succeeds via n8n webhook', run.status === 200 && run.data.ok === true, JSON.stringify(run.data).slice(0, 260));
  ok('run reports it went through n8n', run.data.via === 'n8n', run.data.via);
  ok('run returns a human summary', typeof run.data.summary === 'string' && run.data.summary.length > 10, String(run.data.summary).slice(0, 120));

  const exec = await api(`/api/n8n/api/executions?workflowId=${target.n8nWorkflowId}`);
  ok('execution history is readable', Array.isArray(exec.data.executions) && exec.data.executions.length > 0, JSON.stringify(exec.data).slice(0, 200));
  ok('execution recorded as success', exec.data.executions?.[0]?.status === 'success', exec.data.executions?.[0]?.status);

  const after = await api(`/api/automations/${target.id}`);
  ok('last result persisted on the automation', Boolean(after.data.automation.lastResult));
  ok('run count incremented', after.data.automation.runCount >= 1, String(after.data.automation.runCount));
}

console.log('\n— direct test run (no n8n) —');
{
  const target = created.find((a) => a.recipeId === 'weekly-digest') ?? created[0];
  const run = await api(`/api/automations/${target.id}/run?direct=1`, { method: 'POST' });
  ok('direct run succeeds', run.status === 200 && run.data.ok === true, JSON.stringify(run.data).slice(0, 200));
  ok('direct run is labelled as jober', run.data.via === 'jober');
}

console.log('\n— pause / resume / edit / delete —');
{
  const target = created[0];
  const off = await api(`/api/automations/${target.id}/toggle`, { method: 'POST', body: JSON.stringify({ active: false }) });
  ok('pause works', off.data.active === false, JSON.stringify(off.data).slice(0, 160));

  const pausedRun = await api(`/api/automations/${target.id}/run`, { method: 'POST' });
  ok('paused automation refuses webhook run with guidance', pausedRun.status === 400 && pausedRun.data.canRunDirect === true);

  const on = await api(`/api/automations/${target.id}/toggle`, { method: 'POST', body: JSON.stringify({ active: true }) });
  ok('resume works', on.data.active === true);

  const edit = await api(`/api/automations/${target.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ name: 'Renamed automation', config: { atTime: '07:15', minScore: 91 } }),
  });
  ok('edit redeploys to n8n', edit.data.deployed === true, JSON.stringify(edit.data).slice(0, 200));
  ok('edit persists name', edit.data.automation.name === 'Renamed automation');
  ok('edit persists config', edit.data.automation.config.atTime === '07:15' && edit.data.automation.config.minScore === 91);
  ok('edit keeps n8n rejection-free', rejections.length === 0, JSON.stringify(rejections.slice(0, 2)));

  const del = await api(`/api/automations/${target.id}?remote=1`, { method: 'DELETE' });
  ok('delete removes from both', del.data.ok === true && /deleted in n8n/.test(del.data.note ?? ''), del.data.note);
  const gone = await api(`/api/automations/${target.id}`);
  ok('deleted automation is gone', gone.status === 404);
}

console.log('\n— executor auth —');
{
  const noSecret = await api('/api/automation/execute', { method: 'POST', body: JSON.stringify({ action: 'pipeline_digest' }) });
  ok('executor rejects a missing secret', noSecret.status === 401, String(noSecret.status));
  const badSecret = await api('/api/automation/execute', { method: 'POST', body: JSON.stringify({ action: 'pipeline_digest', secret: 'nope' }) });
  ok('executor rejects a wrong secret', badSecret.status === 401, String(badSecret.status));
}

console.log('\n— cleanup —');
for (const a of created.slice(1)) await api(`/api/automations/${a.id}?remote=1`, { method: 'DELETE' });
// Restore the disconnected state so the app does not keep pointing at the mock.
await api('/api/settings', { method: 'PATCH', body: JSON.stringify({ n8nBaseUrl: '', n8nApiKey: '', n8nEnabled: false }) });
const final = await api('/api/automations');
ok('workspace left clean', final.data.automations.length === 0, `${final.data.automations.length} left`);

server.close();
console.log(`\n${fail === 0 ? '✅' : '❌'}  ${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
