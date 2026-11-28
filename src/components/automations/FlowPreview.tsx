'use client';

import React from 'react';
import { Clock, MousePointerClick, ArrowRight, Bell, GitBranch, Check } from 'lucide-react';
import clsx from 'clsx';
import { ACTION_LABELS, describeSchedule, type AutomationConfig } from './types';

function Chip({ icon, label, sub, tone = 'ink' }: { icon: React.ReactNode; label: string; sub?: string; tone?: 'gold' | 'ink' | 'green' | 'blue' }) {
  const tones = {
    gold: 'border-gold-300 bg-gold-50 text-gold-900',
    ink: 'border-ink-200 bg-white text-ink-800',
    green: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    blue: 'border-sky-200 bg-sky-50 text-sky-800',
  };
  return (
    <div className={clsx('flex min-w-0 shrink-0 items-center gap-2 rounded-xl border px-3 py-2 shadow-sm', tones[tone])}>
      <span className="shrink-0 opacity-80">{icon}</span>
      <span className="min-w-0">
        <span className="block truncate text-[12.5px] font-semibold leading-tight">{label}</span>
        {sub && <span className="block truncate text-[10.5px] leading-tight opacity-70">{sub}</span>}
      </span>
    </div>
  );
}

/** A readable left-to-right picture of the n8n workflow that will be created. */
export function FlowPreview({ config, name }: { config: AutomationConfig; name: string }) {
  const showGate = config.notifyKind !== 'none' && config.notifyUrl && config.notifyOnlyIfChanged;
  const showNotify = config.notifyKind !== 'none' && config.notifyUrl;

  return (
    <div className="rounded-xl border border-ink-200 bg-ink-50/60 p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">What n8n will build</span>
        <span className="text-[11px] text-ink-400">
          {config.steps.length + (config.scheduleMode !== 'manual' ? 2 : 1) + (showNotify ? 1 : 0) + (showGate ? 2 : 0)} nodes
        </span>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <div className="flex shrink-0 flex-col gap-1.5">
          {config.scheduleMode !== 'manual' && (
            <Chip icon={<Clock className="h-3.5 w-3.5" />} label={describeSchedule(config)} sub="Schedule Trigger" tone="gold" />
          )}
          <Chip icon={<MousePointerClick className="h-3.5 w-3.5" />} label="Run now from Jober" sub="Webhook" tone="gold" />
        </div>

        {config.steps.map((s, i) => (
          <React.Fragment key={`${s}-${i}`}>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-300" />
            <Chip icon={<Check className="h-3.5 w-3.5" />} label={ACTION_LABELS[s]} sub={`Step ${i + 1}`} />
          </React.Fragment>
        ))}

        {showGate && (
          <>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-300" />
            <Chip icon={<GitBranch className="h-3.5 w-3.5" />} label="Anything to report?" sub="IF changed > 0" tone="blue" />
          </>
        )}
        {showNotify && (
          <>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-300" />
            <Chip icon={<Bell className="h-3.5 w-3.5" />} label={`Notify ${config.notifyKind}`} sub={name.slice(0, 24)} tone="green" />
          </>
        )}
      </div>

      <p className="mt-2 text-[11px] leading-snug text-ink-400">
        Each step is one HTTP node calling Jober with your shared secret — so there are no n8n credentials to set up.
        Open the workflow in n8n any time to add your own nodes.
      </p>
    </div>
  );
}
