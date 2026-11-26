import { getSettings } from './secrets';
import { all, get, run, id as newId } from './db';
import { completeJson, hasProvider } from './ai/client';
import { listApplications, updateApplication, addEvent, updateJob, startRun, finishRun } from './store';
import type { Application, ApplicationStatus, MailClassification, MailMessage } from './types';

/* ------------------------------- OAuth (REST) ------------------------------ */

export const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';

export function gmailAuthUrl(redirectUri: string, state: string): string {
  const s = getSettings();
  const params = new URLSearchParams({
    client_id: s.gmailClientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: GMAIL_SCOPE,
    access_type: 'offline',
    include_granted_scopes: 'true',
    prompt: 'consent',
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

export async function exchangeCode(code: string, redirectUri: string): Promise<{ refreshToken: string; email: string }> {
  const s = getSettings();
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: s.gmailClientId,
      client_secret: s.gmailClientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error_description || data?.error || `OAuth exchange failed (${res.status})`);
  if (!data.refresh_token) {
    throw new Error('Google did not return a refresh token. Revoke the app at myaccount.google.com/permissions and connect again.');
  }
  let email = s.gmailAddress;
  try {
    const profile = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
      headers: { Authorization: `Bearer ${data.access_token}` },
    }).then((r) => r.json());
    email = profile.emailAddress || email;
  } catch {
    /* non-fatal */
  }
  return { refreshToken: data.refresh_token, email };
}

async function accessToken(): Promise<string> {
  const s = getSettings();
  if (!s.gmailClientId || !s.gmailClientSecret || !s.gmailRefreshToken) {
    throw new Error('Gmail OAuth is incomplete. Add client ID, client secret and connect the account in Settings → Gmail.');
  }
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: s.gmailClientId,
      client_secret: s.gmailClientSecret,
      refresh_token: s.gmailRefreshToken,
      grant_type: 'refresh_token',
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error_description || `Token refresh failed (${res.status})`);
  return data.access_token as string;
}

function decodeB64Url(data: string): string {
  return Buffer.from(data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
}

function extractBody(payload: any): string {
  if (!payload) return '';
  if (payload.body?.data) {
    const text = decodeB64Url(payload.body.data);
    return payload.mimeType === 'text/html' ? text.replace(/<[^>]+>/g, ' ') : text;
  }
  const parts: any[] = payload.parts ?? [];
  const plain = parts.find((p) => p.mimeType === 'text/plain');
  if (plain?.body?.data) return decodeB64Url(plain.body.data);
  for (const p of parts) {
    const nested = extractBody(p);
    if (nested) return nested;
  }
  return '';
}

type FetchedMail = {
  messageId: string;
  threadId?: string;
  from: string;
  subject: string;
  snippet: string;
  body: string;
  date: string;
};

async function fetchViaApi(days: number, max: number): Promise<FetchedMail[]> {
  const token = await accessToken();
  const after = Math.floor((Date.now() - days * 86400000) / 1000);
  const q = `after:${after} -category:promotions -category:social`;
  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent(q)}&maxResults=${Math.min(100, max)}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  const list = await listRes.json();
  if (!listRes.ok) throw new Error(list?.error?.message || `Gmail list failed (${listRes.status})`);
  const ids: string[] = (list.messages ?? []).map((m: { id: string }) => m.id);
  const out: FetchedMail[] = [];
  const BATCH = 6;
  for (let i = 0; i < ids.length; i += BATCH) {
    const batch = await Promise.all(
      ids.slice(i, i + BATCH).map(async (mid): Promise<FetchedMail | null> => {
        const r = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${mid}?format=full`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!r.ok) return null;
        const m = await r.json();
        const headers: { name: string; value: string }[] = m.payload?.headers ?? [];
        const h = (name: string) => headers.find((x) => x.name.toLowerCase() === name.toLowerCase())?.value ?? '';
        return {
          messageId: m.id as string,
          threadId: m.threadId as string,
          from: h('From'),
          subject: h('Subject'),
          snippet: (m.snippet ?? '') as string,
          body: extractBody(m.payload).slice(0, 8000),
          date: h('Date') ? new Date(h('Date')).toISOString() : new Date(Number(m.internalDate ?? Date.now())).toISOString(),
        } satisfies FetchedMail;
      }),
    );
    out.push(...batch.filter((x): x is FetchedMail => Boolean(x)));
  }
  return out;
}

/* ---------------------------------- IMAP ----------------------------------- */

async function fetchViaImap(days: number, max: number): Promise<FetchedMail[]> {
  const s = getSettings();
  if (!s.gmailAddress || !s.gmailImapPassword) {
    throw new Error('IMAP mode needs your Gmail address and a 16-character app password (myaccount.google.com/apppasswords).');
  }
  const { ImapFlow } = await import('imapflow');
  const { simpleParser } = await import('mailparser');
  const client = new ImapFlow({
    host: s.gmailImapHost || 'imap.gmail.com',
    port: Number(s.gmailImapPort || 993),
    secure: true,
    auth: { user: s.gmailAddress, pass: s.gmailImapPassword },
    logger: false,
  });
  const out: FetchedMail[] = [];
  await client.connect();
  try {
    const lock = await client.getMailboxLock('INBOX');
    try {
      const since = new Date(Date.now() - days * 86400000);
      const uids = (await client.search({ since }, { uid: true })) || [];
      const chosen = uids.slice(-max);
      if (chosen.length) {
        for await (const msg of client.fetch(chosen, { uid: true, envelope: true, source: true }, { uid: true })) {
          const parsed = await simpleParser(msg.source as Buffer);
          out.push({
            messageId: parsed.messageId || `imap-${msg.uid}`,
            threadId: undefined,
            from: parsed.from?.text ?? '',
            subject: parsed.subject ?? '',
            snippet: (parsed.text ?? '').slice(0, 240),
            body: (parsed.text ?? (typeof parsed.html === 'string' ? parsed.html.replace(/<[^>]+>/g, ' ') : '')).slice(0, 8000),
            date: (parsed.date ?? new Date()).toISOString(),
          });
        }
      }
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => client.close());
  }
  return out;
}

/* ------------------------------ classification ----------------------------- */

const RULES: { classification: MailClassification; status?: ApplicationStatus; patterns: RegExp[] }[] = [
  {
    classification: 'offer',
    status: 'offer',
    patterns: [/\boffer letter\b/i, /\bpleased to offer\b/i, /\bjob offer\b/i, /\bwe would like to offer\b/i, /\bcongratulations.*offer\b/i, /\bcompensation package\b/i],
  },
  {
    classification: 'interview',
    status: 'interview',
    patterns: [/\binterview\b/i, /\bschedule a (call|meeting)\b/i, /\bavailability for a\b/i, /\bmeet the team\b/i, /\btechnical round\b/i, /\bcalendly\b/i, /\bvideo call\b/i],
  },
  {
    classification: 'assessment',
    status: 'assessment',
    patterns: [/\bassessment\b/i, /\bcoding challenge\b/i, /\btake[- ]home\b/i, /\bhackerrank\b/i, /\bcodility\b/i, /\btest assignment\b/i, /\bonline test\b/i],
  },
  {
    classification: 'rejection',
    status: 'rejected',
    patterns: [/\bunfortunately\b/i, /\bnot (be )?(moving|proceeding) forward\b/i, /\bwe regret\b/i, /\bother candidates\b/i, /\bdecided not to\b/i, /\bwill not be progressing\b/i, /\bposition has been filled\b/i, /\bnot selected\b/i],
  },
  {
    classification: 'request_info',
    patterns: [/\bcould you (please )?(send|provide|share)\b/i, /\badditional information\b/i, /\bcomplete your application\b/i, /\bmissing (document|information)\b/i],
  },
  {
    classification: 'acknowledgement',
    status: 'screening',
    patterns: [/\bthank you for (your )?apply/i, /\bthank you for your (application|interest)\b/i, /\bapplication (was )?received\b/i, /\bwe have received your\b/i, /\bunder review\b/i, /\bapplication confirmation\b/i],
  },
];

function classifyByRules(subject: string, body: string): { classification: MailClassification; confidence: number } {
  const text = `${subject}\n${body}`;
  for (const rule of RULES) {
    if (rule.patterns.some((p) => p.test(text))) {
      return { classification: rule.classification, confidence: 0.72 };
    }
  }
  return { classification: 'unrelated', confidence: 0.4 };
}

function statusFor(classification: MailClassification): ApplicationStatus | undefined {
  return RULES.find((r) => r.classification === classification)?.status;
}

function normalise(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

function matchApplication(mail: FetchedMail, apps: Application[]): Application | undefined {
  const fromDomain = (mail.from.match(/@([\w.-]+)/)?.[1] ?? '').toLowerCase();
  const haystack = normalise(`${mail.from} ${mail.subject} ${mail.snippet} ${mail.body.slice(0, 2500)}`);
  let best: { app: Application; score: number } | undefined;
  for (const app of apps) {
    const job = app.job;
    if (!job) continue;
    let score = 0;
    const company = normalise(job.company);
    if (company && haystack.includes(company)) score += 5;
    const companyToken = company.split(' ')[0];
    if (companyToken && companyToken.length > 3 && fromDomain.includes(companyToken)) score += 6;
    const title = normalise(job.title);
    if (title && haystack.includes(title)) score += 4;
    const titleWords = title.split(' ').filter((w) => w.length > 4);
    score += titleWords.filter((w) => haystack.includes(w)).length;
    try {
      const jobHost = new URL(job.url).hostname.replace(/^www\./, '');
      const root = jobHost.split('.').slice(-2).join('.');
      if (root && fromDomain.includes(root)) score += 5;
    } catch {
      /* ignore */
    }
    if (score >= 5 && (!best || score > best.score)) best = { app, score };
  }
  return best?.app;
}

async function classifyBatch(mails: FetchedMail[], apps: Application[]): Promise<Map<string, { classification: MailClassification; confidence: number; applicationId?: string; reason: string }>> {
  const result = new Map<string, { classification: MailClassification; confidence: number; applicationId?: string; reason: string }>();
  const jobRelated = mails.filter((m) => {
    const text = `${m.from} ${m.subject} ${m.snippet}`.toLowerCase();
    return /(job|application|apply|career|recruit|hiring|talent|interview|offer|assessment|candidate|position|resume|cv|greenhouse|lever|workable|ashby|smartrecruiters|bamboohr|taleo|icims)/.test(text);
  });

  for (const mail of jobRelated) {
    const fallback = classifyByRules(mail.subject, mail.body);
    const matched = matchApplication(mail, apps);
    result.set(mail.messageId, { ...fallback, applicationId: matched?.id, reason: 'rule-based match' });
  }

  if (!hasProvider() || !jobRelated.length) return result;

  const appIndex = apps
    .filter((a) => a.job)
    .slice(0, 60)
    .map((a) => ({ id: a.id, company: a.job!.company, title: a.job!.title, status: a.status }));

  const CHUNK = 8;
  for (let i = 0; i < jobRelated.length; i += CHUNK) {
    const chunk = jobRelated.slice(i, i + CHUNK);
    try {
      const out = await completeJson<{
        results: { messageId: string; classification: MailClassification; confidence: number; applicationId?: string | null; reason: string }[];
      }>({
        messages: [
          {
            role: 'system',
            content:
              'You triage a job-seeker\'s inbox. For each email decide the classification: acknowledgement, assessment, interview, offer, rejection, request_info, or unrelated. ' +
              'Match it to one of the tracked applications when the company or role clearly corresponds; otherwise applicationId must be null. ' +
              'Be conservative: marketing newsletters and job alerts are "unrelated". ' +
              'Return ONLY JSON: {"results":[{"messageId","classification","confidence":0..1,"applicationId","reason"}]}',
          },
          {
            role: 'user',
            content: JSON.stringify({
              applications: appIndex,
              emails: chunk.map((m) => ({
                messageId: m.messageId,
                from: m.from,
                subject: m.subject,
                date: m.date,
                body: m.body.slice(0, 1800),
              })),
            }),
          },
        ],
        temperature: 0,
        maxTokens: 2500,
      });
      for (const r of out.results ?? []) {
        if (!r?.messageId) continue;
        const valid = ['acknowledgement', 'assessment', 'interview', 'offer', 'rejection', 'request_info', 'unrelated'].includes(r.classification);
        if (!valid) continue;
        const appOk = r.applicationId && appIndex.some((a) => a.id === r.applicationId) ? r.applicationId : result.get(r.messageId)?.applicationId;
        result.set(r.messageId, {
          classification: r.classification,
          confidence: Math.max(0, Math.min(1, Number(r.confidence ?? 0.6))),
          applicationId: appOk ?? undefined,
          reason: r.reason ?? 'AI classification',
        });
      }
    } catch {
      /* keep the rule-based results for this chunk */
    }
  }
  return result;
}

/* --------------------------------- sync ------------------------------------ */

export type GmailSyncResult = {
  fetched: number;
  relevant: number;
  updated: number;
  notes: string[];
  messages: MailMessage[];
};

export async function syncGmail(opts: { days?: number; max?: number } = {}): Promise<GmailSyncResult> {
  const s = getSettings();
  if (!s.gmailEnabled) return { fetched: 0, relevant: 0, updated: 0, notes: ['Gmail is disabled in Settings.'], messages: [] };
  const runId = startRun('gmail.sync');
  const days = opts.days ?? s.gmailLookbackDays ?? 14;
  const max = opts.max ?? 60;
  const notes: string[] = [];

  try {
    const mails = s.gmailMode === 'imap' ? await fetchViaImap(days, max) : await fetchViaApi(days, max);
    notes.push(`Read ${mails.length} messages from the last ${days} days via ${s.gmailMode === 'imap' ? 'IMAP' : 'Gmail API'}.`);

    const apps = listApplications({ limit: 300 });
    const classifications = await classifyBatch(mails, apps);
    let updated = 0;
    let relevant = 0;

    for (const mail of mails) {
      const verdict = classifications.get(mail.messageId);
      const existing = get('SELECT id FROM mail_messages WHERE message_id = ?', mail.messageId);
      const rowId = (existing?.id as string) ?? newId('mail');
      const fromMatch = mail.from.match(/^\s*"?([^"<]*)"?\s*<([^>]+)>/);
      const fromName = fromMatch ? fromMatch[1].trim() : '';
      const fromAddr = fromMatch ? fromMatch[2].trim() : mail.from.trim();

      const fields = [
        s.gmailAddress || null,
        mail.messageId,
        mail.threadId ?? null,
        fromAddr,
        fromName,
        mail.subject,
        mail.snippet.slice(0, 400),
        mail.body.slice(0, 8000),
        mail.date,
        verdict?.classification ?? 'unrelated',
        verdict?.confidence ?? null,
        verdict?.applicationId ?? null,
        verdict?.reason ?? null,
      ];
      if (existing) {
        run(
          `UPDATE mail_messages SET account=?,message_id=?,thread_id=?,from_addr=?,from_name=?,subject=?,snippet=?,body=?,
           received_at=?,classification=?,confidence=?,application_id=?,matched_job=?,processed_at=datetime('now') WHERE id=?`,
          ...fields,
          rowId,
        );
      } else {
        run(
          `INSERT INTO mail_messages (id,account,message_id,thread_id,from_addr,from_name,subject,snippet,body,received_at,
           classification,confidence,application_id,matched_job) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          rowId,
          ...fields,
        );
      }

      if (!verdict || verdict.classification === 'unrelated') continue;
      relevant++;
      const app = verdict.applicationId ? apps.find((a) => a.id === verdict.applicationId) : undefined;
      if (!app) continue;
      const nextStatus = statusFor(verdict.classification);
      if (!nextStatus) {
        addEvent(app.id, 'mail', `Email: ${verdict.classification.replace('_', ' ')}`, `${mail.subject} — ${verdict.reason}`, 'gmail');
        continue;
      }
      // Never regress a later stage back to an earlier one.
      const order: ApplicationStatus[] = ['draft', 'ready', 'prefilled', 'applied', 'screening', 'assessment', 'interview', 'offer'];
      const currentIdx = order.indexOf(app.status);
      const nextIdx = order.indexOf(nextStatus);
      const terminal = nextStatus === 'rejected' || nextStatus === 'offer';
      const alreadySeen = all<{ id: string }>(
        `SELECT id FROM application_events WHERE application_id=? AND type='mail' AND detail LIKE ?`,
        app.id,
        `%${mail.subject.slice(0, 60)}%`,
      ).length > 0;
      if (alreadySeen) continue;

      if (terminal || nextIdx > currentIdx) {
        updateApplication(app.id, { status: nextStatus });
        if (nextStatus === 'rejected' || nextStatus === 'offer') {
          updateJob(app.jobId, { status: nextStatus === 'offer' ? 'applied' : 'closed' });
        }
        updated++;
      }
      addEvent(
        app.id,
        'mail',
        `${labelFor(verdict.classification)} — ${mail.subject.slice(0, 90)}`,
        `${mail.subject} | from ${fromAddr} | ${verdict.reason} (${Math.round((verdict.confidence ?? 0) * 100)}% confidence)`,
        'gmail',
      );
    }

    notes.push(`${relevant} job-related emails classified, ${updated} application statuses auto-updated.`);
    finishRun(runId, 'ok', notes.join(' '), relevant);
    return { fetched: mails.length, relevant, updated, notes, messages: listMail({ limit: 40 }) };
  } catch (e) {
    const note = e instanceof Error ? e.message : String(e);
    finishRun(runId, 'error', note, 0);
    return { fetched: 0, relevant: 0, updated: 0, notes: [note], messages: [] };
  }
}

export function labelFor(c: MailClassification): string {
  return {
    acknowledgement: 'Application received',
    assessment: 'Assessment invited',
    interview: 'Interview invited',
    offer: 'Offer received',
    rejection: 'Rejection',
    request_info: 'More info requested',
    unrelated: 'Unrelated',
  }[c];
}

export function listMail(opts: { limit?: number; relevantOnly?: boolean } = {}): MailMessage[] {
  const where = opts.relevantOnly ? "WHERE classification IS NOT NULL AND classification != 'unrelated'" : '';
  return all(`SELECT * FROM mail_messages ${where} ORDER BY received_at DESC LIMIT ?`, opts.limit ?? 50).map((r) => ({
    id: r.id as string,
    account: (r.account as string) ?? null,
    messageId: r.message_id as string,
    threadId: (r.thread_id as string) ?? null,
    fromAddr: (r.from_addr as string) ?? null,
    fromName: (r.from_name as string) ?? null,
    subject: (r.subject as string) ?? null,
    snippet: (r.snippet as string) ?? null,
    receivedAt: (r.received_at as string) ?? null,
    classification: (r.classification as MailClassification) ?? null,
    confidence: (r.confidence as number) ?? null,
    applicationId: (r.application_id as string) ?? null,
    matchedJob: (r.matched_job as string) ?? null,
  }));
}

export function gmailStatus() {
  const s = getSettings();
  const counts = get<{ total: number; relevant: number }>(
    `SELECT COUNT(*) AS total, SUM(CASE WHEN classification != 'unrelated' THEN 1 ELSE 0 END) AS relevant FROM mail_messages`,
  );
  return {
    enabled: s.gmailEnabled,
    mode: s.gmailMode,
    address: s.gmailAddress,
    connected: s.gmailMode === 'oauth' ? Boolean(s.gmailRefreshToken) : Boolean(s.gmailImapPassword && s.gmailAddress),
    hasClient: Boolean(s.gmailClientId && s.gmailClientSecret),
    autoSync: s.gmailAutoSync,
    lookbackDays: s.gmailLookbackDays,
    total: Number(counts?.total ?? 0),
    relevant: Number(counts?.relevant ?? 0),
  };
}

export async function testGmail(): Promise<{ ok: boolean; note: string }> {
  const s = getSettings();
  try {
    if (s.gmailMode === 'oauth') {
      await accessToken();
      return { ok: true, note: 'OAuth token refreshed successfully — Gmail is reachable.' };
    }
    const { ImapFlow } = await import('imapflow');
    const client = new ImapFlow({
      host: s.gmailImapHost || 'imap.gmail.com',
      port: Number(s.gmailImapPort || 993),
      secure: true,
      auth: { user: s.gmailAddress, pass: s.gmailImapPassword },
      logger: false,
    });
    await client.connect();
    await client.logout();
    return { ok: true, note: 'IMAP login succeeded.' };
  } catch (e) {
    return { ok: false, note: e instanceof Error ? e.message : String(e) };
  }
}
