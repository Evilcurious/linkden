'use client';

import React from 'react';
import { Plus, Trash2, Pencil, Download, Globe, Zap, KeyRound, Search } from 'lucide-react';
import { useStore } from '../Store';
import { Badge, Button, Card, Dot, Field, Input, Modal, Select, Textarea, Toggle, SectionHead, Callout, timeAgo } from '../ui';
import type { Platform } from '@/lib/types';

export function PlatformsTab() {
  const { data, refresh, toast } = useStore();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Platform | null>(null);
  const [form, setForm] = React.useState({ name: '', url: '', adapter: 'custom', apiKey: '', notes: '', enabled: true, configText: '{}' });
  const [saving, setSaving] = React.useState(false);
  const [installing, setInstalling] = React.useState(false);
  const [testingId, setTestingId] = React.useState<string | null>(null);

  const platforms = data?.platforms ?? [];
  const adapters = data?.catalog.adapters ?? [];

  const openNew = () => {
    setEditing(null);
    setForm({ name: '', url: '', adapter: 'custom', apiKey: '', notes: '', enabled: true, configText: '{}' });
    setOpen(true);
  };

  const openEdit = (p: Platform) => {
    setEditing(p);
    setForm({ name: p.name, url: p.url, adapter: p.adapter, apiKey: '', notes: p.notes ?? '', enabled: p.enabled, configText: JSON.stringify(p.config ?? {}, null, 2) });
    setOpen(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      let config: Record<string, unknown> = {};
      try { config = JSON.parse(form.configText || '{}'); } catch { throw new Error('Config must be valid JSON'); }
      const payload = { name: form.name, url: form.url, adapter: form.adapter, notes: form.notes, enabled: form.enabled, config, apiKey: form.apiKey || undefined };
      const res = editing
        ? await fetch(`/api/platforms/${editing.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
        : await fetch('/api/platforms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Save failed');
      setOpen(false);
      await refresh();
      toast(editing ? 'Platform updated' : `${form.name} added`);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleEnabled = async (p: Platform) => {
    await fetch(`/api/platforms/${p.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: !p.enabled }) });
    await refresh();
  };

  const remove = async (p: Platform) => {
    if (!confirm(`Remove ${p.name}? Jobs already found from it are kept.`)) return;
    await fetch(`/api/platforms/${p.id}`, { method: 'DELETE' });
    await refresh();
    toast('Platform removed');
  };

  const installDefaults = async () => {
    setInstalling(true);
    const res = await fetch('/api/platforms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ installDefaults: true }) });
    const json = await res.json();
    toast(`${json.added} platform${json.added === 1 ? '' : 's'} added`);
    await refresh();
    setInstalling(false);
  };

  const testOne = async (p: Platform) => {
    setTestingId(p.id);
    try {
      const res = await fetch('/api/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ platformIds: [p.id], limit: 10, score: false }) });
      const json = await res.json();
      const outcome = (json.outcomes ?? [])[0];
      toast(outcome?.ok ? `${p.name}: ${outcome.note}` : `${p.name}: ${outcome?.note ?? 'failed'}`, outcome?.ok ? 'ok' : 'error');
      await refresh();
    } finally {
      setTestingId(null);
    }
  };

  const enabledCount = platforms.filter((p) => p.enabled).length;

  return (
    <div className="space-y-4">
      <SectionHead
        title="Job platforms"
        subtitle="Add any job board by name and link. Jober has built-in adapters for the free public APIs, a generic reader for everything else, and an n8n bridge for sites that need a real browser."
        action={
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" icon={<Download className="h-3.5 w-3.5" />} loading={installing} onClick={() => void installDefaults()}>Install starter set</Button>
            <Button size="sm" variant="gold" icon={<Plus className="h-3.5 w-3.5" />} onClick={openNew}>Add platform</Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-ink-500">
        <Badge tone="gold">{enabledCount} enabled</Badge>
        <span>{platforms.length} configured</span>
        {enabledCount === 0 && <span className="text-amber-700">Enable at least one platform so searches return results.</span>}
      </div>

      {platforms.length === 0 && (
        <EmptyPlatforms onInstall={() => void installDefaults()} installing={installing} />
      )}

      <div className="grid gap-2.5 lg:grid-cols-2">
        {platforms.map((p) => {
          const adapter = adapters.find((a) => a.id === p.adapter);
          return (
            <Card key={p.id} className={`p-4 ${p.enabled ? '' : 'opacity-70'}`}>
              <div className="flex items-start gap-3">
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${p.adapter === 'n8n' ? 'bg-violet-50 text-violet-600' : 'bg-gold-50 text-gold-700'}`}>
                  {p.adapter === 'n8n' ? <Zap className="h-4 w-4" /> : <Globe className="h-4 w-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="truncate text-[14px] font-semibold text-ink-900">{p.name}</p>
                    <Badge tone={p.adapter === 'n8n' ? 'violet' : p.adapter === 'custom' ? 'ink' : 'gold'}>{adapter?.label ?? p.adapter}</Badge>
                    {p.apiKeySet && <Badge tone="ink"><KeyRound className="h-3 w-3" />key set</Badge>}
                  </div>
                  <a href={p.url} target="_blank" rel="noreferrer" className="mt-0.5 block truncate text-[11.5px] text-gold-700 hover:underline">{p.url}</a>
                  {p.notes && <p className="mt-1 line-clamp-2 text-[11.5px] leading-snug text-ink-500">{p.notes}</p>}
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11.5px] text-ink-500">
                    {p.lastRunAt ? (
                      <>
                        <Dot ok={!p.lastError} />
                        <span>{p.lastCount ?? 0} listings · {timeAgo(p.lastRunAt)}</span>
                      </>
                    ) : <span>never run</span>}
                  </div>
                  {p.lastError && <p className="mt-1 line-clamp-2 text-[11px] text-red-600">{p.lastError}</p>}
                </div>
                <button onClick={() => void toggleEnabled(p)} className={`mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition ${p.enabled ? 'border-gold-500 bg-gold-sheen' : 'border-ink-200 bg-ink-100'}`} title={p.enabled ? 'Disable' : 'Enable'}>
                  <span className={`h-4 w-4 rounded-full bg-white shadow transition-transform ${p.enabled ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
                </button>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <Button size="sm" variant="quiet" icon={<Search className="h-3.5 w-3.5" />} loading={testingId === p.id} onClick={() => void testOne(p)}>Test</Button>
                <Button size="sm" variant="ghost" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => openEdit(p)}>Edit</Button>
                <Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => void remove(p)}>Remove</Button>
              </div>
            </Card>
          );
        })}
      </div>

      <Card className="p-4">
        <p className="text-[14px] font-semibold text-ink-900">How each adapter works</p>
        <div className="mt-2.5 space-y-1.5">
          {adapters.map((a) => (
            <div key={a.id} className="flex flex-wrap items-start gap-2 text-[12.5px]">
              <Badge tone={a.id === 'custom' ? 'ink' : 'gold'}>{a.label}</Badge>
              <span className="min-w-0 flex-1 text-ink-500">{a.description}{a.needsKey ? ` Credentials format: ${a.keyHint}` : ''}</span>
            </div>
          ))}
          <div className="flex flex-wrap items-start gap-2 text-[12.5px]">
            <Badge tone="violet">n8n bridge</Badge>
            <span className="min-w-0 flex-1 text-ink-500">Jober POSTs the query to your n8n search webhook and expects <code className="rounded bg-ink-100 px-1">{'{ jobs: [...] }'}</code> back. Use this for LinkedIn, Indeed and anything needing a logged-in browser.</span>
          </div>
        </div>
        <div className="mt-3">
          <Callout tone="gold" title="URL templates">
            Put <code className="rounded bg-gold-100 px-1">{'{query}'}</code> and <code className="rounded bg-gold-100 px-1">{'{location}'}</code> in a custom platform URL and Jober substitutes the search terms — e.g. <code className="rounded bg-gold-100 px-1">https://boards.example.com/jobs?q={'{query}'}</code>. For JSON feeds you can also set <code className="rounded bg-gold-100 px-1">config.searchUrl</code>, <code className="rounded bg-gold-100 px-1">config.listPath</code> and <code className="rounded bg-gold-100 px-1">config.fieldMap</code>.
          </Callout>
        </div>
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? `Edit ${editing.name}` : 'Add job platform'}>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Platform name" required><Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Rozee.pk" /></Field>
            <Field label="Adapter">
              <Select value={form.adapter} onChange={(e) => setForm((f) => ({ ...f, adapter: e.target.value }))}>
                {adapters.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                <option value="n8n">n8n bridge (browser automation)</option>
              </Select>
            </Field>
          </div>
          <Field label="URL" required hint="Use {query} and {location} placeholders for search pages.">
            <Input value={form.url} onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))} placeholder="https://www.rozee.pk/search?q={query}" />
          </Field>
          <Field label="API credentials" hint={adapters.find((a) => a.id === form.adapter)?.keyHint ?? 'Only needed for adapters that require a key. Stored encrypted.'}>
            <Input type="password" value={form.apiKey} onChange={(e) => setForm((f) => ({ ...f, apiKey: e.target.value }))} placeholder={editing ? 'leave blank to keep' : 'optional'} />
          </Field>
          <Field label="Notes"><Textarea rows={2} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} placeholder="What this board is good for…" /></Field>
          <Field label="Adapter config (JSON)" hint='e.g. {"country":"gb"} for Adzuna, {"feed":"…rss"} for We Work Remotely, {"searchUrl":"…","listPath":"data.jobs"} for a JSON feed.'>
            <Textarea rows={4} value={form.configText} onChange={(e) => setForm((f) => ({ ...f, configText: e.target.value }))} className="font-mono text-[12px]" />
          </Field>
          <Toggle checked={form.enabled} onChange={(v) => setForm((f) => ({ ...f, enabled: v }))} label="Include this platform in searches" />
          <div className="flex justify-end gap-1.5 border-t border-ink-200/70 pt-3">
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="gold" loading={saving} onClick={() => void save()}>{editing ? 'Save changes' : 'Add platform'}</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function EmptyPlatforms({ onInstall, installing }: { onInstall: () => void; installing: boolean }) {
  return (
    <Card className="p-6 text-center">
      <p className="text-[15px] font-semibold text-ink-800">No platforms configured</p>
      <p className="mx-auto mt-1.5 max-w-lg text-[13px] leading-relaxed text-ink-500">
        Install the starter set — Remotive, Arbeitnow, Himalayas and Jobicy work with no API key at all — then add your own boards.
      </p>
      <Button variant="gold" className="mt-4" loading={installing} icon={<Download className="h-4 w-4" />} onClick={onInstall}>Install starter set</Button>
    </Card>
  );
}
