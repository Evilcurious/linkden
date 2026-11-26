'use client';

import React from 'react';
import { Send, TrendingUp, Trophy, XCircle, Briefcase, Clock, Mail, Target } from 'lucide-react';
import { Card, Meter } from './ui';
import type { Stats } from '@/lib/types';
import { STATUS_META, type ApplicationStatus } from '@/lib/types';

export function StatGrid({ stats }: { stats: Stats }) {
  const cards = [
    { label: 'Jobs discovered', value: stats.jobsFound, sub: `${stats.jobsMatched} scored · avg ${stats.avgMatch}%`, icon: Briefcase, accent: 'text-gold-700 bg-gold-50 border-gold-200' },
    { label: 'Applications sent', value: stats.applied, sub: `${stats.inProgress} in preparation`, icon: Send, accent: 'text-sky-700 bg-sky-50 border-sky-200' },
    { label: 'Interviews', value: stats.interviews, sub: `${stats.interviewRate}% of submissions`, icon: TrendingUp, accent: 'text-violet-700 bg-violet-50 border-violet-200' },
    { label: 'Offers', value: stats.offers, sub: `${stats.offerRate}% conversion`, icon: Trophy, accent: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
    { label: 'Rejections', value: stats.rejected, sub: `${stats.rejectionRate}% of submissions`, icon: XCircle, accent: 'text-red-600 bg-red-50 border-red-200' },
    { label: 'Response rate', value: `${stats.responseRate}%`, sub: `${stats.noResponse} still silent`, icon: Target, accent: 'text-gold-700 bg-gold-50 border-gold-200' },
    { label: 'Employer emails', value: stats.mailClassified, sub: `${stats.mailSynced} messages scanned`, icon: Mail, accent: 'text-ink-700 bg-ink-50 border-ink-200' },
    { label: 'Shortlisted', value: stats.shortlisted, sub: 'waiting for your go-ahead', icon: Clock, accent: 'text-amber-700 bg-amber-50 border-amber-200' },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((c) => {
        const Icon = c.icon;
        return (
          <Card key={c.label} className="p-4">
            <div className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${c.accent}`}><Icon className="h-4 w-4" /></div>
            <p className="mt-2.5 text-[26px] font-bold leading-none tabular-nums tracking-[-0.02em] text-ink-900">{c.value}</p>
            <p className="mt-1.5 text-[13px] font-medium text-ink-700">{c.label}</p>
            <p className="mt-0.5 text-[11.5px] text-ink-400">{c.sub}</p>
          </Card>
        );
      })}
    </div>
  );
}

export function FunnelChart({ stats }: { stats: Stats }) {
  const stages: ApplicationStatus[] = ['draft', 'ready', 'prefilled', 'applied', 'screening', 'assessment', 'interview', 'offer', 'rejected', 'no_response'];
  const max = Math.max(1, ...stages.map((s) => stats.byStatus[s] ?? 0));
  return (
    <Card className="p-4">
      <p className="text-[14px] font-semibold text-ink-900">Pipeline by stage</p>
      <p className="mt-0.5 text-[12px] text-ink-400">Every application you have prepared or sent.</p>
      <div className="mt-4 space-y-2.5">
        {stages.map((s) => {
          const meta = STATUS_META[s];
          const count = stats.byStatus[s] ?? 0;
          return (
            <div key={s} className="flex items-center gap-3">
              <span className="w-28 shrink-0 text-[12.5px] text-ink-600">{meta.label}</span>
              <div className="min-w-0 flex-1"><Meter value={(count / max) * 100} tone={meta.group === 'won' ? 'green' : meta.group === 'lost' ? 'red' : meta.group === 'pipeline' ? 'blue' : 'gold'} /></div>
              <span className="w-8 shrink-0 text-right text-[12.5px] font-semibold tabular-nums text-ink-800">{count}</span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

export function ActivityChart({ stats }: { stats: Stats }) {
  const data = stats.timeline;
  const max = Math.max(1, ...data.map((d) => Math.max(d.found, d.applied)));
  const w = 100;
  const h = 40;
  const path = (key: 'found' | 'applied') =>
    data.map((d, i) => `${i === 0 ? 'M' : 'L'} ${(i / Math.max(1, data.length - 1)) * w} ${h - (d[key] / max) * h}`).join(' ');
  const area = `${path('found')} L ${w} ${h} L 0 ${h} Z`;

  return (
    <Card className="p-4">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-[14px] font-semibold text-ink-900">Last 30 days</p>
          <p className="mt-0.5 text-[12px] text-ink-400">Discovery vs. submissions</p>
        </div>
        <div className="flex gap-3 text-[11.5px]">
          <span className="flex items-center gap-1.5 text-ink-500"><span className="h-2 w-2 rounded-full bg-gold-400" />Found</span>
          <span className="flex items-center gap-1.5 text-ink-500"><span className="h-2 w-2 rounded-full bg-sky-500" />Applied</span>
        </div>
      </div>
      <div className="mt-4">
        <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-32 w-full overflow-visible">
          <defs>
            <linearGradient id="goldFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#D4AF37" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#D4AF37" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {[0, 0.25, 0.5, 0.75, 1].map((f) => (
            <line key={f} x1="0" y1={h * f} x2={w} y2={h * f} stroke="#EFEFEC" strokeWidth="0.3" />
          ))}
          <path d={area} fill="url(#goldFill)" />
          <path d={path('found')} fill="none" stroke="#D4AF37" strokeWidth="0.9" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          <path d={path('applied')} fill="none" stroke="#0EA5E9" strokeWidth="0.9" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        </svg>
        <div className="mt-1 flex justify-between text-[10.5px] text-ink-400">
          <span>{data[0]?.date.slice(5)}</span>
          <span>{data[Math.floor(data.length / 2)]?.date.slice(5)}</span>
          <span>today</span>
        </div>
      </div>
    </Card>
  );
}

export function PlatformTable({ stats }: { stats: Stats }) {
  if (!stats.byPlatform.length) return null;
  const max = Math.max(...stats.byPlatform.map((p) => p.count));
  return (
    <Card className="p-4">
      <p className="text-[14px] font-semibold text-ink-900">Where your jobs come from</p>
      <p className="mt-0.5 text-[12px] text-ink-400">Listings discovered and applications sent, per platform.</p>
      <div className="mt-3 space-y-2">
        {stats.byPlatform.map((p) => (
          <div key={p.name} className="flex items-center gap-3">
            <span className="w-36 shrink-0 truncate text-[12.5px] text-ink-700" title={p.name}>{p.name}</span>
            <div className="min-w-0 flex-1"><Meter value={(p.count / max) * 100} /></div>
            <span className="w-20 shrink-0 text-right text-[11.5px] tabular-nums text-ink-500">{p.count} found</span>
            <span className="w-20 shrink-0 text-right text-[11.5px] font-medium tabular-nums text-gold-700">{p.applied} applied</span>
          </div>
        ))}
      </div>
    </Card>
  );
}
