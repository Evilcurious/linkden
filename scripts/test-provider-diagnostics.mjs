/**
 * Reproduces the two provider-test failures reported from the field, then checks
 * that the diagnostics explain them.
 *
 *   1. Ollama at http://127.0.0.1:11434/v1  → "fetch failed (10ms)"
 *      Nothing is listening, so fetch throws a bare TypeError with no cause shown.
 *
 *   2. A "deepseek" style OpenAI-compatible proxy → "Empty response (24529ms)"
 *      Reasoning models return message.content = null with the text in
 *      message.reasoning_content, and/or burn a tiny max_tokens budget on
 *      reasoning so finish_reason = "length". The old test used maxTokens: 20.
 *
 * Run: node scripts/test-provider-diagnostics.mjs
 */
import http from 'node:http';

const JOBER = (process.env.JOBER_URL || 'http://localhost:3000').replace(/\/+$/, '');
const PORT = Number(process.env.MOCK_LLM_PORT || 11500);
const BASE = `http://127.0.0.1:${PORT}/v1`;

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name}${extra ? ` — ${extra}` : ''}`); }
};

/* ------------------------- mock OpenAI-compatible LLM ---------------------- */

let mode = 'reasoning-null-content';
let lastBody = null;
let lastAuth = null;

const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };

    if (req.url.endsWith('/models')) {
      if (mode === 'html') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<html><body>Gateway</body></html>'); }
      if (mode === 'no-auth') return send(401, { error: { message: 'Incorrect API key provided' } });
      return send(200, { data: [{ id: 'deepseek-v4.1-flash-free' }, { id: 'llama3.1' }] });
    }
    if (req.url.endsWith('/chat/completions')) {
      try { lastBody = JSON.parse(raw); } catch { lastBody = null; }
      lastAuth = req.headers.authorization ?? null;
      if (mode === 'missing-header') {
        // Verbatim OpenRouter reply when no Authorization header arrives.
        if (!req.headers.authorization) return send(401, { error: { message: 'Missing Authentication header', code: 401 } });
        return send(200, { model: 'x', choices: [{ message: { role: 'assistant', content: 'JOBER OK' }, finish_reason: 'stop' }] });
      }
      if (mode === 'no-auth') return send(401, { error: { message: 'Incorrect API key provided' } });
      if (mode === 'reasoning-null-content') {
        // Exactly what a reasoning proxy returns when the token budget is tiny.
        return send(200, {
          model: 'deepseek-v4.1-flash-free',
          choices: [{ index: 0, message: { role: 'assistant', content: null, reasoning_content: 'The user said ping. I should reply JOBER OK.' }, finish_reason: 'length' }],
          usage: { completion_tokens: lastBody?.max_tokens ?? 20 },
        });
      }
      if (mode === 'reasoning-with-budget') {
        const enough = (lastBody?.max_tokens ?? 0) >= 128;
        return send(200, {
          model: 'deepseek-v4.1-flash-free',
          choices: [{ index: 0, message: { role: 'assistant', content: enough ? 'JOBER OK' : null, reasoning_content: 'thinking…' }, finish_reason: enough ? 'stop' : 'length' }],
        });
      }
      if (mode === 'error-in-200') return send(200, { error: { message: 'model not found: deepseek-v4.1-flash-free' } });
      if (mode === 'html') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<html>nope</html>'); }
      if (mode === 'content-array') {
        return send(200, { model: 'x', choices: [{ message: { role: 'assistant', content: [{ type: 'text', text: 'JOBER OK' }] }, finish_reason: 'stop' }] });
      }
      if (mode === 'healthy') return send(200, { model: 'x', choices: [{ message: { role: 'assistant', content: 'JOBER OK' }, finish_reason: 'stop' }] });
      return send(500, { error: { message: 'unhandled mode' } });
    }
    send(404, { error: { message: 'not found' } });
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
  const r = await api('/api/providers', { method: 'POST', body: JSON.stringify({ kind, baseUrl, model, apiKey, label: `diag-${kind}` }) });
  return r.data.provider.id;
};
const test = async (id) => (await api(`/api/providers/${id}`, { method: 'PATCH', body: JSON.stringify({ test: true }) })).data.test;
const del = async (id) => api(`/api/providers/${id}`, { method: 'DELETE' });

/* ---------------------------------- tests ---------------------------------- */

console.log('— 1. Ollama: nothing listening on 127.0.0.1:11434 —');
{
  const id = await mkProvider('ollama', 'http://127.0.0.1:11434/v1', 'llama3.1', '');
  const t = await test(id);
  console.log(`   note: ${t.note}`);
  if (t.hint) console.log(`   hint: ${t.hint}`);
  ok('fails', t.ok === false);
  ok('no longer a bare "fetch failed"', !/^fetch failed$/i.test(t.note.trim()), t.note);
  ok('names the real cause (refused/unreachable)', /refus|unreachable|not running|connect/i.test(t.note), t.note);
  ok('gives an actionable hint', Boolean(t.hint) && t.hint.length > 20, t.hint);
  ok('hint mentions how to start Ollama', /ollama serve|ollama pull|11434/i.test(t.hint ?? ''), t.hint);
  await del(id);
}

console.log('\n— 2. Reasoning proxy: content null, finish_reason length —');
{
  mode = 'reasoning-null-content';
  const id = await mkProvider('custom', BASE, 'deepseek-v4.1-flash-free');
  const t = await test(id);
  console.log(`   note: ${t.note}`);
  if (t.hint) console.log(`   hint: ${t.hint}`);
  ok('no longer the useless "Empty response"', !/^empty response$/i.test(t.note.trim()), t.note);
  ok('explains the token budget / reasoning', /token|reason|length/i.test(`${t.note} ${t.hint ?? ''}`), `${t.note} | ${t.hint}`);
  await del(id);
}

console.log('\n— 3. Same proxy, but the test now sends a usable token budget —');
{
  mode = 'reasoning-with-budget';
  const id = await mkProvider('custom', BASE, 'deepseek-v4.1-flash-free');
  const t = await test(id);
  console.log(`   note: ${t.note}  (max_tokens sent: ${lastBody?.max_tokens})`);
  ok('test sends >= 128 max_tokens', (lastBody?.max_tokens ?? 0) >= 128, String(lastBody?.max_tokens));
  ok('reasoning model now passes the test', t.ok === true, t.note);
  await del(id);
}

console.log('\n— 4. Reasoning text is recovered when content is null —');
{
  mode = 'reasoning-null-content';
  const id = await mkProvider('custom', BASE, 'deepseek-v4.1-flash-free');
  const t = await test(id);
  ok('reports finish_reason=length explicitly', /length|budget|token/i.test(`${t.note} ${t.hint ?? ''}`), t.note);
  ok('does not claim success on empty content', t.ok === false);
  await del(id);
}

console.log('\n— 5. Error smuggled inside a HTTP 200 body —');
{
  mode = 'error-in-200';
  const id = await mkProvider('custom', BASE, 'deepseek-v4.1-flash-free');
  const t = await test(id);
  console.log(`   note: ${t.note}`);
  ok('surfaces the provider error message', /model not found/i.test(t.note), t.note);
  ok('fails', t.ok === false);
  await del(id);
}

console.log('\n— 6. HTML instead of JSON (wrong URL / gateway page) —');
{
  mode = 'html';
  const id = await mkProvider('custom', BASE, 'deepseek-v4.1-flash-free');
  const t = await test(id);
  console.log(`   note: ${t.note}`);
  ok('detects a non-JSON response', /json|html|url|endpoint/i.test(`${t.note} ${t.hint ?? ''}`), t.note);
  ok('fails', t.ok === false);
  await del(id);
}

console.log('\n— 7. Content returned as an array of blocks —');
{
  mode = 'content-array';
  const id = await mkProvider('custom', BASE, 'x');
  const t = await test(id);
  ok('array-shaped content is understood', t.ok === true, t.note);
  await del(id);
}

console.log('\n— 8. Healthy endpoint still passes —');
{
  mode = 'healthy';
  const id = await mkProvider('custom', BASE, 'x');
  const t = await test(id);
  ok('healthy provider passes', t.ok === true, t.note);
  ok('latency reported', typeof t.latencyMs === 'number');
  await del(id);
}

console.log('\n— 9. Bad API key is explained —');
{
  mode = 'no-auth';
  const id = await mkProvider('custom', BASE, 'x');
  const t = await test(id);
  console.log(`   note: ${t.note}`);
  ok('auth failure is named', /key|auth|401/i.test(`${t.note} ${t.hint ?? ''}`), t.note);
  await del(id);
}

console.log('\n— 10. Model list probe helps separate URL vs model problems —');
{
  mode = 'healthy';
  const id = await mkProvider('custom', BASE, 'a-model-that-does-not-exist');
  const r = await api(`/api/providers/${id}/diagnose`, { method: 'POST' });
  if (r.status === 404) {
    ok('diagnose endpoint exists', false, 'route missing');
  } else {
    const d = r.data;
    console.log(`   reachable: ${d.reachable} | models: ${(d.models ?? []).length} | modelKnown: ${d.modelKnown}`);
    ok('diagnose endpoint exists', r.status === 200);
    ok('reports the endpoint reachable', d.reachable === true);
    ok('lists available models', Array.isArray(d.models) && d.models.length > 0, JSON.stringify(d.models));
    ok('flags the unknown model', d.modelKnown === false);
    ok('suggests a valid model', Boolean(d.hint) && /llama3\.1|deepseek/i.test(d.hint), d.hint);
  }
  await del(id);
}


console.log('\n— 11. OpenRouter with no stored key: never send an unauthenticated request —');
{
  mode = 'missing-header';
  lastAuth = 'untouched';
  const id = await mkProvider('openrouter', BASE, 'openai/gpt-4o-mini', '');
  const t = await test(id);
  console.log(`   note: ${t.note}`);
  console.log(`   hint: ${t.hint}`);
  ok('fails', t.ok === false);
  ok('no request left the machine', lastAuth === 'untouched', String(lastAuth));
  ok('says no key is stored', /no API key is stored/i.test(t.note), t.note);
  ok('mentions the missing Authorization header', /Authorization header/i.test(`${t.note} ${t.hint ?? ''}`), t.hint);
  ok('does not blame credit or an expired key', !/credit|unexpired/i.test(`${t.note} ${t.hint ?? ''}`), t.hint);
  ok('tells the user where to paste it', /Settings.*AI providers|Edit/i.test(t.hint ?? ''), t.hint);
  await del(id);
}

console.log('\n— 11b. Keyless endpoints are NOT blocked by the preflight —');
{
  mode = 'healthy';
  // custom / ollama / vllm / lmstudio legitimately need no key.
  for (const kind of ['custom', 'ollama', 'vllm', 'lmstudio']) {
    const id = await mkProvider(kind, BASE, 'x', '');
    const t = await test(id);
    ok(`${kind} works without a key`, t.ok === true, t.note);
    await del(id);
  }
}

console.log('\n— 12. The verbatim OpenRouter 401 is decoded as a missing header —');
{
  mode = 'missing-header';
  // ollama needs no key, so the preflight lets the request through and the mock
  // answers exactly as OpenRouter does when the header is absent.
  const id = await mkProvider('ollama', BASE, 'x', '');
  const t = await test(id);
  console.log(`   note: ${t.note}`);
  ok('fails', t.ok === false);
  ok('quotes the provider body', /Missing Authentication header/i.test(t.note), t.note);
  ok('explains no key was sent, not a bad key', /no API key|without an Authorization header/i.test(`${t.note} ${t.hint ?? ''}`), t.hint);
  ok('names both causes (unset / undecryptable)', /decrypt/i.test(t.hint ?? ''), t.hint);
  ok('does not blame credit', !/credit/i.test(t.hint ?? ''), t.hint);
  await del(id);
}

console.log('\n— 13. Pasted keys are trimmed before use —');
{
  mode = 'missing-header';
  const id = await mkProvider('openrouter', BASE, 'x', '  sk-or-v1-test-key\n');
  const t = await test(id);
  ok('trimmed key authenticates', t.ok === true, t.note);
  ok('header carries the trimmed key', lastAuth === 'Bearer sk-or-v1-test-key', String(lastAuth));
  await del(id);
}

console.log('\n— 14. A key that cannot be decrypted is reported as such —');
{
  mode = 'missing-header';
  const id = await mkProvider('openrouter', BASE, 'x', 'sk-or-v1-real-key');
  // Simulate a rotated app secret: the stored blob no longer opens.
  let corrupted = false;
  try {
    const { DatabaseSync } = await import('node:sqlite');
    const dbPath = process.env.JOBER_DB_PATH || 'data/jober.db';
    const db = new DatabaseSync(dbPath);
    const row = db.prepare('SELECT api_key_enc FROM providers WHERE id = ?').get(id);
    const parts = String(row.api_key_enc).split('.');
    parts[3] = Buffer.from('broken-auth-tag-xx').toString('base64url');
    db.prepare('UPDATE providers SET api_key_enc = ? WHERE id = ?').run(parts.join('.'), id);
    db.close();
    corrupted = true;
  } catch (e) {
    console.log(`   (skipped — no local database: ${e.message})`);
  }
  if (corrupted) {
    const listed = (await api('/api/providers')).data.providers.find((p) => p.id === id);
    ok('UI is told the key is undecryptable', listed.apiKeyStatus === 'undecryptable', JSON.stringify(listed.apiKeyStatus));
    ok('UI does not claim a key is set', listed.apiKeySet === false);
    ok('mask explains why', /cannot decrypt/i.test(listed.apiKeyMasked ?? ''), listed.apiKeyMasked);
    const t = await test(id);
    console.log(`   note: ${t.note}`);
    ok('test fails', t.ok === false);
    ok('says the key cannot be decrypted', /cannot decrypt/i.test(t.note), t.note);
    ok('names the encryption secret', /app-secret|JOBER_APP_SECRET/i.test(t.hint ?? ''), t.hint);
    ok('says to back up db and secret together', /together/i.test(t.hint ?? ''), t.hint);
    // With no usable key the app must fall back to its deterministic engine
    // rather than throwing on every scoring / CV / triage call.
    const boot = (await api('/api/bootstrap')).data;
    const others = (boot.providers ?? []).filter((x) => x.id !== id && x.enabled);
    if (!others.length) {
      ok('aiReady is false when the only key is unreadable', boot.aiReady === false, String(boot.aiReady));
    }
    const d = (await api(`/api/providers/${id}/diagnose`, { method: 'POST' })).data;
    ok('diagnose reports keyStatus', d.keyStatus === 'undecryptable', String(d.keyStatus));
    const keyCheck = (d.checks ?? []).find((c) => c.label === 'API key');
    ok('diagnose has a failing API key check', keyCheck && keyCheck.ok === false, JSON.stringify(keyCheck));
  }
  await del(id);
}

/* --------------------------------- cleanup --------------------------------- */
// Earlier runs could leak a provider if an assertion threw mid-group.
const leftover = (await api('/api/providers')).data.providers ?? [];
for (const p of leftover) if (p.label.startsWith('diag-')) await del(p.id);

server.close();
console.log(`\n${fail === 0 ? '✅' : '❌'}  ${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
