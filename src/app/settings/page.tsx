'use client';

import React from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { User, Zap, Globe, Workflow, Database, Mail, SlidersHorizontal } from 'lucide-react';
import { useStore } from '@/components/Store';
import { Spinner, Badge } from '@/components/ui';
import { ProfileTab } from '@/components/settings/ProfileTab';
import { ProvidersTab } from '@/components/settings/ProvidersTab';
import { PlatformsTab } from '@/components/settings/PlatformsTab';
import { AutomationTab } from '@/components/settings/AutomationTab';
import { NotionTab } from '@/components/settings/NotionTab';
import { GmailTab } from '@/components/settings/GmailTab';
import { DataTab } from '@/components/settings/DataTab';

const TABS = [
  { id: 'profile', label: 'Profile', icon: User, hint: 'Your details & presets' },
  { id: 'providers', label: 'AI providers', icon: Zap, hint: 'Keys & models' },
  { id: 'platforms', label: 'Job platforms', icon: Globe, hint: 'Where to search' },
  { id: 'automation', label: 'n8n', icon: Workflow, hint: 'Automation bridge' },
  { id: 'notion', label: 'Notion', icon: Database, hint: 'Job database' },
  { id: 'gmail', label: 'Gmail', icon: Mail, hint: 'Reply tracking' },
  { id: 'data', label: 'Behaviour & data', icon: SlidersHorizontal, hint: 'Safety, backups' },
] as const;

type TabId = (typeof TABS)[number]['id'];

function SettingsView() {
  const { data, loading } = useStore();
  const params = useSearchParams();
  const router = useRouter();
  const [tab, setTab] = React.useState<TabId>('profile');

  React.useEffect(() => {
    const t = params.get('tab') as TabId | null;
    if (t && TABS.some((x) => x.id === t)) setTab(t);
  }, [params]);

  const select = (id: TabId) => {
    setTab(id);
    router.replace(`/settings?tab=${id}`, { scroll: false });
  };

  if (loading || !data) return <div className="flex h-full items-center justify-center"><Spinner className="h-5 w-5" /></div>;

  const statusFor = (id: TabId) => {
    switch (id) {
      case 'profile': return data.activeProfile ? `${data.profiles.length} preset${data.profiles.length > 1 ? 's' : ''}` : 'not set';
      case 'providers': return data.aiReady ? `${data.providers.filter((p) => p.enabled).length} active` : 'none';
      case 'platforms': return `${data.platforms.filter((p) => p.enabled).length} enabled`;
      case 'automation': return data.integrations.n8n.ready ? 'ready' : 'off';
      case 'notion': return data.integrations.notion.ready ? 'ready' : 'off';
      case 'gmail': return data.integrations.gmail.connected ? 'connected' : 'off';
      default: return '';
    }
  };

  const readyFor = (id: TabId) => {
    switch (id) {
      case 'profile': return Boolean(data.activeProfile?.data.fullName);
      case 'providers': return data.aiReady;
      case 'platforms': return data.platforms.some((p) => p.enabled);
      case 'automation': return data.integrations.n8n.ready;
      case 'notion': return data.integrations.notion.ready;
      case 'gmail': return data.integrations.gmail.connected;
      default: return true;
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <div className="mb-5">
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink-900">Settings</h1>
          <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-ink-500">
            Set up your profile once, plug in the AI provider you already use, list the job boards you care about, and connect n8n, Notion and Gmail. Everything is stored on your own server.
          </p>
        </div>

        <div className="grid gap-5 lg:grid-cols-[210px_1fr]">
          <nav className="lg:sticky lg:top-0 lg:self-start">
            <div className="flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
              {TABS.map((t) => {
                const Icon = t.icon;
                const active = tab === t.id;
                const ready = readyFor(t.id);
                return (
                  <button
                    key={t.id}
                    onClick={() => select(t.id)}
                    className={`group flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition lg:w-full ${active ? 'border border-gold-300 bg-gold-50 shadow-card' : 'border border-transparent hover:bg-ink-50'}`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-gold-700' : 'text-ink-400'}`} />
                    <span className="min-w-0 flex-1">
                      <span className={`block whitespace-nowrap text-[13px] font-medium ${active ? 'text-gold-900' : 'text-ink-700'}`}>{t.label}</span>
                      <span className="hidden text-[11px] text-ink-400 lg:block">{t.hint}</span>
                    </span>
                    <span className={`hidden h-1.5 w-1.5 shrink-0 rounded-full lg:block ${ready ? 'bg-emerald-500' : 'bg-ink-300'}`} />
                  </button>
                );
              })}
            </div>
            <div className="mt-3 hidden rounded-xl border border-ink-200/70 bg-ink-50/50 p-3 lg:block">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">Setup status</p>
              <div className="mt-2 space-y-1">
                {TABS.slice(0, 6).map((t) => (
                  <div key={t.id} className="flex items-center justify-between gap-2 text-[11.5px]">
                    <span className="truncate text-ink-500">{t.label}</span>
                    <span className={readyFor(t.id) ? 'text-emerald-700' : 'text-ink-400'}>{statusFor(t.id)}</span>
                  </div>
                ))}
              </div>
            </div>
          </nav>

          <div className="min-w-0">
            {tab === 'profile' && <ProfileTab />}
            {tab === 'providers' && <ProvidersTab />}
            {tab === 'platforms' && <PlatformsTab />}
            {tab === 'automation' && <AutomationTab />}
            {tab === 'notion' && <NotionTab />}
            {tab === 'gmail' && <GmailTab />}
            {tab === 'data' && <DataTab />}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex h-full items-center justify-center">
          <Spinner className="h-5 w-5" />
        </div>
      }
    >
      <SettingsView />
    </React.Suspense>
  );
}
