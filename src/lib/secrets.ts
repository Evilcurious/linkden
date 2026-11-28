import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { get, run, all } from './db';

/** AES-256-GCM at-rest encryption for provider keys / platform tokens / OAuth secrets. */

const DATA_DIR = process.env.JOBER_DATA_DIR || path.join(process.cwd(), 'data');
const KEY_FILE = path.join(DATA_DIR, '.app-secret');

let cached: Buffer | null = null;

function secret(): Buffer {
  if (cached) return cached;
  const fromEnv = process.env.JOBER_APP_SECRET;
  if (fromEnv && fromEnv.length >= 16) {
    cached = crypto.createHash('sha256').update(fromEnv).digest();
    return cached;
  }
  // Auto-generate and persist a secret so a fresh VPS install is secure by default.
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(KEY_FILE)) {
    cached = crypto.createHash('sha256').update(fs.readFileSync(KEY_FILE, 'utf8').trim()).digest();
  } else {
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(KEY_FILE, generated, { mode: 0o600 });
    cached = crypto.createHash('sha256').update(generated).digest();
  }
  return cached;
}

export function encrypt(plain: string): string {
  if (!plain) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', secret(), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return `v1.${iv.toString('base64url')}.${enc.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}`;
}

export function decrypt(payload: string | null | undefined): string {
  if (!payload) return '';
  if (!payload.startsWith('v1.')) return payload; // legacy / plain
  try {
    const [, ivB, dataB, tagB] = payload.split('.');
    const decipher = crypto.createDecipheriv('aes-256-gcm', secret(), Buffer.from(ivB, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagB, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(dataB, 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

/**
 * Why is there no usable key? "unset" means none was ever saved; "undecryptable"
 * means a key IS stored but this app secret cannot open it — which happens when
 * data/.app-secret or JOBER_APP_SECRET changed (e.g. the database was copied to a
 * new install without its secret). Both send no Authorization header, so the
 * provider replies "Missing Authentication header" — but the fixes are different.
 */
export type KeyStatus = 'unset' | 'ok' | 'undecryptable';

export function keyStatus(payload: string | null | undefined): KeyStatus {
  if (!payload || !payload.trim()) return 'unset';
  return decrypt(payload) ? 'ok' : 'undecryptable';
}

export function mask(value: string): string {
  if (!value) return '';
  if (value.length <= 8) return '•'.repeat(value.length);
  return `${value.slice(0, 4)}${'•'.repeat(Math.min(18, value.length - 8))}${value.slice(-4)}`;
}

/* ---------------------------------- settings --------------------------------- */

export type Settings = {
  activeProfileId: string;
  n8nEnabled: boolean;
  n8nBaseUrl: string;
  n8nSearchWebhook: string;
  n8nApplyWebhook: string;
  n8nGmailWebhook: string;
  n8nNotionWebhook: string;
  n8nCallbackSecret: string;
  n8nApiKey: string;
  notionEnabled: boolean;
  notionToken: string;
  notionParentPageId: string;
  notionDatabaseId: string;
  notionAutoSync: boolean;
  gmailEnabled: boolean;
  gmailMode: 'oauth' | 'imap';
  gmailAddress: string;
  gmailClientId: string;
  gmailClientSecret: string;
  gmailRefreshToken: string;
  gmailImapHost: string;
  gmailImapPort: number;
  gmailImapPassword: string;
  gmailAutoSync: boolean;
  gmailLookbackDays: number;
  gmailOauthState: string;
  autoApplyThreshold: number;
  requireCvApproval: boolean;
  publicBaseUrl: string;
  demoMode: boolean;
  searchMaxResults: number;
  onboarded: boolean;
};

export const DEFAULT_SETTINGS: Settings = {
  activeProfileId: '',
  n8nEnabled: false,
  n8nBaseUrl: '',
  n8nSearchWebhook: '',
  n8nApplyWebhook: '',
  n8nGmailWebhook: '',
  n8nNotionWebhook: '',
  n8nCallbackSecret: '',
  n8nApiKey: '',
  notionEnabled: false,
  notionToken: '',
  notionParentPageId: '',
  notionDatabaseId: '',
  notionAutoSync: true,
  gmailEnabled: false,
  gmailMode: 'oauth',
  gmailAddress: '',
  gmailClientId: '',
  gmailClientSecret: '',
  gmailRefreshToken: '',
  gmailImapHost: 'imap.gmail.com',
  gmailImapPort: 993,
  gmailImapPassword: '',
  gmailAutoSync: true,
  gmailLookbackDays: 14,
  gmailOauthState: '',
  autoApplyThreshold: 85,
  requireCvApproval: true,
  publicBaseUrl: '',
  demoMode: false,
  searchMaxResults: 40,
  onboarded: false,
};

const SECRET_KEYS = new Set([
  'notionToken',
  'gmailClientSecret',
  'gmailRefreshToken',
  'gmailImapPassword',
  'n8nCallbackSecret',
  'n8nApiKey',
]);

export function getSettings(): Settings {
  const rows = all<{ key: string; value: string }>('SELECT key, value FROM settings');
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    if (!(row.key in DEFAULT_SETTINGS)) continue;
    const raw = SECRET_KEYS.has(row.key) ? decrypt(row.value) : row.value;
    try {
      out[row.key] = JSON.parse(raw);
    } catch {
      out[row.key] = raw;
    }
  }
  if (!out.n8nCallbackSecret) {
    const generated = crypto.randomBytes(18).toString('base64url');
    out.n8nCallbackSecret = generated;
    run(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      'n8nCallbackSecret',
      JSON.stringify(encrypt(generated)),
    );
  }
  return out as Settings;
}

export function patchSettings(patch: Partial<Settings>): Settings {
  for (const [key, value] of Object.entries(patch)) {
    if (!(key in DEFAULT_SETTINGS) || value === undefined) continue;
    const serialised = JSON.stringify(value);
    const stored = SECRET_KEYS.has(key) ? encrypt(String(value ?? '')) : serialised;
    run(
      `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
      key,
      stored,
    );
  }
  return getSettings();
}

/** Settings safe to send to the browser: secrets become booleans + masked hints. */
export function publicSettings() {
  const s = getSettings();
  return {
    ...s,
    notionToken: '',
    notionTokenSet: Boolean(s.notionToken),
    gmailClientSecret: '',
    gmailClientSecretSet: Boolean(s.gmailClientSecret),
    gmailRefreshToken: '',
    gmailRefreshTokenSet: Boolean(s.gmailRefreshToken),
    gmailImapPassword: '',
    gmailImapPasswordSet: Boolean(s.gmailImapPassword),
    gmailOauthState: '',
    n8nCallbackSecretSet: Boolean(s.n8nCallbackSecret),
    n8nApiKey: '',
    n8nApiKeySet: Boolean(s.n8nApiKey),
    n8nApiKeyMasked: s.n8nApiKey ? `${s.n8nApiKey.slice(0, 12)}…${s.n8nApiKey.slice(-4)}` : '',
  };
}
