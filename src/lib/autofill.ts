import type { AnswerItem, Application, Job, ProfileData } from './types';

/**
 * The autofill payload is consumed by three clients:
 *  1. the Jober review page (/apply/<token>) — human-readable, copy buttons
 *  2. the bookmarklet — one click, fills the employer form in the user's own tab
 *  3. the Chrome extension (extension/) — same logic, persistent, works on file inputs
 *  4. an n8n Playwright workflow — server-side prefill, returns a session link
 *
 * Field matching is deliberately heuristic: employer ATS forms have no standard
 * markup, so we score every input against label text, name/id, placeholder,
 * aria-label and autocomplete tokens.
 */

export type AutofillField = {
  key: string;
  question: string;
  value: string;
  kind: AnswerItem['kind'];
  confidence: number;
  /** lowercase tokens the browser-side matcher looks for */
  match: string[];
  autocomplete?: string;
  options?: string[];
};

const MATCHERS: { hint: RegExp; tokens: string[]; autocomplete?: string }[] = [
  { hint: /^first name$|given-name/, tokens: ['first name', 'firstname', 'fname', 'given name', 'givenname', 'forename'], autocomplete: 'given-name' },
  { hint: /^last name$|family-name/, tokens: ['last name', 'lastname', 'lname', 'surname', 'family name', 'familyname'], autocomplete: 'family-name' },
  { hint: /full name|^name$/, tokens: ['full name', 'fullname', 'your name', 'name', 'applicant name', 'candidate name'], autocomplete: 'name' },
  { hint: /email/, tokens: ['email', 'e-mail', 'email address', 'mail'], autocomplete: 'email' },
  { hint: /phone|mobile|tel/, tokens: ['phone', 'mobile', 'telephone', 'tel', 'contact number', 'phone number'], autocomplete: 'tel' },
  { hint: /street|address line/, tokens: ['address', 'street', 'address line 1', 'address1', 'street address'], autocomplete: 'street-address' },
  { hint: /city|town/, tokens: ['city', 'town', 'locality'], autocomplete: 'address-level2' },
  { hint: /postal|zip/, tokens: ['postal', 'zip', 'postcode', 'postal code', 'zip code'], autocomplete: 'postal-code' },
  { hint: /country/, tokens: ['country', 'nation'], autocomplete: 'country-name' },
  { hint: /state|province|region/, tokens: ['state', 'province', 'region'], autocomplete: 'address-level1' },
  { hint: /linkedin/, tokens: ['linkedin', 'linked in'] },
  { hint: /github/, tokens: ['github', 'git hub'] },
  { hint: /portfolio|website|personal site/, tokens: ['portfolio', 'website', 'personal site', 'web site', 'url', 'personal url'] },
  { hint: /years.*experience|experience.*years/, tokens: ['years of experience', 'years experience', 'total experience', 'experience years', 'yoe'] },
  { hint: /current job title|current title/, tokens: ['current title', 'current job title', 'job title', 'position title', 'title'], autocomplete: 'organization-title' },
  { hint: /current company|current employer/, tokens: ['current company', 'current employer', 'company', 'employer', 'organization'], autocomplete: 'organization' },
  { hint: /authoris|authoriz|right to work|eligible to work/, tokens: ['authorized', 'authorised', 'authorization', 'authorisation', 'right to work', 'legally', 'eligible to work', 'work permit'] },
  { hint: /sponsor/, tokens: ['sponsor', 'sponsorship', 'visa'] },
  { hint: /salary|compensation|pay/, tokens: ['salary', 'compensation', 'expected salary', 'pay', 'desired salary', 'salary expectation'] },
  { hint: /notice|start date|available/, tokens: ['notice', 'notice period', 'start date', 'availability', 'available from', 'earliest start', 'joining date'] },
  { hint: /relocat/, tokens: ['relocate', 'relocation', 'willing to relocate'] },
  { hint: /remote|work arrangement/, tokens: ['remote', 'work arrangement', 'hybrid', 'work mode', 'workplace type'] },
  { hint: /education|degree|qualification/, tokens: ['education', 'degree', 'qualification', 'highest education', 'university', 'school'] },
  { hint: /gender|sex/, tokens: ['gender', 'sex'], autocomplete: 'sex' },
  { hint: /pronoun/, tokens: ['pronoun', 'pronouns'] },
  { hint: /date of birth|birthday|dob/, tokens: ['date of birth', 'birth date', 'birthday', 'dob'], autocomplete: 'bday' },
  { hint: /nationality|citizen/, tokens: ['nationality', 'citizenship', 'citizen'] },
  { hint: /veteran/, tokens: ['veteran'] },
  { hint: /disabilit/, tokens: ['disability', 'disabled'] },
  { hint: /race|ethnic/, tokens: ['race', 'ethnicity', 'ethnic'] },
  { hint: /driving|licence|license/, tokens: ['driving licence', 'driving license', 'driver license', 'licence'] },
  { hint: /travel/, tokens: ['travel', 'willingness to travel'] },
  { hint: /language/, tokens: ['language', 'languages', 'spoken language'] },
  { hint: /skill/, tokens: ['skills', 'key skills', 'technical skills', 'technologies'] },
  { hint: /why.*(work|join|company|role|us)|motivat/, tokens: ['why do you want', 'why us', 'motivation', 'why this role', 'why this company', 'interest in'] },
  { hint: /cover letter|cover_letter/, tokens: ['cover letter', 'coverletter', 'cover_letter', 'letter of motivation', 'message to hiring'] },
  { hint: /hear about|referral|source/, tokens: ['how did you hear', 'hear about us', 'referral', 'source', 'referrer'] },
  { hint: /resume|cv|upload/, tokens: ['resume', 'cv', 'curriculum vitae', 'upload resume', 'attach resume'] },
];

export function buildFields(answers: AnswerItem[]): AutofillField[] {
  return answers
    .filter((a) => a.question)
    .map((a, i) => {
      const hint = `${a.fieldHint ?? ''} ${a.question}`.toLowerCase();
      const matcher = MATCHERS.find((m) => m.hint.test(hint));
      const tokens = matcher?.tokens ?? [a.question.toLowerCase().slice(0, 60)];
      return {
        key: `f${i}`,
        question: a.question,
        value: a.answer ?? '',
        kind: a.kind ?? (a.answer && a.answer.length > 120 ? 'textarea' : 'text'),
        confidence: a.confidence ?? 0.75,
        match: [...new Set([...tokens, a.question.toLowerCase()])],
        autocomplete: matcher?.autocomplete,
        options: a.options,
      };
    });
}

export type AutofillPayload = {
  version: 1;
  applicationId: string;
  generatedAt: string;
  job: {
    id: string;
    title: string;
    company: string;
    url: string;
    applyUrl: string;
    location: string | null;
    platform: string | null;
  };
  candidate: { name: string; email: string; phone: string };
  fields: AutofillField[];
  coverLetter: string;
  cv: { id: string | null; label: string; markdown: string; downloadUrl: string; printUrl: string; fileName: string };
  instructions: string[];
};

export function buildPayload(app: Application, job: Job, profile: ProfileData | undefined, baseUrl: string): AutofillPayload {
  const fields = buildFields(app.answers ?? []);

  // Guarantee the prose answers reach the form regardless of how the application was
  // created (AI path, seed, manual edit, or an older row with cleared answers).
  const letter = (app.coverLetter ?? '').trim();
  if (letter) {
    const isLetter = (f: AutofillField) => /cover letter|cover_letter|coverletter/.test(`${f.question} ${f.match.join(' ')}`.toLowerCase());
    const isMotivation = (f: AutofillField) => /motivat|why.*(work|join|company|role|us)/.test(`${f.question} ${f.match.join(' ')}`.toLowerCase());
    const existing = fields.find(isLetter);
    if (existing) {
      if (!existing.value.trim()) { existing.value = letter; existing.confidence = Math.max(existing.confidence, 0.9); }
    } else {
      const matcher = MATCHERS.find((m) => /cover letter/.test(String(m.hint)));
      fields.push({
        key: `f${fields.length}`,
        question: 'Cover letter',
        value: letter,
        kind: 'textarea',
        confidence: 0.9,
        match: [...(matcher?.tokens ?? ['cover letter']), 'cover letter'],
        autocomplete: matcher?.autocomplete,
      });
    }
    const motivation = fields.find(isMotivation);
    if (motivation && !motivation.value.trim()) {
      // The opening paragraphs of the letter answer "why this role" well enough to review.
      const para = letter.split(/\n\s*\n/).filter(Boolean).slice(1, 3).join(' ').trim();
      if (para) { motivation.value = para; motivation.confidence = Math.max(motivation.confidence, 0.7); }
    }
  }
  const name = (profile?.fullName || 'candidate').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-');
  const roleSlug = job.title.replace(/[^\w\s-]/g, '').trim().split(/\s+/).slice(0, 3).join('-');
  const root = baseUrl.replace(/\/+$/, '');
  return {
    version: 1,
    applicationId: app.id,
    generatedAt: new Date().toISOString(),
    job: {
      id: job.id,
      title: job.title,
      company: job.company,
      url: job.url,
      applyUrl: job.applyUrl || job.url,
      location: job.location,
      platform: job.platformName,
    },
    candidate: { name: profile?.fullName ?? '', email: profile?.email ?? '', phone: profile?.phone ?? '' },
    fields,
    coverLetter: app.coverLetter ?? '',
    cv: {
      id: app.cvId,
      label: app.cv?.label ?? 'Tailored CV',
      markdown: app.cv?.markdown ?? '',
      downloadUrl: app.cvId ? `${root}/api/cv/${app.cvId}/download` : '',
      printUrl: app.cvId ? `${root}/cv/${app.cvId}/print` : '',
      fileName: `${name}-${roleSlug}-CV.pdf`,
    },
    instructions: [
      'Open the employer application form.',
      'Click the Jober Autofill bookmarklet (or the extension button).',
      'Check every highlighted field — especially anything marked low-confidence.',
      'Attach the CV PDF, then press Submit yourself.',
    ],
  };
}

/* --------------------------- browser-side filler --------------------------- */

/**
 * This function is serialised into the bookmarklet and reused by the extension.
 * It must stay dependency-free and ES2018-compatible.
 */
export const FILLER_SOURCE = String.raw`
(function () {
  var SCORE_LABEL = 6, SCORE_NAME = 5, SCORE_PLACEHOLDER = 3, SCORE_ARIA = 4, SCORE_AUTOCOMPLETE = 8;

  function norm(s) { return (s || '').toString().toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim(); }

  function labelText(el) {
    var out = [];
    if (el.id) {
      var l = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      if (l) out.push(l.innerText || l.textContent);
    }
    var wrap = el.closest('label');
    if (wrap) out.push(wrap.innerText || wrap.textContent);
    var parent = el.parentElement, hops = 0;
    while (parent && hops < 4) {
      var lbl = parent.querySelector('label,legend,[class*="label"],[class*="Label"]');
      if (lbl && (lbl.innerText || '').length < 160) { out.push(lbl.innerText); break; }
      parent = parent.parentElement; hops++;
    }
    var described = el.getAttribute('aria-describedby');
    if (described) { var d = document.getElementById(described); if (d) out.push(d.innerText); }
    return out.join(' ');
  }

  // A generic token must never hijack a more specific field: "name" must not
  // match "First name", "address" must not match "Email address", etc.
  var GENERIC_GUARDS = [
    { token: /^(name|full name|your name)$/, label: /\b(first|last|given|family|surname|middle|user|company|file|user ?name)\b/ },
    { token: /^(address|street)$/, label: /\b(email|e mail|ip|mac)\b/ },
    { token: /^(url|website)$/, label: /\b(linkedin|github|twitter|portfolio|company)\b/ },
    { token: /^(title)$/, label: /\b(job|position|mr|mrs|ms|courtesy)\b/ },
    { token: /^(company|employer|organization)$/, label: /\b(current|previous|last)\b/ }
  ];

  function guarded(token, label, name) {
    for (var i = 0; i < GENERIC_GUARDS.length; i++) {
      var g = GENERIC_GUARDS[i];
      if (g.token.test(token) && (g.label.test(label) || g.label.test(name))) return true;
    }
    return false;
  }

  function scoreField(el, field) {
    var ac = norm(el.getAttribute('autocomplete'));
    var name = norm(el.name) + ' ' + norm(el.id);
    var label = norm(labelText(el));
    var ph = norm(el.getAttribute('placeholder'));
    var aria = norm(el.getAttribute('aria-label'));
    if (field.autocomplete && ac && ac === norm(field.autocomplete)) return SCORE_AUTOCOMPLETE + 12;
    var best = 0;
    for (var i = 0; i < field.match.length; i++) {
      var t = norm(field.match[i]);
      if (!t) continue;
      if (guarded(t, label, name)) continue;
      // Longer, more specific tokens win over short generic ones.
      var weight = 1 + Math.min(0.8, t.length / 30);
      if (label) {
        if (label === t) best = Math.max(best, SCORE_LABEL * weight + 6);
        else if (label.indexOf(t) === 0) best = Math.max(best, SCORE_LABEL * weight + 3);
        else if (label.indexOf(t) >= 0) best = Math.max(best, SCORE_LABEL * weight);
      }
      var compact = t.replace(/ /g, '');
      if (name) {
        if (name === compact || name.indexOf(compact + ' ') === 0) best = Math.max(best, SCORE_NAME * weight + 3);
        else if (name.indexOf(compact) >= 0) best = Math.max(best, SCORE_NAME * weight);
      }
      if (aria && aria.indexOf(t) >= 0) best = Math.max(best, SCORE_ARIA * weight);
      if (ph && ph.indexOf(t) >= 0) best = Math.max(best, SCORE_PLACEHOLDER * weight);
      if (field.autocomplete && ac && ac.indexOf(norm(field.autocomplete)) >= 0) best = Math.max(best, SCORE_AUTOCOMPLETE);
    }
    return best;
  }

  function setValue(el, value) {
    var tag = el.tagName.toLowerCase();
    if (tag === 'select') {
      var target = norm(value), chosen = -1, bestScore = 0;
      for (var i = 0; i < el.options.length; i++) {
        var o = el.options[i];
        var ot = norm(o.text), ov = norm(o.value);
        if (!ot && !ov) continue;
        var s = (ot === target || ov === target) ? 100 : (ot.indexOf(target) >= 0 || target.indexOf(ot) >= 0 ? 60 : 0);
        if (!s && /^(yes|true)$/i.test(target) && /^(yes|true|y|1)$/i.test(ot + ov)) s = 90;
        if (!s && /^(no|false)$/i.test(target) && /^(no|false|n|0)$/i.test(ot + ov)) s = 90;
        if (s > bestScore) { bestScore = s; chosen = i; }
      }
      if (chosen >= 0) { el.selectedIndex = chosen; fire(el); return true; }
      return false;
    }
    if (el.type === 'checkbox') {
      var want = /^(yes|true|1|y)$/i.test(String(value).trim());
      if (el.checked !== want) { el.click(); }
      return true;
    }
    if (el.type === 'radio') {
      var group = document.querySelectorAll('input[type=radio][name="' + CSS.escape(el.name) + '"]');
      for (var j = 0; j < group.length; j++) {
        var g = group[j];
        var gt = norm(g.value) + ' ' + norm(labelText(g));
        if (gt.indexOf(norm(value)) >= 0) { g.click(); return true; }
      }
      return false;
    }
    if (el.type === 'file') return false;
    var proto = tag === 'textarea' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    var setter = Object.getOwnPropertyDescriptor(proto, 'value');
    if (setter && setter.set) setter.set.call(el, value); else el.value = value;
    fire(el);
    return true;
  }

  function fire(el) {
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
    if (typeof InputEvent === 'function') {
      el.dispatchEvent(new InputEvent('input', { bubbles: true, data: el.value, inputType: 'insertText' }));
    }
  }

  function highlight(el, ok, low) {
    el.style.transition = 'box-shadow .2s';
    el.style.boxShadow = ok ? (low ? '0 0 0 2px #DFB443' : '0 0 0 2px #D4AF37') : '0 0 0 2px #dc2626';
    el.style.background = ok ? '#FDF9EC' : '#FEF2F2';
    el.dataset.joberFilled = ok ? (low ? 'low' : 'yes') : 'no';
  }

  // Legal consent must be given by the human, never by a script.
  var CONSENT = /\b(i (agree|accept|confirm|consent|certify|declare)|terms (and|&) conditions|terms of (use|service)|privacy (policy|notice)|gdpr|consent to|code of conduct|background check|drug (test|screen)|marketing emails|subscribe)\b/;

  function isConsent(el) {
    return CONSENT.test(norm(labelText(el)) + ' ' + norm(el.name) + ' ' + norm(el.id));
  }

  function collect() {
    return Array.prototype.slice.call(document.querySelectorAll('input,textarea,select')).filter(function (el) {
      if (el.disabled || el.readOnly) return false;
      var t = (el.type || '').toLowerCase();
      if (['hidden', 'submit', 'button', 'reset', 'image', 'password', 'search'].indexOf(t) >= 0) return false;
      if (isConsent(el)) return false;
      var r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
  }

  function consentFields() {
    return Array.prototype.slice.call(document.querySelectorAll('input[type=checkbox],input[type=radio]')).filter(isConsent);
  }

  function run(payload) {
    var els = collect();
    var fields = (payload.fields || []).filter(function (f) { return f.value; });

    // Global assignment: score every (field, element) pair, then take the
    // strongest pairs first. Order in the payload no longer decides who wins,
    // so "First name" always beats "Full name" on a first-name input.
    var pairs = [];
    for (var f = 0; f < fields.length; f++) {
      for (var e = 0; e < els.length; e++) {
        var s = scoreField(els[e], fields[f]);
        if (s >= 4) pairs.push({ f: f, e: e, s: s });
      }
    }
    pairs.sort(function (a, b) { return b.s - a.s || a.f - b.f || a.e - b.e; });

    var usedField = {}, usedEl = {}, filled = 0, low = 0, missed = [];
    for (var p = 0; p < pairs.length; p++) {
      var pair = pairs[p];
      if (usedField[pair.f] || usedEl[pair.e]) continue;
      var field = fields[pair.f];
      var el = els[pair.e];
      var ok = setValue(el, field.value);
      highlight(el, ok, field.confidence < 0.6);
      usedField[pair.f] = true;
      if (ok) {
        usedEl[pair.e] = true;
        filled++;
        if (field.confidence < 0.6) low++;
      } else {
        missed.push(field.question);
      }
    }
    for (var m = 0; m < fields.length; m++) {
      if (!usedField[m]) missed.push(fields[m].question);
    }
    var consent = consentFields().length;
    banner(filled, low, missed, payload, consent);
    try {
      fetch(payload.reportUrl, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filled: filled, missed: missed, consentPending: consent, url: location.href })
      }).catch(function () {});
    } catch (e) {}
    return { filled: filled, lowConfidence: low, missed: missed, consentPending: consent };
  }

  function banner(filled, low, missed, payload, consent) {
    var old = document.getElementById('jober-banner'); if (old) old.remove();
    var d = document.createElement('div');
    d.id = 'jober-banner';
    d.style.cssText = 'position:fixed;z-index:2147483647;top:16px;right:16px;width:330px;font:13px/1.5 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;background:#fff;border:1px solid #E9C96D;border-radius:14px;box-shadow:0 12px 32px -8px rgba(184,145,42,.35);overflow:hidden;color:#262623';
    var head = '<div style="background:linear-gradient(135deg,#E9C96D,#D4AF37);padding:10px 14px;font-weight:650;color:#3A3A36;display:flex;justify-content:space-between;align-items:center"><span>Jober autofill</span><span id="jober-x" style="cursor:pointer;font-size:16px;line-height:1">&times;</span></div>';
    var body = '<div style="padding:12px 14px"><div style="font-size:22px;font-weight:700;color:#B8912A">' + filled + ' fields filled</div>';
    body += '<div style="color:#6E6E67;margin-top:2px">' + (payload.job.title) + ' &middot; ' + payload.job.company + '</div>';
    if (low) body += '<div style="margin-top:8px;padding:6px 8px;background:#FDF9EC;border-radius:8px;color:#936E22">' + low + ' low-confidence answer' + (low > 1 ? 's' : '') + ' — please check the amber fields.</div>';
    if (consent) body += '<div style="margin-top:8px;padding:6px 8px;background:#FEF2F2;border-radius:8px;color:#991B1B">' + consent + ' consent checkbox' + (consent > 1 ? 'es' : '') + ' left for you — Jober never agrees to terms on your behalf.</div>';
    if (missed.length) body += '<details style="margin-top:8px"><summary style="cursor:pointer;color:#6E6E67">' + missed.length + ' not matched</summary><ul style="margin:6px 0 0;padding-left:16px;color:#6E6E67">' + missed.slice(0, 12).map(function (m) { return '<li>' + m + '</li>'; }).join('') + '</ul></details>';
    body += '<div style="margin-top:10px;padding-top:10px;border-top:1px solid #EFEFEC;color:#6E6E67">Attach your CV, review every field, then submit yourself.</div>';
    if (payload.cv && payload.cv.downloadUrl) body += '<a href="' + payload.cv.downloadUrl + '" target="_blank" style="display:inline-block;margin-top:8px;padding:6px 12px;background:#D4AF37;color:#fff;border-radius:8px;text-decoration:none;font-weight:600">Download CV</a>';
    body += '</div>';
    d.innerHTML = head + body;
    document.body.appendChild(d);
    document.getElementById('jober-x').onclick = function () { d.remove(); };
  }

  window.__joberRun = run;
  return run;
})
`;

export function bookmarkletFor(payloadUrl: string): string {
  const code =
    `(function(){var u=${JSON.stringify(payloadUrl)};` +
    `fetch(u).then(function(r){return r.json()}).then(function(p){` +
    `p.reportUrl=u.replace(/\\/payload$/,'/report');` +
    `var run=${FILLER_SOURCE}();run(p);` +
    `}).catch(function(e){alert('Jober could not load the application payload: '+e.message)})})();`;
  return `javascript:${encodeURIComponent(code)}`;
}
