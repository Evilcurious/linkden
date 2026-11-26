/* Jober Autofill — popup controller */

const $ = (id) => document.getElementById(id);
let payload = null;
let payloadUrl = '';

function parseLink(raw) {
  const value = (raw || '').trim();
  if (!value) return null;
  // Accept a full review URL, a payload URL, or a bare token + stored origin.
  try {
    const u = new URL(value);
    const m = u.pathname.match(/\/apply\/([^/]+)/);
    if (m) return { origin: u.origin, token: m[1] };
    const p = u.pathname.match(/\/api\/autofill\/([^/]+)\/payload/);
    if (p) return { origin: u.origin, token: p[1] };
  } catch {
    /* not a URL — treat as a bare token */
  }
  return { origin: null, token: value };
}

async function storedOrigin() {
  const { joberOrigin } = await chrome.storage.local.get('joberOrigin');
  return joberOrigin || '';
}

async function loadPayload(raw) {
  const parsed = parseLink(raw);
  if (!parsed) return;
  const origin = parsed.origin || (await storedOrigin());
  if (!origin) {
    showResult('err', 'Paste the full review link the first time so Jober knows your server address.');
    return;
  }
  payloadUrl = `${origin}/api/autofill/${parsed.token}/payload`;
  await chrome.storage.local.set({ joberOrigin: origin, joberToken: parsed.token, joberLink: raw });
  try {
    const res = await fetch(payloadUrl, { cache: 'no-store' });
    if (!res.ok) throw new Error(`Jober returned ${res.status}`);
    payload = await res.json();
    renderJob();
  } catch (e) {
    payload = null;
    $('fill').disabled = true;
    showResult('err', `Could not load the application: ${e.message}. Is your Jober server reachable?`);
  }
}

function renderJob() {
  const withValues = payload.fields.filter((f) => f.value);
  $('jobTitle').textContent = payload.job.title;
  $('jobCompany').textContent = `${payload.job.company}${payload.job.platform ? ` · ${payload.job.platform}` : ''}`;
  $('readyCount').textContent = withValues.length;
  $('reviewCount').textContent = withValues.filter((f) => f.confidence < 0.6).length;
  $('job').classList.remove('hidden');
  $('setup').classList.add('hidden');
  $('fill').disabled = false;
  $('subtitle').textContent = 'Ready to fill';
  if (payload.cv?.downloadUrl) {
    $('cv').classList.remove('hidden');
    $('cv').onclick = () => chrome.tabs.create({ url: payload.cv.downloadUrl });
  }
}

function showResult(kind, html) {
  const el = $('result');
  el.className = kind;
  el.innerHTML = html;
  el.classList.remove('hidden');
}

async function fillActiveTab() {
  if (!payload) return;
  $('fill').disabled = true;
  $('fill').textContent = 'Filling…';
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error('No active tab');
    if (!/^https?:/.test(tab.url || '')) throw new Error('Open the employer application form first (chrome:// pages cannot be filled).');

    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['filler.js'] });
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      args: [payload],
      func: (p) => {
        if (typeof window.__joberFiller !== 'function') return { error: 'Filler did not load' };
        return window.__joberFiller()(p);
      },
    });
    if (!result || result.error) throw new Error(result?.error || 'Fill failed');

    const parts = [`<b>${result.filled} fields filled.</b> Check the highlighted fields on the page.`];
    if (result.lowConfidence) parts.push(`${result.lowConfidence} amber field${result.lowConfidence > 1 ? 's' : ''} need a closer look.`);
    if (result.consentPending) parts.push(`${result.consentPending} consent checkbox${result.consentPending > 1 ? 'es' : ''} left for you to tick.`);
    if (result.missed?.length) {
      parts.push(`<details><summary>${result.missed.length} not matched</summary><ul>${result.missed.slice(0, 10).map((m) => `<li>${escapeHtml(m)}</li>`).join('')}</ul></details>`);
    }
    parts.push('Attach your CV, then press Submit yourself.');
    showResult(result.lowConfidence || result.missed?.length ? 'warn' : 'ok', parts.join('<br>'));

    // Report back so the Jober pipeline records the prefill.
    if (payload.reportUrl) {
      fetch(payload.reportUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filled: result.filled, missed: result.missed, consentPending: result.consentPending, url: tab.url }),
      }).catch(() => {});
    }
  } catch (e) {
    showResult('err', escapeHtml(e.message || String(e)));
  } finally {
    $('fill').disabled = false;
    $('fill').textContent = 'Fill this page';
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

$('save').onclick = async () => {
  await loadPayload($('link').value);
  if (payload) showResult('ok', 'Saved. Open the employer form and click <b>Fill this page</b>.');
};
$('link').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('save').click(); });
$('open').onclick = async () => {
  const { joberOrigin, joberToken } = await chrome.storage.local.get(['joberOrigin', 'joberToken']);
  const parsed = parseLink($('link').value);
  const origin = parsed?.origin || joberOrigin;
  const token = parsed?.token || joberToken;
  if (origin && token) chrome.tabs.create({ url: `${origin}/apply/${token}` });
};
$('fill').onclick = fillActiveTab;
$('change').onclick = async () => {
  payload = null;
  $('job').classList.add('hidden');
  $('cv').classList.add('hidden');
  $('setup').classList.remove('hidden');
  $('result').classList.add('hidden');
  $('fill').disabled = true;
  $('subtitle').textContent = 'Paste a review link, then fill the form';
  const { joberLink } = await chrome.storage.local.get('joberLink');
  $('link').value = joberLink || '';
  $('link').focus();
};

(async () => {
  const { joberLink, joberOrigin, joberToken } = await chrome.storage.local.get(['joberLink', 'joberOrigin', 'joberToken']);
  if (joberLink) $('link').value = joberLink;
  else if (joberOrigin && joberToken) $('link').value = `${joberOrigin}/apply/${joberToken}`;
  if ($('link').value) await loadPayload($('link').value);
})();
