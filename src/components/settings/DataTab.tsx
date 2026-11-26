'use client';

import React from 'react';
import { Database, Trash2, Download, Sparkles, ShieldCheck, Server, HardDrive } from 'lucide-react';
import { useStore } from '../Store';
import { Badge, Button, Card, Field, Toggle, SectionHead, Callout } from '../ui';

export function DataTab() {
  const { data, refresh, refreshJobs, refreshApplications, toast } = useStore();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [form, setForm] = React.useState({ demoMode: false, requireCvApproval: true, searchMaxResults: 40, autoApplyThreshold: 85 });

  React.useEffect(() => {
    if (!data) return;
    setForm({
      demoMode: data.settings.demoMode,
      requireCvApproval: data.settings.requireCvApproval,
      searchMaxResults: data.settings.searchMaxResults,
      autoApplyThreshold: data.settings.autoApplyThreshold,
    });
  }, [data]);

  const save = async () => {
    setBusy('save');
    try {
      await fetch('/api/settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      await refresh();
      toast('Preferences saved');
    } finally {
      setBusy(null);
    }
  };

  const seed = async () => {
    setBusy('seed');
    try {
      const res = await fetch('/api/seed', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
      const json = await res.json();
      toast(json.note ?? 'Sample workspace loaded');
      await refresh(); await refreshJobs(); await refreshApplications();
    } finally {
      setBusy(null);
    }
  };

  const clear = async () => {
    if (!confirm('Delete all jobs, applications, CVs, tracked emails and chats? Profiles, providers and platforms are kept.')) return;
    setBusy('clear');
    try {
      await fetch('/api/seed', { method: 'DELETE' });
      toast('Workspace data cleared');
      await refresh(); await refreshJobs(); await refreshApplications();
    } finally {
      setBusy(null);
    }
  };

  const exportAll = async () => {
    setBusy('export');
    try {
      const [jobs, apps, profiles, platforms] = await Promise.all([
        fetch('/api/jobs?limit=2000').then((r) => r.json()),
        fetch('/api/applications').then((r) => r.json()),
        fetch('/api/profiles').then((r) => r.json()),
        fetch('/api/platforms').then((r) => r.json()),
      ]);
      const bundle = { exportedAt: new Date().toISOString(), app: 'Jober', version: 1, jobs: jobs.jobs, applications: apps.applications, profiles: profiles.profiles, platforms: platforms.platforms };
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `jober-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast('Export downloaded');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <SectionHead title="Behaviour & data" subtitle="Safety rails, search volume, demo data and backups." action={<Button size="sm" variant="gold" loading={busy === 'save'} onClick={() => void save()}>Save</Button>} />

      <Card className="p-4">
        <p className="text-[14px] font-semibold text-ink-900">Safety rails</p>
        <div className="mt-3 space-y-3">
          <Toggle checked={form.requireCvApproval} onChange={(v) => setForm((f) => ({ ...f, requireCvApproval: v }))} label="Always require my approval before prefilling" hint="Strongly recommended. Jober never presses the employer's Submit button in either mode — this gate controls the CV step." />
          <Field label={`Auto-shortlist threshold: ${form.autoApplyThreshold}% match`} hint="Jobs at or above this score are surfaced first when you say “apply to all”.">
            <input type="range" min={50} max={95} step={5} value={form.autoApplyThreshold} onChange={(e) => setForm((f) => ({ ...f, autoApplyThreshold: Number(e.target.value) }))} className="w-full accent-gold-500" />
          </Field>
          <Field label={`Max listings per platform: ${form.searchMaxResults}`} hint="Higher values find more but cost more AI tokens when scoring.">
            <input type="range" min={10} max={100} step={5} value={form.searchMaxResults} onChange={(e) => setForm((f) => ({ ...f, searchMaxResults: Number(e.target.value) }))} className="w-full accent-gold-500" />
          </Field>
          <Toggle checked={form.demoMode} onChange={(v) => setForm((f) => ({ ...f, demoMode: v }))} label="Demo mode" hint="When live APIs return nothing (offline, blocked, rate-limited), load clearly-labelled sample listings so you can still exercise the flow." />
        </div>
      </Card>

      <Card className="p-4">
        <p className="text-[14px] font-semibold text-ink-900">Workspace data</p>
        <div className="mt-2 flex flex-wrap gap-2 text-[12.5px] text-ink-500">
          <Badge tone="gold">{data?.counts.jobs ?? 0} jobs</Badge>
          <Badge tone="gold">{data?.counts.applications ?? 0} applications</Badge>
          <Badge tone="ink">{data?.profiles.length ?? 0} profiles</Badge>
          <Badge tone="ink">{data?.platforms.length ?? 0} platforms</Badge>
          <Badge tone="ink">{data?.stats.mailSynced ?? 0} emails</Badge>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Button size="sm" variant="quiet" icon={<Sparkles className="h-3.5 w-3.5" />} loading={busy === 'seed'} onClick={() => void seed()}>Load sample workspace</Button>
          <Button size="sm" variant="quiet" icon={<Download className="h-3.5 w-3.5" />} loading={busy === 'export'} onClick={() => void exportAll()}>Export JSON</Button>
          <Button size="sm" variant="danger" icon={<Trash2 className="h-3.5 w-3.5" />} loading={busy === 'clear'} onClick={() => void clear()}>Clear jobs & applications</Button>
        </div>
        <div className="mt-3">
          <Callout tone="ink" title="Where your data lives">
            A single SQLite file at <code className="rounded bg-ink-100 px-1">data/jober.db</code> on your server, plus <code className="rounded bg-ink-100 px-1">data/.app-secret</code> which encrypts every API key. Back up both. Nothing is sent anywhere except the AI provider, job boards, Notion and Gmail endpoints you configure.
          </Callout>
        </div>
      </Card>

      <Card className="p-4">
        <p className="text-[14px] font-semibold text-ink-900">Security notes</p>
        <ul className="mt-2.5 space-y-2 text-[13px] leading-relaxed text-ink-600">
          <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-gold-600" /><span>Provider keys, platform credentials, Notion tokens and Gmail secrets are encrypted with AES-256-GCM and never returned to the browser — only a masked hint.</span></li>
          <li className="flex gap-2"><Server className="mt-0.5 h-4 w-4 shrink-0 text-gold-600" /><span>Jober is a single-operator app. On a public VPS put it behind HTTPS and set <code className="rounded bg-ink-100 px-1">JOBER_ACCESS_TOKEN</code> (see the README) or keep it on a private network / VPN.</span></li>
          <li className="flex gap-2"><HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-gold-600" /><span>Gmail access is read-only (<code className="rounded bg-ink-100 px-1">gmail.readonly</code>). Jober cannot send, delete or label your mail.</span></li>
          <li className="flex gap-2"><Database className="mt-0.5 h-4 w-4 shrink-0 text-gold-600" /><span>The n8n callback endpoint requires the shared secret; scheduled endpoints reject cross-origin browser calls.</span></li>
        </ul>
      </Card>
    </div>
  );
}
