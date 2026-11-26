'use client';

import React from 'react';
import { Mail, ShieldCheck, ExternalLink, Link2, RefreshCw } from 'lucide-react';
import { useStore } from '../Store';
import { Badge, Button, Card, Field, Input, Select, Toggle, SectionHead, Callout } from '../ui';

export function GmailTab() {
  const { data, refresh, toast } = useStore();
  const [form, setForm] = React.useState({
    gmailEnabled: false, gmailMode: 'oauth' as 'oauth' | 'imap', gmailAddress: '', gmailClientId: '', gmailClientSecret: '',
    gmailImapHost: 'imap.gmail.com', gmailImapPort: 993, gmailImapPassword: '', gmailAutoSync: true, gmailLookbackDays: 14,
  });
  const [saving, setSaving] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!data) return;
    const s = data.settings;
    setForm({
      gmailEnabled: s.gmailEnabled, gmailMode: s.gmailMode, gmailAddress: s.gmailAddress, gmailClientId: s.gmailClientId,
      gmailClientSecret: '', gmailImapHost: s.gmailImapHost, gmailImapPort: s.gmailImapPort, gmailImapPassword: '',
      gmailAutoSync: s.gmailAutoSync, gmailLookbackDays: s.gmailLookbackDays,
    });
  }, [data]);

  React.useEffect(() => {
    const err = new URLSearchParams(window.location.search).get('error');
    const connected = new URLSearchParams(window.location.search).get('connected');
    if (connected) toast('Gmail connected');
    if (err) toast(`Gmail: ${decodeURIComponent(err)}`, 'error');
  }, [toast]);

  const save = async () => {
    setSaving(true);
    try {
      await fetch('/api/settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      await refresh();
      toast('Gmail settings saved');
    } finally {
      setSaving(false);
    }
  };

  const test = async () => {
    setBusy('test');
    try {
      await save();
      const res = await fetch('/api/gmail/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ test: true }) });
      const json = await res.json();
      toast(json.test?.note ?? 'Tested', json.test?.ok ? 'ok' : 'error');
      await refresh();
    } finally {
      setBusy(null);
    }
  };

  const sync = async () => {
    setBusy('sync');
    try {
      const res = await fetch('/api/gmail/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ days: form.gmailLookbackDays }) });
      const json = await res.json();
      toast(json.fetched ? `${json.relevant} job emails · ${json.updated} stages updated` : json.notes?.[0] ?? 'Nothing fetched', json.fetched ? 'ok' : 'error');
      await refresh();
    } finally {
      setBusy(null);
    }
  };

  const status = data?.integrations.gmail;
  const redirectUri = typeof window !== 'undefined' ? `${window.location.origin}/api/gmail/callback` : '';

  return (
    <div className="space-y-4">
      <SectionHead
        title="Gmail tracking"
        subtitle="Ask “did I get any mail from those job platforms?” and Jober reads your inbox, classifies each reply and moves the application to the right stage. Read-only — it never sends or deletes anything."
        action={<Button size="sm" variant="gold" loading={saving} onClick={() => void save()}>Save</Button>}
      />

      <Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gold-50 text-gold-700"><Mail className="h-4 w-4" /></span>
            <div>
              <p className="text-[14px] font-semibold text-ink-900">Connection</p>
              <p className="mt-0.5 text-[12px] text-ink-400">{status?.address || 'No account connected'}</p>
            </div>
          </div>
          <div className="flex gap-1.5">
            <Badge tone="gold"><ShieldCheck className="h-3 w-3" />read-only</Badge>
            <Badge tone={status?.connected ? 'green' : 'ink'}>{status?.connected ? 'connected' : 'not connected'}</Badge>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          <Toggle checked={form.gmailEnabled} onChange={(v) => setForm((f) => ({ ...f, gmailEnabled: v }))} label="Enable Gmail tracking" />
          <Field label="Connection method">
            <Select value={form.gmailMode} onChange={(e) => setForm((f) => ({ ...f, gmailMode: e.target.value as 'oauth' | 'imap' }))}>
              <option value="oauth">Google OAuth (recommended)</option>
              <option value="imap">IMAP with an app password (quickest)</option>
            </Select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Gmail address"><Input value={form.gmailAddress} onChange={(e) => setForm((f) => ({ ...f, gmailAddress: e.target.value }))} placeholder="you@gmail.com" /></Field>
            <Field label="Look-back window (days)"><Input type="number" min={1} max={90} value={form.gmailLookbackDays} onChange={(e) => setForm((f) => ({ ...f, gmailLookbackDays: Number(e.target.value) }))} /></Field>
          </div>

          {form.gmailMode === 'oauth' ? (
            <div className="space-y-3 rounded-xl border border-ink-200/70 bg-ink-50/40 p-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="OAuth client ID"><Input value={form.gmailClientId} onChange={(e) => setForm((f) => ({ ...f, gmailClientId: e.target.value }))} placeholder="…apps.googleusercontent.com" /></Field>
                <Field label="OAuth client secret" hint={data?.settings.gmailClientSecretSet ? 'Stored — leave blank to keep.' : 'From Google Cloud Console.'}>
                  <Input type="password" value={form.gmailClientSecret} onChange={(e) => setForm((f) => ({ ...f, gmailClientSecret: e.target.value }))} placeholder={data?.settings.gmailClientSecretSet ? '•••••••• stored ••••••••' : 'GOCSPX-…'} />
                </Field>
              </div>
              <Field label="Authorised redirect URI" hint="Add this exact URI to your OAuth client in Google Cloud.">
                <div className="flex gap-1.5">
                  <Input readOnly value={redirectUri} className="font-mono text-[12px]" />
                  <Button size="sm" onClick={() => { navigator.clipboard.writeText(redirectUri); toast('Redirect URI copied'); }}>Copy</Button>
                </div>
              </Field>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="gold" icon={<Link2 className="h-3.5 w-3.5" />} onClick={async () => { await save(); window.location.href = '/api/gmail/auth'; }}>Connect with Google</Button>
                <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer" className="btn-quiet px-2.5 py-1.5 text-[12.5px] rounded-lg gap-1.5"><ExternalLink className="h-3.5 w-3.5" />Google Cloud Console</a>
              </div>
              {data?.settings.gmailRefreshTokenSet && <p className="text-[12px] text-emerald-700">A refresh token is stored — the account is connected.</p>}
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-ink-200/70 bg-ink-50/40 p-3">
              <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
                <Field label="IMAP host"><Input value={form.gmailImapHost} onChange={(e) => setForm((f) => ({ ...f, gmailImapHost: e.target.value }))} /></Field>
                <Field label="Port"><Input type="number" value={form.gmailImapPort} onChange={(e) => setForm((f) => ({ ...f, gmailImapPort: Number(e.target.value) }))} /></Field>
              </div>
              <Field label="App password" hint={data?.settings.gmailImapPasswordSet ? 'Stored — leave blank to keep.' : '16 characters, no spaces. Requires 2-Step Verification.'}>
                <Input type="password" value={form.gmailImapPassword} onChange={(e) => setForm((f) => ({ ...f, gmailImapPassword: e.target.value }))} placeholder={data?.settings.gmailImapPasswordSet ? '•••••••• stored ••••••••' : 'abcd efgh ijkl mnop'} />
              </Field>
              <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12px] link"><ExternalLink className="h-3 w-3" />Create a Google app password</a>
            </div>
          )}

          <Toggle checked={form.gmailAutoSync} onChange={(v) => setForm((f) => ({ ...f, gmailAutoSync: v }))} label="Let the n8n schedule sync automatically" hint="The generated workflow polls every 30 minutes." />
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5 border-t border-ink-200/70 pt-3">
          <Button size="sm" variant="quiet" loading={busy === 'test'} onClick={() => void test()}>Test connection</Button>
          <Button size="sm" variant="gold" icon={<RefreshCw className="h-3.5 w-3.5" />} loading={busy === 'sync'} onClick={() => void sync()}>Sync inbox now</Button>
        </div>
      </Card>

      <Card className="p-4">
        <p className="text-[14px] font-semibold text-ink-900">How classification works</p>
        <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
          {[
            ['Application received', '“Thank you for your application”, ATS auto-acknowledgements', 'blue', '→ Screening'],
            ['Assessment', 'HackerRank / Codility invites, take-home tasks', 'violet', '→ Assessment'],
            ['Interview', 'Interview invitations, scheduling links, “meet the team”', 'violet', '→ Interview'],
            ['Offer', 'Offer letters, compensation packages', 'green', '→ Offer'],
            ['Rejection', '“Unfortunately”, “other candidates”, “position filled”', 'red', '→ Rejected'],
            ['Info requested', '“Please send…”, incomplete-application notices', 'amber', '→ logged, no stage change'],
          ].map(([label, desc, tone, effect]) => (
            <div key={label} className="rounded-xl border border-ink-200/70 bg-white p-3">
              <div className="flex items-center gap-2"><Badge tone={tone}>{label}</Badge><span className="text-[11.5px] text-ink-400">{effect}</span></div>
              <p className="mt-1.5 text-[12px] leading-snug text-ink-500">{desc}</p>
            </div>
          ))}
        </div>
        <div className="mt-3">
          <Callout tone="ink">
            With an AI provider connected, Jober reads the whole message and matches it to the right application by company, role and sender domain. Without one it uses a conservative keyword ruleset. Stages never regress — an interview offer won't be overwritten by a late acknowledgement email.
          </Callout>
        </div>
      </Card>
    </div>
  );
}
