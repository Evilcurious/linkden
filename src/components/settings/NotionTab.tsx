'use client';

import React from 'react';
import { Database, ExternalLink, ArrowUpFromLine, ArrowDownToLine } from 'lucide-react';
import { useStore } from '../Store';
import { Badge, Button, Card, Field, Input, Toggle, SectionHead, Callout } from '../ui';

export function NotionTab() {
  const { data, refresh, toast } = useStore();
  const [form, setForm] = React.useState({ notionEnabled: false, notionToken: '', notionParentPageId: '', notionDatabaseId: '', notionAutoSync: true });
  const [saving, setSaving] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!data) return;
    setForm({
      notionEnabled: data.settings.notionEnabled,
      notionToken: '',
      notionParentPageId: data.settings.notionParentPageId,
      notionDatabaseId: data.settings.notionDatabaseId,
      notionAutoSync: data.settings.notionAutoSync,
    });
  }, [data]);

  const save = async () => {
    setSaving(true);
    try {
      await fetch('/api/settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      await refresh();
      toast('Notion settings saved');
    } finally {
      setSaving(false);
    }
  };

  const run = async (kind: 'test' | 'provision' | 'push' | 'pull') => {
    setBusy(kind);
    try {
      const body = kind === 'test' ? { test: true } : kind === 'provision' ? { provision: true } : { direction: kind, limit: 100 };
      const res = await fetch('/api/notion/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const json = await res.json();
      const note = json.test?.note ?? json.note ?? json.push?.note ?? json.pull?.note ?? json.error ?? 'Done';
      const ok = json.test ? json.test.ok : !json.error;
      toast(note, ok ? 'ok' : 'error');
      await refresh();
    } finally {
      setBusy(null);
    }
  };

  const status = data?.integrations.notion;

  return (
    <div className="space-y-4">
      <SectionHead
        title="Notion job database"
        subtitle="Jober mirrors every discovered job and application into a Notion database you own — match score, salary, stage, links and the full description. Edit a stage in Notion and pull it back."
        action={<Button size="sm" variant="gold" loading={saving} onClick={() => void save()}>Save</Button>}
      />

      <Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gold-50 text-gold-700"><Database className="h-4 w-4" /></span>
            <div>
              <p className="text-[14px] font-semibold text-ink-900">Connection</p>
              <p className="mt-0.5 text-[12px] text-ink-400">Create an internal integration, then share a page with it.</p>
            </div>
          </div>
          <Badge tone={status?.ready ? 'green' : 'ink'}>{status?.ready ? 'ready' : status?.hasToken ? 'needs a page' : 'not connected'}</Badge>
        </div>

        <div className="mt-4 space-y-3">
          <Toggle checked={form.notionEnabled} onChange={(v) => setForm((f) => ({ ...f, notionEnabled: v }))} label="Enable Notion sync" />
          <Field label="Integration token" hint={data?.settings.notionTokenSet ? 'A token is stored. Leave blank to keep it.' : 'Starts with secret_ or ntn_. Stored encrypted.'}>
            <Input type="password" value={form.notionToken} onChange={(e) => setForm((f) => ({ ...f, notionToken: e.target.value }))} placeholder={data?.settings.notionTokenSet ? '•••••••• stored ••••••••' : 'ntn_…'} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Parent page ID" hint="The 32-character ID from the page URL. Jober creates the database inside it.">
              <Input value={form.notionParentPageId} onChange={(e) => setForm((f) => ({ ...f, notionParentPageId: e.target.value }))} placeholder="1a2b3c4d5e6f…" />
            </Field>
            <Field label="Database ID" hint="Leave empty and click Create database, or paste an existing one.">
              <Input value={form.notionDatabaseId} onChange={(e) => setForm((f) => ({ ...f, notionDatabaseId: e.target.value }))} placeholder="auto-created" />
            </Field>
          </div>
          <Toggle checked={form.notionAutoSync} onChange={(v) => setForm((f) => ({ ...f, notionAutoSync: v }))} label="Auto-sync on every approval and submission" hint="Otherwise sync manually or on the n8n schedule." />
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5 border-t border-ink-200/70 pt-3">
          <Button size="sm" variant="quiet" loading={busy === 'test'} onClick={() => void run('test')}>Test connection</Button>
          <Button size="sm" variant="quiet" loading={busy === 'provision'} onClick={() => void run('provision')}>Create database</Button>
          <Button size="sm" variant="gold" icon={<ArrowUpFromLine className="h-3.5 w-3.5" />} loading={busy === 'push'} onClick={() => void run('push')}>Push jobs now</Button>
          <Button size="sm" icon={<ArrowDownToLine className="h-3.5 w-3.5" />} loading={busy === 'pull'} onClick={() => void run('pull')}>Pull stage edits</Button>
        </div>
      </Card>

      <Card className="p-4">
        <p className="text-[14px] font-semibold text-ink-900">Setup</p>
        <ol className="mt-2.5 space-y-2 text-[13px] leading-relaxed text-ink-600">
          <li><b className="text-ink-800">1.</b> Go to <a href="https://www.notion.so/my-integrations" target="_blank" rel="noreferrer" className="link">notion.so/my-integrations <ExternalLink className="inline h-3 w-3" /></a> and create an internal integration.</li>
          <li><b className="text-ink-800">2.</b> Give it <b>Read</b>, <b>Insert</b> and <b>Update</b> content capabilities. Copy the token.</li>
          <li><b className="text-ink-800">3.</b> In Notion, open (or create) a page for your job hunt → <b>…</b> menu → <b>Connections</b> → add your integration.</li>
          <li><b className="text-ink-800">4.</b> Copy that page's ID from its URL and paste it above, then click <b>Create database</b>.</li>
        </ol>
        <div className="mt-3">
          <Callout tone="ink" title="What gets created">
            A database called <b>Jober — Jobs & Applications</b> with: Title, Company, Platform, Location, Remote, Match %, Salary, Status, Application stage, URL, Apply URL, Tags, Posted at, Discovered at and Jober ID. Each page also carries the match reasoning and job description.
          </Callout>
        </div>
      </Card>
    </div>
  );
}
