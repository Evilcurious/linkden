'use client';

import React from 'react';
import Link from 'next/link';
import { RefreshCw, Search, Mail, Database, Sparkles, ArrowRight, CheckCircle2, AlertCircle } from 'lucide-react';
import { useStore } from '@/components/Store';
import { StatGrid, FunnelChart, ActivityChart, PlatformTable } from '@/components/StatCards';
import { Button, Card, Badge, SectionHead, EmptyState, Spinner, timeAgo, Callout } from '@/components/ui';
import { STATUS_META, type ApplicationStatus } from '@/lib/types';

export default function DashboardPage() {
  const { data, loading, refresh, applications, refreshApplications, toast } = useStore();
  const [running, setRunning] = React.useState<string | null>(null);

  const runAction = async (kind: 'search' | 'gmail' | 'notion') => {
    setRunning(kind);
    try {
      if (kind === 'search') {
        const res = await fetch('/api/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
        const json = await res.json();
        const ok = (json.outcomes ?? []).filter((o: { ok: boolean }) => o.ok).length;
        toast(`${ok}/${(json.outcomes ?? []).length} platforms responded · ${json.scoring?.scored ?? 0} jobs scored`);
      } else if (kind === 'gmail') {
        const res = await fetch('/api/gmail/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
        const json = await res.json();
        if (json.notes?.[0] && json.fetched === 0) toast(json.notes[0], 'error');
        else toast(`${json.relevant} job emails · ${json.updated} stages updated`);
      } else {
        const res = await fetch('/api/notion/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ direction: 'both' }) });
        const json = await res.json();
        toast(json.push?.note ?? json.error ?? 'Notion sync finished');
      }
      await refresh();
      await refreshApplications();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setRunning(null);
    }
  };

  if (loading || !data) {
    return <div className="flex h-full items-center justify-center"><Spinner className="h-5 w-5" /></div>;
  }

  const stats = data.stats;
  const recent = applications.slice(0, 8);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <SectionHead
          title="Your job hunt at a glance"
          subtitle="Everything Jober has found, prepared, sent and heard back about — updated automatically from Gmail and Notion."
          action={
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="gold" icon={<Search className="h-3.5 w-3.5" />} loading={running === 'search'} onClick={() => void runAction('search')}>Find jobs</Button>
              <Button size="sm" icon={<Mail className="h-3.5 w-3.5" />} loading={running === 'gmail'} onClick={() => void runAction('gmail')}>Check mail</Button>
              <Button size="sm" icon={<Database className="h-3.5 w-3.5" />} loading={running === 'notion'} onClick={() => void runAction('notion')}>Sync Notion</Button>
              <Button size="sm" variant="ghost" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={() => void refresh()}>Refresh</Button>
            </div>
          }
        />

        {stats.jobsFound === 0 && (
          <div className="mb-5">
            <EmptyState
              icon={<Sparkles className="h-5 w-5" />}
              title="Nothing here yet"
              body="Load the sample workspace to explore every screen, or connect a provider and run your first real search."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button
                    variant="gold"
                    onClick={async () => {
                      setRunning('seed');
                      const res = await fetch('/api/seed', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
                      const json = await res.json();
                      toast(json.note ?? 'Sample workspace loaded');
                      await refresh();
                      await refreshApplications();
                      setRunning(null);
                    }}
                    loading={running === 'seed'}
                  >
                    Load sample workspace
                  </Button>
                  <Link href="/settings" className="btn-quiet">Set up my profile</Link>
                </div>
              }
            />
          </div>
        )}

        <StatGrid stats={stats} />

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <ActivityChart stats={stats} />
          <FunnelChart stats={stats} />
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <Card className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[14px] font-semibold text-ink-900">Recent applications</p>
                <p className="mt-0.5 text-[12px] text-ink-400">Latest movement in your pipeline.</p>
              </div>
              <Link href="/applications" className="text-[12px] link">View all</Link>
            </div>
            {recent.length === 0 ? (
              <p className="py-6 text-center text-[13px] text-ink-400">No applications yet — ask Jober to apply to your best matches.</p>
            ) : (
              <div className="mt-3 divide-y divide-ink-200/60">
                {recent.map((a) => {
                  const meta = STATUS_META[a.status as ApplicationStatus];
                  return (
                    <Link key={a.id} href={`/applications?focus=${a.id}`} className="flex items-center gap-3 py-2.5 transition hover:bg-ink-50/60">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-ink-800">{a.job?.title ?? 'Application'}</span>
                        <span className="block truncate text-[11.5px] text-ink-400">{a.job?.company} · {a.job?.platformName}</span>
                      </span>
                      {a.job?.matchScore != null && <span className="shrink-0 text-[11.5px] tabular-nums text-ink-400">{a.job.matchScore}%</span>}
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                      <span className="hidden w-16 shrink-0 text-right text-[11px] text-ink-400 sm:block">{timeAgo(a.updatedAt)}</span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-300" />
                    </Link>
                  );
                })}
              </div>
            )}
          </Card>

          <div className="space-y-4">
            <PlatformTable stats={stats} />
            <Card className="p-4">
              <p className="text-[14px] font-semibold text-ink-900">Automation log</p>
              <p className="mt-0.5 text-[12px] text-ink-400">Search, Gmail and Notion runs.</p>
              {stats.lastSync.length === 0 ? (
                <p className="py-5 text-center text-[12.5px] text-ink-400">No runs yet.</p>
              ) : (
                <div className="mt-3 space-y-2">
                  {stats.lastSync.map((r, i) => (
                    <div key={i} className="flex items-start gap-2">
                      {r.status === 'ok' ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" /> : r.status === 'running' ? <Spinner className="mt-0.5 h-3.5 w-3.5" /> : <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-500" />}
                      <span className="min-w-0 flex-1">
                        <span className="block text-[12.5px] font-medium text-ink-700">{r.kind}</span>
                        <span className="block truncate text-[11px] text-ink-400" title={r.detail}>{r.detail || '—'}</span>
                      </span>
                      <span className="shrink-0 text-[11px] text-ink-400">{timeAgo(r.at)}</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>

        {!data.integrations.gmail.connected && (
          <div className="mt-4">
            <Callout tone="gold" title="Auto-update your pipeline from Gmail">
              Connect Gmail in <Link href="/settings?tab=gmail" className="link">Settings → Gmail</Link> and Jober will read employer replies, classify them as interview / assessment / offer / rejection, and move your applications automatically.
            </Callout>
          </div>
        )}
      </div>
    </div>
  );
}
