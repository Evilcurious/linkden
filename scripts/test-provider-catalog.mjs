/**
 * Checks the expanded provider catalog and the endpoints that cannot be guessed:
 * Curiosity's LLM Router (where each "model" is a provider UID), Azure OpenAI
 * (deployment path + api-key header), the Anthropic-protocol router, and the
 * self-hosted servers.
 *
 * Run against a serving Jober:  node scripts/test-provider-catalog.mjs
 */
import http from 'node:http';
import { readFileSync } from 'node:fs';

const JOBER = (process.env.JOBER_URL || 'http://localhost:3000').replace(/\/+$/, '');
const PORT = Number(process.env.MOCK_CATALOG_PORT || 11501);
const HOST = `http://127.0.0.1:${PORT}`;

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name}${extra ? ` — ${extra}` : ''}`); }
};

/* ------------------------------- mock backends ----------------------------- */

const UID = 'b7f3c1a2-4d5e-6f70-8192-a3b4c5d6e7f8';
const captured = { azureHeaders: null, azureQuery: null, anthropicHeaders: null, routerAuth: null };
let routerMode = 'healthy';

const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    const u = new URL(req.url, HOST);
    const path = u.pathname;
    const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    const openAiReply = (model) => send(200, { model, choices: [{ message: { role: 'assistant', content: 'JOBER OK' }, finish_reason: 'stop' }] });

    // Curiosity LLM Router — OpenAI protocol. Model ids are provider UIDs.
    if (path === '/llm-router/openai/v1/models') {
      captured.routerAuth = req.headers.authorization ?? null;
      if (routerMode === 'bad-token') return send(401, { error: { message: 'Invalid or expired token' } });
      return send(200, { data: [{ id: UID }, { id: 'llm-anthropic-claude' }, { id: 'disabled-provider-uid' }] });
    }
    if (path === '/llm-router/openai/v1/chat/completions') {
      captured.routerAuth = req.headers.authorization ?? null;
      if (routerMode === 'bad-token') return send(401, { error: { message: 'Invalid or expired token' } });
      const body = JSON.parse(raw || '{}');
      if (body.model === 'disabled-provider-uid') return send(503, { error: { message: 'Provider is not available' } });
      if (body.model !== UID && body.model !== 'llm-anthropic-claude') {
        return send(404, { error: { code: 'model_not_found', message: `No provider matches "${body.model}"` } });
      }
      return openAiReply(body.model);
    }

    // Curiosity LLM Router — Anthropic protocol (SDK path ends /anthropic/v1).
    if (path === '/llm-router/anthropic/v1/models') {
      return send(200, { data: [{ id: UID }] });
    }
    if (path === '/llm-router/anthropic/v1/messages') {
      captured.anthropicHeaders = { key: req.headers['x-api-key'] ?? null, version: req.headers['anthropic-version'] ?? null };
      return send(200, { content: [{ type: 'text', text: 'JOBER OK' }], stop_reason: 'end_turn' });
    }

    // Azure OpenAI — deployment-scoped chat, resource-scoped model list.
    if (path === '/openai/models') {
      captured.azureQuery = u.searchParams.get('api-version');
      return send(200, { data: [{ id: 'my-deployment' }] });
    }
    if (path === '/openai/deployments/my-deployment/chat/completions') {
      captured.azureHeaders = { apiKey: req.headers['api-key'] ?? null, auth: req.headers.authorization ?? null };
      captured.azureQuery = u.searchParams.get('api-version');
      if (!req.headers['api-key']) return send(401, { error: { message: 'Access denied due to missing subscription key' } });
      return openAiReply('my-deployment');
    }

    // Generic OpenAI-compatible server (LM Studio / vLLM / Spark shape).
    if (path.endsWith('/models')) return send(200, { data: [{ id: 'local-model.gguf' }, { id: 'qwen2.5-7b-instruct' }] });
    if (path.endsWith('/chat/completions')) return openAiReply('local-model.gguf');

    send(404, { error: { message: `unhandled path ${path}` } });
  });
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

/* --------------------------------- helpers --------------------------------- */

const api = async (path, init = {}) => {
  const res = await fetch(`${JOBER}${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) } });
  const t = await res.text();
  try { return { status: res.status, data: JSON.parse(t) }; } catch { return { status: res.status, data: { raw: t.slice(0, 200) } }; }
};
const mkProvider = async (kind, baseUrl, model, apiKey = 'test-key') => {
  const r = await api('/api/providers', { method: 'POST', body: JSON.stringify({ kind, baseUrl, model, apiKey, label: `cat-${kind}` }) });
  if (!r.data.provider) throw new Error(`could not create ${kind}: ${JSON.stringify(r.data)}`);
  return r.data.provider.id;
};
const test = async (id) => (await api(`/api/providers/${id}`, { method: 'PATCH', body: JSON.stringify({ test: true }) })).data.test;
const probe = async (payload) => api('/api/providers/probe', { method: 'POST', body: JSON.stringify(payload) });
const del = async (id) => api(`/api/providers/${id}`, { method: 'DELETE' });

const before = (await api('/api/providers')).data.providers ?? [];
const previousDefault = before.find((p) => p.isDefault)?.id;

/* ---------------------------------- tests ---------------------------------- */

console.log('— 1. Catalog integrity —');
{
  const boot = (await api('/api/bootstrap')).data;
  const cat = boot.catalog.providers;
  const groups = boot.catalog.providerGroups ?? [];
  console.log(`   ${cat.length} providers in ${groups.length} groups`);
  ok('at least 25 providers', cat.length >= 25, String(cat.length));
  ok('kinds are unique', new Set(cat.map((c) => c.kind)).size === cat.length);
  ok('groups are served to the UI', groups.length >= 4, JSON.stringify(groups));
  ok('every provider belongs to a served group', cat.every((c) => groups.some((g) => g.id === c.group)), cat.filter((c) => !groups.some((g) => g.id === c.group)).map((c) => c.kind).join(','));
  ok('families are known', cat.every((c) => ['openai', 'anthropic', 'gemini'].includes(c.family)));
  ok('every provider has a label and note', cat.every((c) => c.label && c.note));
  ok('hosted endpoints are https with no trailing slash', cat.filter((c) => c.group === 'hosted' || c.group === 'popular').every((c) => !c.baseUrl || (c.baseUrl.startsWith('https://') && !c.baseUrl.endsWith('/'))));
  ok('fetch-models providers do not invent a default model', cat.filter((c) => c.fetchModels && !['ollama', 'fireworks', 'deepinfra', 'huggingface', 'nebius'].includes(c.kind)).every((c) => c.defaultModel === ''));

  const kinds = cat.map((c) => c.kind);
  for (const k of ['curiosity', 'curiosity-anthropic', 'curiosity-spark', 'azure', 'xai', 'cerebras', 'fireworks', 'deepinfra', 'moonshot', 'zai', 'qwen', 'lmstudio', 'vllm', 'llamacpp', 'litellm', 'jan']) {
    ok(`catalog includes ${k}`, kinds.includes(k));
  }

  // The TS union must not drift from the catalog.
  const types = readFileSync(new URL('../src/lib/types.ts', import.meta.url), 'utf8');
  const union = types.split('export type ProviderKind =')[1].split(';')[0];
  const declared = [...union.matchAll(/'([a-z-]+)'/g)].map((m) => m[1]);
  ok('ProviderKind union matches the catalog exactly',
    declared.length === kinds.length && kinds.every((k) => declared.includes(k)),
    `union=${declared.length} catalog=${kinds.length}`);

  // Docs quote the catalog size — catch drift when a provider is added.
  for (const doc of ['README.md', 'PROVIDERS.md']) {
    const text = readFileSync(new URL(`../${doc}`, import.meta.url), 'utf8');
    const stated = [...text.matchAll(/(\d+) presets/g)].map((m) => Number(m[1]));
    ok(`${doc} states the real provider count`, stated.length > 0 && stated.every((n) => n === cat.length), `${doc}: ${stated.join(',')} vs ${cat.length}`);
  }

  const cur = cat.find((c) => c.kind === 'curiosity');
  ok('Curiosity preset needs a user-supplied URL', cur.baseUrl === '' && cur.needsKey === true);
  ok('Curiosity preset explains provider UIDs', /UID/i.test(cur.note), cur.note);
  ok('Curiosity preset links its docs', /docs\.curiosity\.ai/.test(cur.docsUrl ?? ''), cur.docsUrl);
  const spark = cat.find((c) => c.kind === 'curiosity-spark');
  ok('Spark preset uses port 8080 and the sk-spark- prefix', /:8080\/v1$/.test(spark.baseUrl) && spark.keyPrefix === 'sk-spark-', spark.baseUrl);
  const az = cat.find((c) => c.kind === 'azure');
  ok('Azure preset explains the deployment path', /deployments/.test(az.note), az.note);
}

console.log('\n— 2. Curiosity router: discover provider UIDs before saving —');
{
  const r = await probe({ kind: 'curiosity', baseUrl: `${HOST}/llm-router/openai/v1`, apiKey: 'endpoint-token' });
  console.log(`   models: ${(r.data.models ?? []).join(', ')}`);
  ok('probe route exists', r.status === 200, String(r.status));
  ok('lists the workspace UIDs', (r.data.models ?? []).includes(UID), JSON.stringify(r.data.models));
  ok('probe reports ok', r.data.ok === true);
  ok('probe never echoes the key', !JSON.stringify(r.data).includes('endpoint-token'));
}

console.log('\n— 3. Curiosity router: a real UID completes —');
{
  const id = await mkProvider('curiosity', `${HOST}/llm-router/openai/v1`, UID, 'endpoint-token');
  const t = await test(id);
  ok('completion through the router passes', t.ok === true, t.note);
  ok('bearer token was sent', captured.routerAuth === 'Bearer endpoint-token', String(captured.routerAuth));
  await del(id);
}

console.log('\n— 4. Curiosity router: wrong model id is explained as a UID problem —');
{
  const id = await mkProvider('curiosity', `${HOST}/llm-router/openai/v1`, 'gpt-4o', 'endpoint-token');
  const d = (await api(`/api/providers/${id}/diagnose`, { method: 'POST' })).data;
  console.log(`   hint: ${(d.hint ?? '').split('\n')[0]}`);
  ok('diagnose fails', d.ok === false);
  ok('hint explains model ids are provider UIDs', /UID/i.test(d.hint ?? ''), d.hint);
  ok('hint suggests a real UID', (d.hint ?? '').includes(UID), d.hint);
  await del(id);
}

console.log('\n— 5. Curiosity router: resolved but unusable provider (503) —');
{
  const id = await mkProvider('curiosity', `${HOST}/llm-router/openai/v1`, 'disabled-provider-uid', 'endpoint-token');
  const t = await test(id);
  console.log(`   note: ${t.note}`);
  ok('fails', t.ok === false);
  ok('points at the Curiosity provider settings', /LLM Providers|Manage/i.test(`${t.note} ${t.hint ?? ''}`), t.hint);
  await del(id);
}

console.log('\n— 6. Curiosity router: bad endpoint token (401) —');
{
  routerMode = 'bad-token';
  const id = await mkProvider('curiosity', `${HOST}/llm-router/openai/v1`, UID, 'wrong-token');
  const t = await test(id);
  console.log(`   hint: ${t.hint}`);
  ok('fails', t.ok === false);
  ok('tells the user where to mint a token', /Access.*Tokens|endpoint token/i.test(t.hint ?? ''), t.hint);
  await del(id);
  routerMode = 'healthy';
}

console.log('\n— 7. Curiosity router over the Anthropic protocol —');
{
  const base = `${HOST}/llm-router/anthropic/v1`;
  const p = await probe({ kind: 'curiosity-anthropic', baseUrl: base, apiKey: 'endpoint-token' });
  ok('models listed on the anthropic path', (p.data.models ?? []).includes(UID), JSON.stringify(p.data.models));
  const id = await mkProvider('curiosity-anthropic', base, UID, 'endpoint-token');
  const t = await test(id);
  ok('messages call succeeds', t.ok === true, t.note);
  ok('sent x-api-key, not a bearer token', captured.anthropicHeaders?.key === 'endpoint-token', JSON.stringify(captured.anthropicHeaders));
  ok('sent anthropic-version', Boolean(captured.anthropicHeaders?.version));
  await del(id);
}

console.log('\n— 8. Azure OpenAI: deployment path, api-version and api-key header —');
{
  const base = `${HOST}/openai/deployments/my-deployment`;
  const p = await probe({ kind: 'azure', baseUrl: base, apiKey: 'azure-key' });
  ok('model probe rewrites to the resource-scoped list', (p.data.models ?? []).includes('my-deployment'), JSON.stringify(p.data));
  const id = await mkProvider('azure', base, 'my-deployment', 'azure-key');
  const t = await test(id);
  console.log(`   api-version: ${captured.azureQuery} | headers: ${JSON.stringify(captured.azureHeaders)}`);
  ok('azure completion passes', t.ok === true, t.note);
  ok('api-version was appended', Boolean(captured.azureQuery), String(captured.azureQuery));
  ok('used the api-key header', captured.azureHeaders?.apiKey === 'azure-key', JSON.stringify(captured.azureHeaders));
  ok('did not send a bearer token', !captured.azureHeaders?.auth, String(captured.azureHeaders?.auth));
  await del(id);
}

console.log('\n— 9. Self-hosted presets list whatever the server loaded —');
{
  for (const [kind, path] of [['curiosity-spark', '/v1'], ['lmstudio', '/v1'], ['vllm', '/v1'], ['llamacpp', '/v1'], ['litellm', '/v1'], ['jan', '/v1']]) {
    const p = await probe({ kind, baseUrl: `${HOST}${path}`, apiKey: kind === 'curiosity-spark' ? 'sk-spark-test' : '' });
    ok(`${kind} discovers served models`, (p.data.models ?? []).includes('local-model.gguf'), JSON.stringify(p.data.models));
  }
  const id = await mkProvider('curiosity-spark', `${HOST}/v1`, 'local-model.gguf', 'sk-spark-test');
  const t = await test(id);
  ok('Spark completion passes', t.ok === true, t.note);
  await del(id);
}

console.log('\n— 10. Refused local connections give server-specific advice —');
{
  const cases = [
    ['lmstudio', 'http://127.0.0.1:1234/v1', /Developer|Start Server/i],
    ['vllm', 'http://127.0.0.1:8000/v1', /vllm serve/i],
    ['llamacpp', 'http://127.0.0.1:8081/v1', /llama-server/i],
    ['jan', 'http://127.0.0.1:1337/v1', /Local API Server|Jan/i],
  ];
  for (const [kind, url, re] of cases) {
    const id = await mkProvider(kind, url, 'some-model', '');
    const t = await test(id);
    ok(`${kind} hint says how to start it`, re.test(t.hint ?? ''), t.hint);
    await del(id);
  }
}

console.log('\n— 11. Saving is validated instead of silently defaulting —');
{
  const bad = await api('/api/providers', { method: 'POST', body: JSON.stringify({ kind: 'not-a-provider', model: 'x' }) });
  ok('unknown kind rejected', bad.status === 400, String(bad.status));
  const noUrl = await api('/api/providers', { method: 'POST', body: JSON.stringify({ kind: 'curiosity', model: UID }) });
  ok('Curiosity without a base URL rejected', noUrl.status === 400 && /base URL/i.test(noUrl.data.error ?? ''), JSON.stringify(noUrl.data));
  const noModel = await api('/api/providers', { method: 'POST', body: JSON.stringify({ kind: 'curiosity-spark', baseUrl: `${HOST}/v1` }) });
  ok('model-less preset rejected, not defaulted to gpt-4o-mini', noModel.status === 400 && /Fetch models/i.test(noModel.data.error ?? ''), JSON.stringify(noModel.data));
  const id = await mkProvider('lmstudio', `${HOST}/v1`, 'local-model.gguf', '');
  const emptyModel = await api(`/api/providers/${id}`, { method: 'PATCH', body: JSON.stringify({ model: '  ' }) });
  ok('empty model on edit rejected', emptyModel.status === 400, String(emptyModel.status));
  const badKind = await api(`/api/providers/${id}`, { method: 'PATCH', body: JSON.stringify({ kind: 'nope' }) });
  ok('unknown kind on edit rejected', badKind.status === 400, String(badKind.status));
  await del(id);
}

console.log('\n— 12. Probe validates its input —');
{
  const bad = await probe({ kind: 'nope', baseUrl: `${HOST}/v1` });
  ok('unknown kind rejected', bad.status === 400, String(bad.status));
  const noUrl = await probe({ kind: 'curiosity' });
  ok('missing base URL rejected', noUrl.status === 400, String(noUrl.status));
}

/* --------------------------------- cleanup --------------------------------- */

const after = (await api('/api/providers')).data.providers ?? [];
for (const p of after) if (p.label.startsWith('cat-')) await del(p.id);
if (previousDefault) await api(`/api/providers/${previousDefault}`, { method: 'PATCH', body: JSON.stringify({ isDefault: true }) });
const final = (await api('/api/providers')).data.providers ?? [];
ok('no test providers left behind', final.length === before.length, `${before.length} → ${final.length}`);

server.close();
console.log(`\n${fail === 0 ? '✅' : '❌'}  ${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
