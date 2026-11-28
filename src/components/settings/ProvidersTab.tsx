'use client';

import React from 'react';
import { Plus, Trash2, Star, Zap, ExternalLink, KeyRound, Pencil, Stethoscope, X } from 'lucide-react';
import { useStore } from '../Store';
import { Badge, Button, Card, Dot, Field, Input, Modal, Select, Toggle, SectionHead, Callout, timeAgo } from '../ui';
import type { Provider } from '@/lib/types';

export function ProvidersTab() {
  const { data, refresh, toast } = useStore();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Provider | null>(null);
  const [form, setForm] = React.useState({ label: '', kind: 'openai', baseUrl: '', model: '', apiKey: '', temperature: 0.4, isDefault: false, enabled: true });
  const [saving, setSaving] = React.useState(false);
  const [testing, setTesting] = React.useState<string | null>(null);
  const [diag, setDiag] = React.useState<Record<string, any> | null>(null);
  const [diagBusy, setDiagBusy] = React.useState<string | null>(null);
  const [lastHint, setLastHint] = React.useState<{ id: string; note: string; hint?: string } | null>(null);

  const catalog = data?.catalog.providers ?? [];
  const providers = data?.providers ?? [];
  const meta = catalog.find((c) => c.kind === form.kind);

  const openNew = () => {
    const m = catalog[0];
    setEditing(null);
    setForm({ label: m?.label ?? 'OpenAI', kind: m?.kind ?? 'openai', baseUrl: m?.baseUrl ?? '', model: m?.defaultModel ?? '', apiKey: '', temperature: 0.4, isDefault: providers.length === 0, enabled: true });
    setOpen(true);
  };

  const openEdit = (p: Provider) => {
    setEditing(p);
    setForm({ label: p.label, kind: p.kind, baseUrl: p.baseUrl, model: p.model, apiKey: '', temperature: p.temperature, isDefault: p.isDefault, enabled: p.enabled });
    setOpen(true);
  };

  const onKindChange = (kind: string) => {
    const m = catalog.find((c) => c.kind === kind);
    setForm((f) => ({ ...f, kind, label: m?.label ?? kind, baseUrl: m?.baseUrl ?? '', model: m?.defaultModel ?? '' }));
  };

  const save = async () => {
    setSaving(true);
    try {
      const payload = { ...form, apiKey: form.apiKey || undefined };
      const res = editing
        ? await fetch(`/api/providers/${editing.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
        : await fetch('/api/providers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Save failed');
      setOpen(false);
      await refresh();
      toast(editing ? 'Provider updated' : 'Provider added');
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setSaving(false);
    }
  };

  const test = async (p: Provider) => {
    setTesting(p.id);
    try {
      const res = await fetch(`/api/providers/${p.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ test: true }) });
      const json = await res.json();
      const t = json.test ?? {};
      toast(`${p.label}: ${t.note ?? 'no result'}`, t.ok ? 'ok' : 'error');
      setLastHint(t.ok ? null : { id: p.id, note: t.note ?? 'Test failed', hint: t.hint });
      await refresh();
    } finally {
      setTesting(null);
    }
  };

  const diagnose = async (p: Provider) => {
    setDiagBusy(p.id);
    setDiag(null);
    try {
      const res = await fetch(`/api/providers/${p.id}/diagnose`, { method: 'POST' });
      const json = await res.json().catch(() => ({}));
      setDiag({ ...json, label: p.label });
    } finally {
      setDiagBusy(null);
    }
  };

  const makeDefault = async (p: Provider) => {
    await fetch(`/api/providers/${p.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ isDefault: true }) });
    await refresh();
    toast(`${p.label} is now the active provider`);
  };

  const remove = async (p: Provider) => {
    if (!confirm(`Remove ${p.label}?`)) return;
    await fetch(`/api/providers/${p.id}`, { method: 'DELETE' });
    await refresh();
    toast('Provider removed');
  };

  return (
    <div className="space-y-4">
      <SectionHead
        title="AI providers"
        subtitle="Bring your own keys. Jober speaks the OpenAI, Anthropic and Gemini protocols, so any compatible endpoint works — including a local model on your VPS. Keys are encrypted at rest with AES-256-GCM."
        action={<Button size="sm" variant="gold" icon={<Plus className="h-3.5 w-3.5" />} onClick={openNew}>Add provider</Button>}
      />

      {providers.length === 0 && (
        <Callout tone="gold" title="No provider yet">
          Without a key Jober falls back to its deterministic engine: it still searches platforms, scores matches heuristically, renders your CV and prefills forms — but it cannot write tailored prose or triage email nuance. Add one key to unlock the full agent.
        </Callout>
      )}

      <div className="grid gap-2.5 lg:grid-cols-2">
        {providers.map((p) => (
          <Card key={p.id} className={`p-4 ${p.isDefault ? 'border-gold-300 ring-1 ring-gold-100' : ''}`}>
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gold-50 text-gold-700"><Zap className="h-4 w-4" /></span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="truncate text-[14px] font-semibold text-ink-900">{p.label}</p>
                  {p.isDefault && <Badge tone="gold"><Star className="h-3 w-3 fill-current" />active</Badge>}
                  {!p.enabled && <Badge tone="ink">disabled</Badge>}
                </div>
                <p className="mt-0.5 truncate font-mono text-[11.5px] text-ink-500">{p.model}</p>
                <p className="mt-0.5 truncate text-[11px] text-ink-400">{p.baseUrl || 'default endpoint'}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11.5px]">
                  <span className="inline-flex items-center gap-1 text-ink-500"><KeyRound className="h-3 w-3" />{p.apiKeySet ? p.apiKeyMasked : 'no key'}</span>
                  {p.lastTestAt && (
                    <span className="inline-flex items-center gap-1 text-ink-500"><Dot ok={p.lastTestOk} />{p.lastTestOk ? 'tested ok' : 'test failed'} · {timeAgo(p.lastTestAt)}</span>
                  )}
                </div>
                {p.lastTestNote && !p.lastTestOk && (
                  <div className="mt-1.5 rounded-lg border border-red-200 bg-red-50 px-2 py-1.5">
                    <p className="text-[11px] font-medium leading-snug text-red-700">{lastHint?.id === p.id ? lastHint.note : p.lastTestNote.split(' — ')[0]}</p>
                    {lastHint?.id === p.id && lastHint.hint && (
                      <p className="mt-1 whitespace-pre-line text-[11px] leading-snug text-red-600/90">{lastHint.hint}</p>
                    )}
                  </div>
                )}
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <Button size="sm" variant="quiet" loading={testing === p.id} onClick={() => void test(p)}>Test connection</Button>
              <Button size="sm" variant="ghost" loading={diagBusy === p.id} icon={<Stethoscope className="h-3.5 w-3.5" />} onClick={() => void diagnose(p)}>Diagnose</Button>
              {!p.isDefault && <Button size="sm" variant="ghost" icon={<Star className="h-3.5 w-3.5" />} onClick={() => void makeDefault(p)}>Make active</Button>}
              <Button size="sm" variant="ghost" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => openEdit(p)}>Edit</Button>
              <Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => void remove(p)}>Remove</Button>
            </div>
          </Card>
        ))}
      </div>

      <Card className="p-4">
        <p className="text-[14px] font-semibold text-ink-900">Supported providers</p>
        <p className="mt-0.5 text-[12px] text-ink-400">Pick whichever you already pay for. Groq and DeepSeek are the cheapest for bulk job scoring; Claude writes the best CV prose.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {catalog.map((c) => (
            <button
              key={c.kind}
              onClick={() => { setEditing(null); setForm({ label: c.label, kind: c.kind, baseUrl: c.baseUrl, model: c.defaultModel, apiKey: '', temperature: 0.4, isDefault: providers.length === 0, enabled: true }); setOpen(true); }}
              className="rounded-xl border border-ink-200/70 bg-white p-3 text-left transition hover:border-gold-300 hover:bg-gold-50/40"
            >
              <p className="text-[13px] font-medium text-ink-800">{c.label}</p>
              <p className="mt-0.5 text-[11.5px] leading-snug text-ink-500">{c.note}</p>
            </button>
          ))}
        </div>
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? `Edit ${editing.label}` : 'Add AI provider'}>
        <div className="space-y-3">
          <Field label="Provider">
            <Select value={form.kind} onChange={(e) => onKindChange(e.target.value)}>
              {catalog.map((c) => <option key={c.kind} value={c.kind}>{c.label}</option>)}
            </Select>
          </Field>
          {meta?.note && <Callout tone="ink">{meta.note}</Callout>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Display name"><Input value={form.label} onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))} /></Field>
            <Field label="Model" hint={meta?.models.length ? `Suggestions: ${meta.models.slice(0, 3).join(', ')}` : 'Whatever your endpoint serves'}>
              <Input value={form.model} onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))} list="model-suggestions" />
            </Field>
          </div>
          <datalist id="model-suggestions">{(meta?.models ?? []).map((m) => <option key={m} value={m} />)}</datalist>
          <Field label="Base URL" hint="Leave the default unless you use a proxy, Azure deployment or local server.">
            <Input value={form.baseUrl} onChange={(e) => setForm((f) => ({ ...f, baseUrl: e.target.value }))} placeholder="https://api.openai.com/v1" />
          </Field>
          <Field label={editing ? 'API key (leave blank to keep the stored one)' : 'API key'} hint={meta?.needsKey === false ? 'Optional for this provider.' : 'Stored encrypted; never sent to the browser again.'}>
            <Input type="password" value={form.apiKey} onChange={(e) => setForm((f) => ({ ...f, apiKey: e.target.value }))} placeholder={meta?.keyPrefix ? `${meta.keyPrefix}…` : 'paste your key'} />
          </Field>
          {meta?.keyUrl && (
            <a href={meta.keyUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12px] link"><ExternalLink className="h-3 w-3" />Get a {meta.label} key</a>
          )}
          <Field label={`Temperature: ${form.temperature}`} hint="Lower = more consistent scoring. 0.2–0.4 is right for job matching.">
            <input type="range" min={0} max={1} step={0.05} value={form.temperature} onChange={(e) => setForm((f) => ({ ...f, temperature: Number(e.target.value) }))} className="w-full accent-gold-500" />
          </Field>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <Toggle checked={form.enabled} onChange={(v) => setForm((f) => ({ ...f, enabled: v }))} label="Enabled" />
            <Toggle checked={form.isDefault} onChange={(v) => setForm((f) => ({ ...f, isDefault: v }))} label="Use as the active provider" />
          </div>
          <div className="flex justify-end gap-1.5 border-t border-ink-200/70 pt-3">
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="gold" loading={saving} onClick={() => void save()}>{editing ? 'Save changes' : 'Add provider'}</Button>
          </div>
        </div>
      </Modal>

      <Modal open={Boolean(diag)} onClose={() => setDiag(null)} title={`Diagnosis — ${diag?.label ?? ''}`} wide>
        {diag && (
          <div className="space-y-3.5">
            <div className="grid gap-2 sm:grid-cols-2">
              {diag.checks?.map((c: { label: string; ok: boolean; detail: string }) => (
                <div key={c.label} className={`rounded-xl border px-3 py-2 ${c.ok ? 'border-emerald-200 bg-emerald-50/60' : 'border-red-200 bg-red-50/60'}`}>
                  <p className="flex items-center gap-1.5 text-[12px] font-semibold">
                    <Dot ok={c.ok} />
                    <span className={c.ok ? 'text-emerald-800' : 'text-red-700'}>{c.label}</span>
                  </p>
                  <p className="mt-0.5 break-words text-[11.5px] leading-snug text-ink-600">{c.detail}</p>
                </div>
              ))}
            </div>

            {diag.hint && (
              <Callout tone="gold" title="What to do">
                <span className="whitespace-pre-line">{diag.hint}</span>
              </Callout>
            )}

            {diag.models?.length > 0 && (
              <div className="rounded-xl border border-ink-200 bg-white p-3">
                <p className="text-[12px] font-semibold text-ink-700">
                  Models this endpoint offers ({diag.models.length})
                </p>
                <p className="mt-0.5 text-[11.5px] text-ink-400">
                  Configured: <code className="rounded bg-ink-100 px-1">{diag.model}</code>
                  {diag.modelKnown === false && <span className="ml-1 font-medium text-red-600">— not in this list</span>}
                </p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {diag.models.slice(0, 40).map((m: string) => (
                    <span key={m} className={`rounded-md border px-1.5 py-0.5 font-mono text-[10.5px] ${m === diag.model ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-ink-200 bg-ink-50 text-ink-600'}`}>{m}</span>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-xl border border-ink-200 bg-ink-50/60 p-3 text-[11.5px] text-ink-600">
              <p><span className="font-medium text-ink-700">Endpoint:</span> <code className="break-all">{diag.baseUrl}</code></p>
              <p className="mt-1"><span className="font-medium text-ink-700">Family:</span> {diag.family} · <span className="font-medium text-ink-700">key:</span> {diag.keySet ? 'set' : 'none'}{diag.needsKey === false ? ' (not required)' : ''}</p>
              {diag.chat?.latencyMs != null && <p className="mt-1"><span className="font-medium text-ink-700">Completion latency:</span> {diag.chat.latencyMs}ms</p>}
              {diag.inContainer && diag.loopback && (
                <p className="mt-1 font-medium text-amber-700">Jober is in a container and the endpoint is loopback — that points at the container, not your host.</p>
              )}
            </div>

            <div className="flex justify-end border-t border-ink-200/70 pt-3">
              <Button variant="ghost" icon={<X className="h-4 w-4" />} onClick={() => setDiag(null)}>Close</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
