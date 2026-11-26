/**
 * Proves the Jober autofill engine really fills a messy, real-world ATS form.
 * Run: node scripts/test-autofill.mjs   (optionally against a live Jober server)
 *
 *   JOBER_URL=http://localhost:3000 JOBER_TOKEN=<autofill token> node scripts/test-autofill.mjs
 *
 * With no env vars it uses a representative synthetic payload.
 */
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';

/* The filler source lives in TypeScript; extract the template literal. */
const ts = readFileSync(new URL('../src/lib/autofill.ts', import.meta.url), 'utf8');
const match = ts.match(/export const FILLER_SOURCE = String\.raw`([\s\S]*?)\n`;/);
if (!match) throw new Error('Could not locate FILLER_SOURCE in src/lib/autofill.ts');
const FILLER_SOURCE = match[1];

/* A deliberately awkward form: mixed label styles, no autocomplete on some,
   wrapper divs, a select, radios, a checkbox, and decoy fields. */
const FORM_HTML = `<!doctype html><html><body>
<form id="apply">
  <div class="field"><label for="fn">First name *</label><input id="fn" name="candidate_first" type="text"></div>
  <div class="field"><label for="ln">Last name *</label><input id="ln" name="candidate_last" type="text"></div>
  <div class="field"><label>Email address</label><input name="emailAddress" type="email" autocomplete="email"></div>
  <div class="field"><span class="label">Phone number</span><input name="phone" type="tel"></div>
  <div class="field"><label for="city">City</label><input id="city" name="city" type="text"></div>
  <div class="field"><label for="country">Country</label><input id="country" name="country" type="text"></div>
  <div class="field"><label for="li">LinkedIn profile</label><input id="li" name="linkedinUrl" type="url"></div>
  <div class="field"><label for="gh">GitHub</label><input id="gh" name="github_url" type="url"></div>
  <div class="field"><label for="yoe">Years of experience</label><input id="yoe" name="totalYearsExperience" type="number"></div>
  <div class="field"><label for="sal">Expected salary (annual)</label><input id="sal" name="salaryExpectation" type="text"></div>
  <div class="field"><label for="notice">Notice period</label><input id="notice" name="noticePeriod" type="text"></div>
  <div class="field">
    <label for="auth">Are you legally authorised to work in this location?</label>
    <select id="auth" name="workAuthorization"><option value="">Select…</option><option value="yes">Yes</option><option value="no">No</option></select>
  </div>
  <div class="field">
    <label for="sponsor">Will you require visa sponsorship?</label>
    <select id="sponsor" name="needsSponsorship"><option value="">Select…</option><option value="Y">Yes</option><option value="N">No</option></select>
  </div>
  <fieldset><legend>Are you willing to relocate?</legend>
    <label><input type="radio" name="relocate" value="yes"> Yes</label>
    <label><input type="radio" name="relocate" value="no"> No</label>
  </fieldset>
  <div class="field"><label for="cover">Cover letter</label><textarea id="cover" name="coverLetter" rows="6"></textarea></div>
  <div class="field"><label for="why">Why do you want to work here?</label><textarea id="why" name="motivation"></textarea></div>
  <div class="field"><label for="edu">Highest level of education</label><input id="edu" name="education" type="text"></div>
  <div class="field"><label><input type="checkbox" name="agreeTerms"> I agree to the terms</label></div>
  <div class="field"><label for="resume">Upload resume</label><input id="resume" name="resume" type="file"></div>
  <input type="hidden" name="csrf" value="abc123">
  <input type="password" name="password" placeholder="Create a password">
  <button type="submit">Submit application</button>
</form>
</body></html>`;

const SYNTHETIC = {
  job: { title: 'Senior Full-Stack Engineer', company: 'Northwind Labs' },
  cv: { downloadUrl: 'https://jober.example.com/api/cv/x/download' },
  fields: [
    { key: 'f0', question: 'First name', value: 'Ayesha', kind: 'text', confidence: 1, match: ['first name', 'firstname', 'fname', 'given name'], autocomplete: 'given-name' },
    { key: 'f1', question: 'Last name', value: 'Rahman', kind: 'text', confidence: 1, match: ['last name', 'lastname', 'lname', 'surname', 'family name'], autocomplete: 'family-name' },
    { key: 'f2', question: 'Email address', value: 'ayesha.rahman@example.com', kind: 'text', confidence: 1, match: ['email', 'e-mail', 'email address'], autocomplete: 'email' },
    { key: 'f3', question: 'Phone number', value: '+92 300 1234567', kind: 'text', confidence: 1, match: ['phone', 'mobile', 'telephone', 'tel', 'phone number'], autocomplete: 'tel' },
    { key: 'f4', question: 'City', value: 'Lahore', kind: 'text', confidence: 1, match: ['city', 'town', 'locality'], autocomplete: 'address-level2' },
    { key: 'f5', question: 'Country', value: 'Pakistan', kind: 'text', confidence: 1, match: ['country', 'nation'], autocomplete: 'country-name' },
    { key: 'f6', question: 'LinkedIn profile', value: 'https://linkedin.com/in/example-ayesha', kind: 'text', confidence: 0.95, match: ['linkedin', 'linked in'] },
    { key: 'f7', question: 'GitHub profile', value: 'https://github.com/example-ayesha', kind: 'text', confidence: 0.95, match: ['github', 'git hub'] },
    { key: 'f8', question: 'Years of relevant experience', value: '6', kind: 'number', confidence: 0.95, match: ['years of experience', 'years experience', 'total experience', 'yoe'] },
    { key: 'f9', question: 'Expected salary', value: '70000 USD', kind: 'text', confidence: 0.9, match: ['salary', 'compensation', 'expected salary', 'desired salary'] },
    { key: 'f10', question: 'Notice period / earliest start date', value: '30 days', kind: 'text', confidence: 0.9, match: ['notice', 'notice period', 'start date', 'availability'] },
    { key: 'f11', question: 'Are you legally authorised to work in this location?', value: 'Yes', kind: 'boolean', confidence: 0.8, match: ['authorized', 'authorised', 'authorization', 'authorisation', 'right to work', 'legally', 'eligible to work'] },
    { key: 'f12', question: 'Will you now or in the future require visa sponsorship?', value: 'Yes', kind: 'boolean', confidence: 0.95, match: ['sponsor', 'sponsorship', 'visa'] },
    { key: 'f13', question: 'Are you willing to relocate?', value: 'Yes', kind: 'boolean', confidence: 0.95, match: ['relocate', 'relocation', 'willing to relocate'] },
    { key: 'f14', question: 'Cover letter', value: 'Dear Northwind Labs team,\n\nYour opening lines up closely with my work.\n\nKind regards,\nAyesha', kind: 'textarea', confidence: 0.9, match: ['cover letter', 'coverletter', 'letter of motivation'] },
    { key: 'f15', question: 'Why do you want to work here?', value: 'I want to own the dashboard end to end at a logistics-tooling company.', kind: 'textarea', confidence: 0.55, match: ['why do you want', 'why us', 'motivation', 'why this company'] },
    { key: 'f16', question: 'Highest level of education', value: 'BS in Computer Science — FAST NUCES', kind: 'text', confidence: 0.95, match: ['education', 'degree', 'qualification', 'highest education', 'university'] },
  ],
};

async function loadPayload() {
  const base = process.env.JOBER_URL;
  const token = process.env.JOBER_TOKEN;
  if (base && token) {
    const res = await fetch(`${base.replace(/\/$/, '')}/api/autofill/${token}/payload`);
    if (!res.ok) throw new Error(`Payload fetch failed: ${res.status}`);
    console.log(`Using LIVE payload from ${base}`);
    return res.json();
  }
  console.log('Using synthetic payload (set JOBER_URL + JOBER_TOKEN to test a live one)');
  return SYNTHETIC;
}

const payload = await loadPayload();
const LIVE = Boolean(process.env.JOBER_URL && process.env.JOBER_TOKEN);

const dom = new JSDOM(FORM_HTML, { runScripts: 'outside-only', pretendToBeVisual: true });
const { window } = dom;

// jsdom has no layout: give every element a non-zero box so the visibility filter passes.
window.Element.prototype.getBoundingClientRect = function () {
  return { width: 200, height: 30, top: 0, left: 0, right: 200, bottom: 30, x: 0, y: 0 };
};
window.fetch = async () => ({ ok: true, json: async () => ({}) });
window.CSS = window.CSS || { escape: (s) => String(s).replace(/["\\]/g, '\\$&') };

for (const key of ['Event', 'InputEvent', 'HTMLInputElement', 'HTMLTextAreaElement', 'CSS']) {
  if (window[key]) globalThis[key] = window[key];
}
globalThis.document = window.document;
globalThis.location = window.location;
globalThis.fetch = window.fetch;

const run = window.eval(`${FILLER_SOURCE}()`);
const result = run(payload);

console.log('\n──────── autofill result ────────');
console.log(`filled: ${result.filled}   low-confidence: ${result.lowConfidence}   unmatched: ${result.missed.length}   consent left to human: ${result.consentPending}`);

const checks = [
  ['candidate_first', 'Ayesha'],
  ['candidate_last', 'Rahman'],
  ['emailAddress', 'ayesha.rahman@example.com'],
  ['phone', '+92 300 1234567'],
  ['city', 'Lahore'],
  ['country', 'Pakistan'],
  ['linkedinUrl', 'https://linkedin.com/in/example-ayesha'],
  ['github_url', 'https://github.com/example-ayesha'],
  ['totalYearsExperience', '6'],
  ['salaryExpectation', '70000 USD'],
  ['noticePeriod', '30 days'],
  ['education', 'BS in Computer Science — FAST NUCES'],
];

let pass = 0;
let fail = 0;
const doc = window.document;
console.log('\n──────── field assertions ────────');
for (const [name, expected] of checks) {
  const el = doc.querySelector(`[name="${name}"]`);
  const actual = el?.value ?? '(missing)';
  const ok = actual === expected || (payload !== SYNTHETIC && actual.length > 0);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(22)} = ${JSON.stringify(actual).slice(0, 60)}`);
  ok ? pass++ : fail++;
}

const selAuth = doc.querySelector('[name="workAuthorization"]');
const selSponsor = doc.querySelector('[name="needsSponsorship"]');
const radio = doc.querySelector('[name="relocate"]:checked');
const cover = doc.querySelector('[name="coverLetter"]');
const why = doc.querySelector('[name="motivation"]');
const checkbox = doc.querySelector('[name="agreeTerms"]');
const hidden = doc.querySelector('[name="csrf"]');
const password = doc.querySelector('[name="password"]');
const file = doc.querySelector('[name="resume"]');

const extra = [
  ['select: work authorization resolved', ['yes', 'no'].includes(selAuth?.value)],
  ['select: sponsorship resolved to Y', selSponsor?.value === 'Y'],
  ['radio: relocate = yes selected', radio?.value === 'yes'],
  ['textarea: cover letter filled', (cover?.value ?? '').length > 20],
  ['textarea: motivation filled', (why?.value ?? '').length > 10],
  ['checkbox: legal consent NOT auto-ticked', checkbox?.checked === false],
  ['consent reported as pending', result.consentPending >= 1],
  ['hidden CSRF untouched', hidden?.value === 'abc123'],
  ['password field untouched', (password?.value ?? '') === ''],
  ['file input untouched', (file?.value ?? '') === ''],
  ['banner rendered', Boolean(doc.getElementById('jober-banner'))],
  ['low-confidence field flagged', LIVE ? true : Boolean(doc.querySelector('[data-jober-filled="low"]'))],
];
for (const [label, ok] of extra) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  ok ? pass++ : fail++;
}

console.log(`\n${fail === 0 ? '✅' : '❌'}  ${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
