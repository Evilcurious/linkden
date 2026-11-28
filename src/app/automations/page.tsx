'use client';

import React from 'react';
import {
  Zap, Play, Pause, ExternalLink, Pencil, Trash2, Rocket, Clock, Search, Wand2, Mail,
  Trophy, Database, BarChart3, MonitorPlay, SlidersHorizontal, Plus, AlertCircle,
  CheckCircle2, History, FlaskConical, Workflow,
} from 'lucide-react';
import { useStore } from '@/components/Store';
import { Badge, Button, Callout, Card, EmptyState, SectionHead, Spinner, Modal, timeAgo } from '@/components/ui';
import { ConnectionCard } from '@/components/automations/ConnectionCard';
import { Builder } from '@/components/automations/Builder';
import {
  ACTION_LABELS, describeSchedule, describeNotify,
  type Automation, type AutomationConfig, type ConnectionStatus, type Execution, type Recipe,
} from '@/components/automations/types';

const ICONS: Record<string, React.ReactNode> = {
  search: <Search className="h-4 w-4" />,
  wand: <Wand2 className="h-4 w-4" />,
  mail: <Mail className="h-4 w-4" />,
  trophy: <Trophy className="h-4 w-4" />,
  database: <Database className="h-4 w-4" />,
  chart: <BarChart3 className="h-4 w-4" />,
  monitor: <MonitorPlay className="h-4 w-4" />,
  sliders: <SlidersHorizontal className="h-4 w-4" />,
};

const CATEGORY_LABEL: Record<string, string> = {
  find: 'Find jobs', apply: 'Apply', track: 'Track replies', organise: 'Organise',
};

function AutomationsView() {
  const { toast } = useStore();
  const [automations, setAutomations] = React.useState<Automation[]>([]);
  const [recipes, setRecipes] = React.useState<Recipe[]>([]);
  const [status, setStatus] = React.useState<ConnectionStatus | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [builder, setBuilder] = React.useState<{ recipe: Recipe; editing?: Automation } | null>(null);
  const [history, setHistory] = React.useState<{ automation: Automation; rows: Execution[]; loading: boolean } | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState<Automation | null>(null);
  const [filter, setFilter] = React.useState<string>('all');

  const load = React.useCallback(async () => {
    const [a, s] = await Promise.all([
      fetch('/api/automations', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})),
      fetch('/api/n8n/api/status', { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
    ]);
    setAutomations(a.automations ?? []);
    setRecipes(a.recipes ?? []);
    setStatus(s);
    setLoading(false);
  }, []);

  React.useEffect(() => { void load(); }, [load]);

  const toggle = async (a: Automation) => {
    setBusyId(a.id);
    try {
      const res = await fetch(`/api/automations/${a.id}/toggle`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: !a.active }),
      });
      const data = await res.json().catch(() => ({}));
      toast(data.note ?? data.error ?? 'Updated.', res.ok ? 'ok' : 'error');
      await load();
    } finally { setBusyId(null); }
  };

  const run = async (a: Automation, direct = false) => {
    setBusyId(a.id);
    try {
      const res = await fetch(`/api/automations/${a.id}/run${direct ? '?direct=1' : ''}`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        toast(`${direct ? 'Test run' : 'Run'} finished — ${String(data.summary ?? '').split('\n')[0].slice(0, 120)}`);
      } else {
        toast(data.error ?? 'Run failed.', 'error');
      }
      await load();
    } finally { setBusyId(null); }
  };

  const remove = async (a: Automation, remote: boolean) => {
    setBusyId(a.id);
    try {
      const res = await fetch(`/api/automations/${a.id}${remote ? '?remote=1' : ''}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      toast(data.note ?? 'Removed.', res.ok ? 'ok' : 'error');
      setConfirmDelete(null);
      await load();
    } finally { setBusyId(null); }
  };

  const openHistory = async (a: Automation) => {
    setHistory({ automation: a, rows: [], loading: true });
    const res = await fetch(`/api/n8n/api/executions?workflowId=${a.n8nWorkflowId ?? ''}&limit=20`).then((r) => r.json()).catch(() => ({}));
    setHistory({ automation: a, rows: res.executions ?? [], loading: false });
  };

  const shown = filter === 'all' ? recipes : recipes.filter((r) => r.category === filter);

  if (loading) {
    return <div className="flex items-center gap-2 p-8 text-ink-400"><Spinner /> Loading automations…</div>;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      <div>
        <h1 className="flex items-center gap-2 text-[20px] font-semibold text-ink-900">
          <Zap className="h-5 w-5 text-gold-600" /> Automations
        </h1>
        <p className="mt-1 text-[13.5px] leading-relaxed text-ink-500">
          Build workflows for the n8n on your VPS without touching JSON. Pick what you want to happen,
          press create, and Jober writes the workflow, sends it to n8n and switches it on.
        </p>
      </div>

      <ConnectionCard status={status} onRefresh={load} toast={toast} />

      {/* ---------------------------- your automations --------------------------- */}
      <section>
        <SectionHead
          title="Your automations"
          subtitle={automations.length ? `${automations.filter((a) => a.active).length} live · ${automations.length} total` : 'Nothing created yet'}
        />
        {!automations.length ? (
          <EmptyState
            icon={<Workflow className="h-5 w-5" />}
            title="No automations yet"
            body="Pick a recipe below — most people start with “Find new jobs every morning” and “Watch my inbox”."
          />
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {automations.map((a) => (
              <Card key={a.id} className="p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="truncate text-[14px] font-semibold text-ink-900">{a.name}</h3>
                      {a.active
                        ? <Badge tone="green">live</Badge>
                        : a.n8nWorkflowId ? <Badge tone="amber">paused</Badge> : <Badge tone="ink">draft</Badge>}
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-ink-400">
                      <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />{describeSchedule(a.config)}</span>
                      <span>{describeNotify(a.config)}</span>
                      {a.runCount > 0 && <span>{a.runCount} run{a.runCount === 1 ? '' : 's'}</span>}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggle(a)}
                    disabled={busyId === a.id}
                    title={a.active ? 'Pause in n8n' : 'Activate in n8n'}
                    className={`shrink-0 rounded-lg border px-2 py-1.5 text-[11.5px] font-medium transition-colors ${
                      a.active ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                               : 'border-gold-300 bg-gold-50 text-gold-800 hover:bg-gold-100'}`}
                  >
                    {a.active ? <span className="flex items-center gap-1"><Pause className="h-3 w-3" />Pause</span>
                              : <span className="flex items-center gap-1"><Play className="h-3 w-3" />Activate</span>}
                  </button>
                </div>

                <div className="mt-2.5 flex flex-wrap gap-1">
                  {a.config.steps.map((s, i) => (
                    <span key={`${s}-${i}`} className="rounded-md border border-ink-200 bg-ink-50 px-1.5 py-0.5 text-[10.5px] text-ink-600">
                      {ACTION_LABELS[s]}
                    </span>
                  ))}
                </div>

                {a.lastError && (
                  <p className="mt-2 flex items-start gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2 py-1.5 text-[11.5px] leading-snug text-red-700">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{a.lastError}
                  </p>
                )}
                {!a.lastError && a.lastResult && (
                  <p className="mt-2 flex items-start gap-1.5 rounded-lg border border-ink-200 bg-ink-50/70 px-2 py-1.5 text-[11.5px] leading-snug text-ink-600">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    <span className="min-w-0">
                      <span className="block whitespace-pre-line">{a.lastResult.split('\n').slice(0, 3).join('\n')}</span>
                      <span className="mt-0.5 block text-ink-400">{timeAgo(a.lastRunAt)}</span>
                    </span>
                  </p>
                )}

                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-ink-200/70 pt-2.5">
                  <Button size="sm" variant="gold" loading={busyId === a.id} icon={<Rocket className="h-3.5 w-3.5" />} onClick={() => run(a)}>Run now</Button>
                  <Button size="sm" variant="ghost" icon={<FlaskConical className="h-3.5 w-3.5" />} onClick={() => run(a, true)} title="Run inside Jober, without n8n">Test</Button>
                  {a.editorUrl && (
                    <a href={a.editorUrl} target="_blank" rel="noreferrer" className="btn-ghost rounded-lg px-2 py-1.5 text-[12px]">
                      <ExternalLink className="h-3.5 w-3.5" />n8n
                    </a>
                  )}
                  {a.n8nWorkflowId && (
                    <Button size="sm" variant="ghost" icon={<History className="h-3.5 w-3.5" />} onClick={() => openHistory(a)}>Runs</Button>
                  )}
                  <Button size="sm" variant="ghost" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => {
                    const r = recipes.find((x) => x.id === a.recipeId);
                    if (r) setBuilder({ recipe: r, editing: a });
                  }}>Edit</Button>
                  <Button size="sm" variant="ghost" className="ml-auto text-red-600" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setConfirmDelete(a)} aria-label="Delete" />
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* -------------------------------- recipes -------------------------------- */}
      <section>
        <SectionHead title="Start from a recipe" subtitle="Each one becomes a real, editable n8n workflow." />
        <div className="mb-3 flex flex-wrap gap-1.5">
          {['all', 'find', 'apply', 'track', 'organise'].map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setFilter(c)}
              className={`rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors ${
                filter === c ? 'border-gold-400 bg-gold-sheen text-white' : 'border-ink-200 bg-white text-ink-600 hover:border-gold-300'}`}
            >
              {c === 'all' ? 'All' : CATEGORY_LABEL[c]}
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setBuilder({ recipe: r })}
              className="group flex flex-col rounded-2xl border border-ink-200 bg-white p-3.5 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-gold-300 hover:shadow-lift"
            >
              <span className="mb-2 grid h-8 w-8 place-items-center rounded-xl bg-gold-50 text-gold-700 transition-colors group-hover:bg-gold-sheen group-hover:text-white">
                {ICONS[r.icon] ?? <Zap className="h-4 w-4" />}
              </span>
              <h3 className="text-[13.5px] font-semibold leading-snug text-ink-900">{r.name}</h3>
              <p className="mt-1 text-[12px] leading-snug text-ink-500">{r.tagline}</p>
              <span className="mt-2.5 flex flex-wrap gap-1">
                {r.steps.map((s) => (
                  <span key={s} className="rounded-md bg-ink-50 px-1.5 py-0.5 text-[10px] text-ink-500">{ACTION_LABELS[s]}</span>
                ))}
              </span>
              <span className="mt-2.5 inline-flex items-center gap-1 text-[11.5px] font-medium text-gold-700">
                <Plus className="h-3 w-3" /> Set up
              </span>
            </button>
          ))}
        </div>
      </section>

      <Callout tone="ink" title="How this works">
        Jober compiles your choices into an n8n workflow and pushes it over n8n&apos;s REST API, then activates it.
        Every step is an HTTP node calling Jober with your shared secret, so you never create n8n credentials.
        Open any workflow in n8n to add your own nodes — re-deploying from Jober overwrites it, so rename your fork if you extend it.
      </Callout>

      {builder && (
        <Builder
          open
          recipe={builder.recipe}
          editingId={builder.editing?.id ?? null}
          initial={builder.editing ? { name: builder.editing.name, config: builder.editing.config as AutomationConfig } : undefined}
          n8nConnected={Boolean(status?.ok)}
          onClose={() => setBuilder(null)}
          onSaved={(note, tone) => { toast(note, tone); void load(); }}
        />
      )}

      <Modal open={Boolean(history)} onClose={() => setHistory(null)} title={`Recent runs — ${history?.automation.name ?? ''}`}>
        {history?.loading ? (
          <div className="flex items-center gap-2 py-4 text-ink-400"><Spinner /> Loading executions…</div>
        ) : !history?.rows.length ? (
          <EmptyState title="No runs yet" body="Press Run now, or wait for the schedule. Runs only appear here once the workflow is active in n8n." />
        ) : (
          <div className="space-y-1.5">
            {history.rows.map((e) => (
              <div key={e.id} className="flex items-center gap-2 rounded-lg border border-ink-200 px-2.5 py-2">
                <Badge tone={e.status === 'success' ? 'green' : e.status === 'error' ? 'red' : 'amber'}>{e.status}</Badge>
                <span className="text-[12px] text-ink-600">#{e.id}</span>
                <span className="text-[11.5px] text-ink-400">{e.mode}</span>
                <span className="ml-auto text-[11.5px] text-ink-400">
                  {e.durationMs != null ? `${(e.durationMs / 1000).toFixed(1)}s · ` : ''}{timeAgo(e.startedAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </Modal>

      <Modal open={Boolean(confirmDelete)} onClose={() => setConfirmDelete(null)} title="Delete automation">
        <p className="text-[13px] leading-relaxed text-ink-600">
          Remove <strong>{confirmDelete?.name}</strong> from Jober.
          {confirmDelete?.n8nWorkflowId && ' You can also delete the workflow inside n8n.'}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={() => confirmDelete && remove(confirmDelete, true)}>
            Delete here and in n8n
          </Button>
          <Button onClick={() => confirmDelete && remove(confirmDelete, false)}>Keep it in n8n</Button>
          <Button variant="ghost" onClick={() => setConfirmDelete(null)}>Cancel</Button>
        </div>
      </Modal>
    </div>
  );
}

export default function AutomationsPage() {
  return (
    <React.Suspense fallback={<div className="flex items-center gap-2 p-8 text-ink-400"><Spinner /> Loading…</div>}>
      <AutomationsView />
    </React.Suspense>
  );
}
