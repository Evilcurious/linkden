'use client';

import React from 'react';
import {
  Plug, CheckCircle2, AlertCircle, ExternalLink, RefreshCw, ChevronDown, ChevronUp, KeyRound, Copy as CopyIcon,
} from 'lucide-react';
import { Badge, Button, Callout, CopyButton, Field, Input } from '../ui';
import type { ConnectionStatus } from './types';

export function ConnectionCard({
  status, onRefresh, toast,
}: {
  status: ConnectionStatus | null;
  onRefresh: () => void;
  toast: (msg: string, tone?: 'ok' | 'error') => void;
}) {
  const [baseUrl, setBaseUrl] = React.useState('');
  const [apiKey, setApiKey] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [expanded, setExpanded] = React.useState(false);
  const [hint, setHint] = React.useState('');

  React.useEffect(() => {
    if (status?.baseUrl) setBaseUrl(status.baseUrl);
    if (status && !status.ok) setExpanded(true);
  }, [status]);

  const connect = async () => {
    setBusy(true);
    setHint('');
    try {
      const res = await fetch('/api/n8n/api/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baseUrl, apiKey }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.ok) {
        toast(data.note ?? 'Connected to n8n.');
        setApiKey('');
        setExpanded(false);
      } else {
        setHint(data.hint ?? '');
        toast(data.note ?? 'Could not connect to n8n.', 'error');
      }
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const connected = Boolean(status?.ok);

  return (
    <div className={`rounded-2xl border p-4 shadow-sm ${connected ? 'border-emerald-200 bg-emerald-50/40' : 'border-gold-300 bg-gold-50/50'}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${connected ? 'bg-emerald-100 text-emerald-700' : 'bg-gold-sheen text-white'}`}>
            {connected ? <CheckCircle2 className="h-4.5 w-4.5" /> : <Plug className="h-4.5 w-4.5" />}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[14.5px] font-semibold text-ink-900">
                {connected ? 'n8n connected' : 'Connect your n8n'}
              </h2>
              {connected && <Badge tone="green">{status?.workflowCount ?? 0} workflows · {status?.activeCount ?? 0} active</Badge>}
            </div>
            <p className="mt-0.5 text-[12.5px] leading-snug text-ink-500">
              {connected
                ? <>Jober can now create and run workflows on <span className="font-medium text-ink-700">{status?.baseUrl}</span>.</>
                : 'Point Jober at the n8n on your VPS. It will build and activate workflows for you — no JSON, no manual import.'}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {connected && (
            <Button size="sm" variant="ghost" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={onRefresh}>Re-check</Button>
          )}
          <Button size="sm" variant="ghost" icon={expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />} onClick={() => setExpanded((v) => !v)}>
            {connected ? 'Change' : expanded ? 'Hide' : 'Set up'}
          </Button>
        </div>
      </div>

      {expanded && (
        <div className="mt-3.5 space-y-3 border-t border-ink-200/70 pt-3.5">
          <div className="rounded-xl border border-ink-200 bg-white p-3">
            <p className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold text-ink-700">
              <KeyRound className="h-3.5 w-3.5 text-gold-600" /> Get an API key from your n8n (30 seconds)
            </p>
            <ol className="ml-4 list-decimal space-y-1 text-[12px] leading-relaxed text-ink-500">
              <li>Open your n8n in the browser and sign in.</li>
              <li>Go to <strong className="text-ink-700">Settings → n8n API</strong>.</li>
              <li>Click <strong className="text-ink-700">Create an API key</strong> and copy it.</li>
              <li>Paste it below along with your n8n URL.</li>
            </ol>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <Field label="n8n URL" hint="Root URL of your instance. Inside Docker you can use http://n8n:5678.">
              <Input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://n8n.example.com" />
            </Field>
            <Field label="n8n API key" hint={status?.apiKeySet ? 'A key is already saved — leave blank to keep it.' : 'Stored encrypted; never sent to your browser.'}>
              <Input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={status?.apiKeySet ? '•••••••• (saved)' : 'eyJhbGciOi…'} />
            </Field>
          </div>

          {hint && <Callout tone="red" title="n8n said no"><span className="flex items-start gap-2"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{hint}</span></Callout>}

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="gold" loading={busy} icon={<Plug className="h-4 w-4" />} onClick={connect}>
              {status?.apiKeySet ? 'Save & test connection' : 'Connect to n8n'}
            </Button>
            {baseUrl && (
              <a href={baseUrl.replace(/\/+$/, '')} target="_blank" rel="noreferrer" className="btn-ghost rounded-lg px-2.5 py-1.5 text-[12.5px]">
                <ExternalLink className="h-3.5 w-3.5" /> Open n8n
              </a>
            )}
          </div>

          {status?.joberPublicUrl && (
            <div className="rounded-xl border border-ink-200 bg-white p-3">
              <p className="text-[12px] font-semibold text-ink-700">Jober address your n8n will call</p>
              <p className="mt-1 text-[11.5px] leading-snug text-ink-500">
                Workflows call this address. If n8n runs in the same Docker stack, <code className="rounded bg-ink-100 px-1">http://jober:3000</code> works;
                otherwise set a URL your n8n can reach in Settings → n8n → Jober public URL.
              </p>
              <div className="mt-2 flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-lg border border-ink-200 bg-ink-50 px-2 py-1 text-[11.5px] text-ink-700">{status.joberPublicUrl}</code>
                <CopyButton text={status.joberPublicUrl} />
              </div>
            </div>
          )}
        </div>
      )}
      <span className="hidden"><CopyIcon /></span>
    </div>
  );
}
