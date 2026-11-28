'use client';

import React from 'react';
import {
  Rocket, Save, ArrowUp, ArrowDown, X, Plus, Code2, AlertCircle, CheckCircle2, ExternalLink,
} from 'lucide-react';
import { Badge, Button, Callout, Field, Input, Modal, Select, Toggle } from '../ui';
import { FlowPreview } from './FlowPreview';
import {
  ACTION_LABELS, WEEKDAYS, describeSchedule,
  type ActionKind, type AutomationConfig, type FieldSpec, type Recipe,
} from './types';

const DEFAULTS: AutomationConfig = {
  scheduleMode: 'daily', atTime: '09:00', everyN: 30, everyUnit: 'minutes', weekday: 1,
  keywords: '', location: '', remoteOnly: false, minScore: 80, prepareTop: 3, lookbackDays: 14,
  notionDirection: 'both', steps: ['search_jobs'], notifyKind: 'none', notifyUrl: '', notifyChatId: '',
  notifyOnlyIfChanged: true,
};

const ALL_ACTIONS = Object.keys(ACTION_LABELS) as ActionKind[];

const NOTIFY_PLACEHOLDER: Record<string, string> = {
  discord: 'https://discord.com/api/webhooks/…',
  slack: 'https://hooks.slack.com/services/…',
  telegram: 'Bot token, e.g. 123456789:AA…',
  webhook: 'https://your-endpoint.example.com/hook',
};

export function Builder({
  recipe, initial, editingId, open, onClose, onSaved, n8nConnected,
}: {
  recipe: Recipe;
  initial?: { name: string; config: AutomationConfig };
  editingId?: string | null;
  open: boolean;
  onClose: () => void;
  onSaved: (note: string, tone?: 'ok' | 'error') => void;
  n8nConnected: boolean;
}) {
  const [name, setName] = React.useState(initial?.name ?? recipe.name);
  const [config, setConfig] = React.useState<AutomationConfig>({ ...DEFAULTS, ...recipe.defaults, ...(initial?.config ?? {}) });
  const [busy, setBusy] = React.useState<'deploy' | 'draft' | null>(null);
  const [error, setError] = React.useState('');
  const [json, setJson] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setName(initial?.name ?? recipe.name);
    setConfig({ ...DEFAULTS, ...recipe.defaults, ...(initial?.config ?? {}) });
    setError('');
    setJson(null);
  }, [open, recipe, initial]);

  const set = <K extends keyof AutomationConfig>(key: K, value: AutomationConfig[K]) =>
    setConfig((c) => ({ ...c, [key]: value }));

  const steps = recipe.id === 'custom' ? config.steps : recipe.steps;
  const effective: AutomationConfig = { ...config, steps };

  const moveStep = (i: number, dir: -1 | 1) => {
    const next = [...config.steps];
    const j = i + dir;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    set('steps', next);
  };

  const submit = async (deploy: boolean) => {
    setBusy(deploy ? 'deploy' : 'draft');
    setError('');
    try {
      const url = editingId ? `/api/automations/${editingId}` : '/api/automations';
      const res = await fetch(url, {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, recipeId: recipe.id, config: effective, deploy }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? `Request failed (${res.status}).`);
        return;
      }
      onSaved(data.note ?? (deploy ? 'Automation created in n8n.' : 'Saved as a draft.'), data.deployed || !deploy ? 'ok' : 'error');
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const previewJson = async () => {
    const res = await fetch('/api/automations/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, recipeId: recipe.id, config: effective, id: editingId ?? 'preview' }),
    });
    const data = await res.json().catch(() => ({}));
    setJson(JSON.stringify(data.workflow ?? data, null, 2));
  };

  const renderField = (f: FieldSpec) => {
    if (f.type === 'schedule') {
      return (
        <div key={f.key} className="rounded-xl border border-ink-200 bg-white p-3">
          <span className="label">{f.label}</span>
          <div className="grid gap-2 sm:grid-cols-2">
            <Select value={config.scheduleMode} onChange={(e) => set('scheduleMode', e.target.value as AutomationConfig['scheduleMode'])}>
              <option value="daily">Every day at a time</option>
              <option value="interval">Every few minutes / hours</option>
              <option value="weekly">Once a week</option>
              <option value="manual">Only when I press Run now</option>
            </Select>
            {config.scheduleMode === 'daily' && (
              <Input type="time" value={config.atTime} onChange={(e) => set('atTime', e.target.value)} />
            )}
            {config.scheduleMode === 'weekly' && (
              <div className="flex gap-2">
                <Select value={config.weekday} onChange={(e) => set('weekday', Number(e.target.value))}>
                  {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
                </Select>
                <Input type="time" value={config.atTime} onChange={(e) => set('atTime', e.target.value)} />
              </div>
            )}
            {config.scheduleMode === 'interval' && (
              <div className="flex gap-2">
                <Input type="number" min={1} max={720} value={config.everyN} onChange={(e) => set('everyN', Number(e.target.value))} />
                <Select value={config.everyUnit} onChange={(e) => set('everyUnit', e.target.value as 'minutes' | 'hours')}>
                  <option value="minutes">minutes</option>
                  <option value="hours">hours</option>
                </Select>
              </div>
            )}
          </div>
          <p className="mt-2 text-[11.5px] text-ink-400">
            <strong className="text-ink-600">{describeSchedule(effective)}</strong> — {f.help}
          </p>
        </div>
      );
    }

    if (f.type === 'steps') {
      return (
        <div key={f.key} className="rounded-xl border border-ink-200 bg-white p-3">
          <span className="label">{f.label}</span>
          <div className="space-y-1.5">
            {config.steps.map((s, i) => (
              <div key={`${s}-${i}`} className="flex items-center gap-2 rounded-lg border border-ink-200 bg-ink-50/60 px-2.5 py-1.5">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-gold-sheen text-[10.5px] font-bold text-white">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink-800">{ACTION_LABELS[s]}</span>
                <button type="button" onClick={() => moveStep(i, -1)} disabled={i === 0} className="rounded p-1 text-ink-400 hover:bg-white disabled:opacity-30" aria-label="Move up"><ArrowUp className="h-3.5 w-3.5" /></button>
                <button type="button" onClick={() => moveStep(i, 1)} disabled={i === config.steps.length - 1} className="rounded p-1 text-ink-400 hover:bg-white disabled:opacity-30" aria-label="Move down"><ArrowDown className="h-3.5 w-3.5" /></button>
                <button type="button" onClick={() => set('steps', config.steps.filter((_, k) => k !== i))} className="rounded p-1 text-ink-400 hover:bg-white hover:text-red-600" aria-label="Remove"><X className="h-3.5 w-3.5" /></button>
              </div>
            ))}
          </div>
          <Select
            className="mt-2"
            value=""
            onChange={(e) => { if (e.target.value) set('steps', [...config.steps, e.target.value as ActionKind]); }}
          >
            <option value="">+ Add a step…</option>
            {ALL_ACTIONS.map((a) => <option key={a} value={a}>{ACTION_LABELS[a]}</option>)}
          </Select>
          {f.help && <p className="mt-1.5 text-[11.5px] text-ink-400">{f.help}</p>}
        </div>
      );
    }

    if (f.type === 'notify') {
      return (
        <div key={f.key} className="rounded-xl border border-ink-200 bg-white p-3">
          <span className="label">{f.label}</span>
          <Select value={config.notifyKind} onChange={(e) => set('notifyKind', e.target.value as AutomationConfig['notifyKind'])}>
            <option value="none">Don&apos;t notify me</option>
            <option value="discord">Discord webhook</option>
            <option value="slack">Slack webhook</option>
            <option value="telegram">Telegram bot</option>
            <option value="webhook">Any webhook URL</option>
          </Select>
          {config.notifyKind !== 'none' && (
            <div className="mt-2 space-y-2">
              <Input
                value={config.notifyUrl}
                onChange={(e) => set('notifyUrl', e.target.value)}
                placeholder={NOTIFY_PLACEHOLDER[config.notifyKind] ?? 'https://…'}
              />
              {config.notifyKind === 'telegram' && (
                <Input value={config.notifyChatId} onChange={(e) => set('notifyChatId', e.target.value)} placeholder="Chat ID, e.g. 123456789" />
              )}
              <Toggle
                checked={config.notifyOnlyIfChanged}
                onChange={(v) => set('notifyOnlyIfChanged', v)}
                label="Only message me when something changed"
                hint="Adds an IF node so quiet runs stay quiet."
              />
            </div>
          )}
          {f.help && <p className="mt-1.5 text-[11.5px] text-ink-400">{f.help}</p>}
        </div>
      );
    }

    if (f.type === 'toggle') {
      return (
        <div key={f.key} className="rounded-xl border border-ink-200 bg-white px-3 py-2.5">
          <Toggle checked={Boolean(config[f.key])} onChange={(v) => set(f.key, v as never)} label={f.label} hint={f.help} />
        </div>
      );
    }

    if (f.type === 'select') {
      return (
        <Field key={f.key} label={f.label} hint={f.help}>
          <Select value={String(config[f.key] ?? '')} onChange={(e) => set(f.key, e.target.value as never)}>
            {(f.options ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        </Field>
      );
    }

    return (
      <Field key={f.key} label={f.label} hint={f.help}>
        <Input
          type={f.type === 'number' ? 'number' : f.type === 'time' ? 'time' : 'text'}
          min={f.min}
          max={f.max}
          value={String(config[f.key] ?? '')}
          placeholder={f.placeholder}
          onChange={(e) => set(f.key, (f.type === 'number' ? Number(e.target.value) : e.target.value) as never)}
        />
      </Field>
    );
  };

  return (
    <Modal open={open} onClose={onClose} title={editingId ? `Edit — ${recipe.name}` : recipe.name} wide>
      <div className="space-y-3.5">
        <p className="text-[13px] leading-relaxed text-ink-500">{recipe.detail}</p>

        {!n8nConnected && (
          <Callout tone="gold" title="n8n is not connected yet">
            You can still save this as a draft. To send it to your VPS, add your n8n URL and API key in the connection panel above.
          </Callout>
        )}

        <Field label="Name" hint="This becomes the workflow name inside n8n.">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={recipe.name} />
        </Field>

        {recipe.fields.map(renderField)}

        <FlowPreview config={effective} name={name} />

        {error && (
          <Callout tone="red" title="Could not save">
            <span className="flex items-start gap-2"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</span>
          </Callout>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-ink-200 pt-3">
          <Button variant="gold" loading={busy === 'deploy'} icon={<Rocket className="h-4 w-4" />} onClick={() => submit(true)}>
            {editingId ? 'Save & update in n8n' : 'Create & activate in n8n'}
          </Button>
          <Button loading={busy === 'draft'} icon={<Save className="h-4 w-4" />} onClick={() => submit(false)}>
            Save as draft
          </Button>
          <Button variant="ghost" size="sm" icon={<Code2 className="h-3.5 w-3.5" />} onClick={previewJson}>
            View n8n JSON
          </Button>
          <span className="ml-auto flex items-center gap-1.5 text-[11.5px] text-ink-400">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
            Never submits an application
          </span>
        </div>

        {json && (
          <div className="rounded-xl border border-ink-200 bg-ink-900 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-300">n8n workflow JSON</span>
              <Badge tone="ink">importable</Badge>
            </div>
            <pre className="max-h-72 overflow-auto text-[11px] leading-relaxed text-ink-100">{json}</pre>
            <p className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-400">
              <ExternalLink className="h-3 w-3" />
              You can also import this file manually in n8n → Workflows → Import from File.
            </p>
          </div>
        )}
      </div>
    </Modal>
  );
}

export function AddStepButton({ onClick }: { onClick: () => void }) {
  return <Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={onClick}>Add step</Button>;
}
