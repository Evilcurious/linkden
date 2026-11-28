'use client';

import React from 'react';
import { Zap, Download, Play, Workflow, KeyRound, ArrowRight } from 'lucide-react';
import { useStore } from '../Store';
import { Badge, Button, Card, Field, Input, Toggle, SectionHead, Callout, CopyButton } from '../ui';

export function AutomationTab() {
  const { data, refresh, toast } = useStore();
  const [form, setForm] = React.useState({
    n8nEnabled: false, n8nBaseUrl: '', n8nSearchWebhook: '', n8nApplyWebhook: '', n8nGmailWebhook: '', n8nNotionWebhook: '', publicBaseUrl: '',
  });
  const [apiKey, setApiKey] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [firing, setFiring] = React.useState<string | null>(null);
  const [secret, setSecret] = React.useState('');
  const [callbackUrl, setCallbackUrl] = React.useState('');

  React.useEffect(() => {
    if (!data) return;
    setForm({
      n8nEnabled: data.settings.n8nEnabled,
      n8nBaseUrl: data.settings.n8nBaseUrl,
      n8nSearchWebhook: data.settings.n8nSearchWebhook,
      n8nApplyWebhook: data.settings.n8nApplyWebhook,
      n8nGmailWebhook: data.settings.n8nGmailWebhook,
      n8nNotionWebhook: data.settings.n8nNotionWebhook,
      publicBaseUrl: data.settings.publicBaseUrl,
    });
  }, [data]);

  React.useEffect(() => {
    void fetch('/api/n8n/trigger').then((r) => r.json()).then((j) => setCallbackUrl(j.callbackUrl ?? ''));
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      const payload: Record<string, unknown> = { ...form };
      if (apiKey.trim()) payload.n8nApiKey = apiKey.trim();
      await fetch('/api/settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      setApiKey('');
      await refresh();
      toast('Automation settings saved');
    } finally {
      setSaving(false);
    }
  };

  const fire = async (event: string) => {
    setFiring(event);
    try {
      const res = await fetch('/api/n8n/trigger', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event, payload: { test: true } }) });
      const json = await res.json();
      toast(json.note ?? 'Triggered', json.sent ? 'ok' : 'error');
    } finally {
      setFiring(null);
    }
  };

  const revealSecret = async () => {
    const res = await fetch('/api/settings/secret');
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.secret) {
      setSecret('');
      toast(json.error ?? 'Could not read the shared secret. Open this page directly in your browser.', 'error');
      return;
    }
    setSecret(json.secret);
  };

  const workflowUrl = `/api/n8n/workflow?browser=${encodeURIComponent('http://jober-browser:8080')}`;

  return (
    <div className="space-y-4">
      <SectionHead
        title="n8n automation"
        subtitle="n8n is the muscle: it scrapes boards that need a real browser, drives the remote browser that prefills application forms, and runs the Gmail and Notion jobs on a schedule."
        action={
          <div className="flex flex-wrap gap-1.5">
            <a href={workflowUrl} className="btn-quiet px-2.5 py-1.5 text-[12.5px] rounded-lg gap-1.5"><Download className="h-3.5 w-3.5" />Download workflow</a>
            <Button size="sm" variant="gold" loading={saving} onClick={() => void save()}>Save</Button>
          </div>
        }
      />

      <Card className="border-gold-300 bg-gold-50/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gold-sheen text-white"><Workflow className="h-4 w-4" /></span>
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-ink-900">Build workflows without JSON</p>
              <p className="mt-0.5 text-[12px] leading-snug text-ink-500">
                The Automations page turns plain-English recipes into real n8n workflows, sends them to your VPS and activates them.
                Add your API key below first.
              </p>
            </div>
          </div>
          <a href="/automations" className="btn-gold shrink-0 gap-1.5 rounded-lg px-3 py-2 text-[13px]">
            Open Automations <ArrowRight className="h-3.5 w-3.5" />
          </a>
        </div>
        <div className="mt-3">
          <Field label="n8n API key" hint="n8n → Settings → n8n API → Create an API key. Stored encrypted; lets Jober create and activate workflows for you.">
            <div className="flex items-center gap-2">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-ink-200 bg-white text-gold-600"><KeyRound className="h-4 w-4" /></span>
              <Input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={data?.settings.n8nApiKeySet ? `Saved: ${data.settings.n8nApiKeyMasked}` : 'eyJhbGciOiJIUzI1NiIs…'} />
            </div>
          </Field>
        </div>
      </Card>

      <Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 text-violet-600"><Zap className="h-4 w-4" /></span>
            <div>
              <p className="text-[14px] font-semibold text-ink-900">Manual connection (optional)</p>
              <p className="mt-0.5 text-[12px] text-ink-400">Manual route: import the generated workflow into n8n yourself. Use this if you prefer not to give Jober an API key.</p>
            </div>
          </div>
          <Badge tone={data?.integrations.n8n.ready ? 'green' : 'ink'}>{data?.integrations.n8n.ready ? 'ready' : 'not configured'}</Badge>
        </div>

        <div className="mt-4 space-y-3">
          <Toggle checked={form.n8nEnabled} onChange={(v) => setForm((f) => ({ ...f, n8nEnabled: v }))} label="Enable n8n automation" hint="When off, Jober still works — you use the bookmarklet or browser extension to prefill forms." />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="n8n base URL" hint="Your instance, e.g. https://n8n.yourdomain.com"><Input value={form.n8nBaseUrl} onChange={(e) => setForm((f) => ({ ...f, n8nBaseUrl: e.target.value }))} placeholder="https://n8n.example.com" /></Field>
            <Field label="Jober public URL" hint="How n8n and the browser service reach Jober. Set this on a VPS."><Input value={form.publicBaseUrl} onChange={(e) => setForm((f) => ({ ...f, publicBaseUrl: e.target.value }))} placeholder="https://jober.example.com" /></Field>
          </div>
          <Field label="Job search webhook" hint="Platforms with the n8n adapter POST here. Expects { jobs: [...] } back."><Input value={form.n8nSearchWebhook} onChange={(e) => setForm((f) => ({ ...f, n8nSearchWebhook: e.target.value }))} placeholder="https://n8n.example.com/webhook/jober-search" /></Field>
          <Field label="Application prefill webhook" hint="Fired after you approve a CV. The workflow opens the form in a remote browser and returns a live review link."><Input value={form.n8nApplyWebhook} onChange={(e) => setForm((f) => ({ ...f, n8nApplyWebhook: e.target.value }))} placeholder="https://n8n.example.com/webhook/jober-apply" /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Gmail sync webhook (optional)"><Input value={form.n8nGmailWebhook} onChange={(e) => setForm((f) => ({ ...f, n8nGmailWebhook: e.target.value }))} placeholder="https://n8n.example.com/webhook/jober-gmail" /></Field>
            <Field label="Notion sync webhook (optional)"><Input value={form.n8nNotionWebhook} onChange={(e) => setForm((f) => ({ ...f, n8nNotionWebhook: e.target.value }))} placeholder="https://n8n.example.com/webhook/jober-notion" /></Field>
          </div>
        </div>
      </Card>

      <Card className="p-4">
        <p className="text-[14px] font-semibold text-ink-900">Callback endpoint</p>
        <p className="mt-0.5 text-[12px] text-ink-400">n8n reports results back here. Authenticated with a shared secret generated on first run.</p>
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-lg border border-ink-200 bg-ink-50 px-3 py-2 font-mono text-[12px] text-ink-700">{callbackUrl || '…'}</code>
            {callbackUrl && <CopyButton text={callbackUrl} label="Copy URL" />}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-lg border border-ink-200 bg-ink-50 px-3 py-2 font-mono text-[12px] text-ink-700">{secret || '••••••••••••••••••••••••'}</code>
            <Button size="sm" onClick={() => void revealSecret()}>{secret ? 'Refresh' : 'Reveal secret'}</Button>
            {secret && <CopyButton text={secret} label="Copy secret" />}
          </div>
        </div>
        <div className="mt-3">
          <Callout tone="ink">
            Payload: <code className="rounded bg-ink-100 px-1">{'{ secret, applicationId, status, liveUrl, filledFields, sessionId, screenshotUrl, message }'}</code>. Setting <code className="rounded bg-ink-100 px-1">status: "applied"</code> stamps the application and updates the dashboard.
          </Callout>
        </div>
      </Card>

      <Card className="p-4">
        <p className="text-[14px] font-semibold text-ink-900">Test the bridge</p>
        <p className="mt-0.5 text-[12px] text-ink-400">Fire each webhook manually and see what n8n returns.</p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {[['job.search', 'Search'], ['application.apply', 'Prefill'], ['gmail.sync', 'Gmail'], ['notion.sync', 'Notion']].map(([event, label]) => (
            <Button key={event} size="sm" variant="quiet" icon={<Play className="h-3.5 w-3.5" />} loading={firing === event} onClick={() => void fire(event)}>{label}</Button>
          ))}
        </div>
      </Card>

      <Card className="p-4">
        <p className="text-[14px] font-semibold text-ink-900">Setup in five steps</p>
        <ol className="mt-2.5 space-y-2 text-[13px] leading-relaxed text-ink-600">
          <li><b className="text-ink-800">1.</b> Run n8n on your VPS — <code className="rounded bg-ink-100 px-1">docker compose up -d n8n</code> from the Jober repo, or your existing instance.</li>
          <li><b className="text-ink-800">2.</b> Click <b>Download workflow</b> above and import it in n8n (Workflows → Import from File).</li>
          <li><b className="text-ink-800">3.</b> Copy the two webhook URLs n8n shows for <i>Jober: search jobs</i> and <i>Jober: prefill application</i> into the fields above, then Save.</li>
          <li><b className="text-ink-800">4.</b> Activate the workflow. The Gmail and Notion schedules start running immediately.</li>
          <li><b className="text-ink-800">5.</b> For live prefilled forms, also run the browser service (<code className="rounded bg-ink-100 px-1">docker compose up -d jober-browser</code>) and open the review link it returns.</li>
        </ol>
        <div className="mt-3">
          <Callout tone="gold" title="No n8n? Still fully usable">
            Every flow has a built-in path: Jober fetches the public job APIs itself, and the bookmarklet or Chrome extension fills the employer form directly in your own browser. n8n adds scheduled runs and server-side browsers.
          </Callout>
        </div>
      </Card>
    </div>
  );
}
