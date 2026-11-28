'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import clsx from 'clsx';
import {
  MessageSquare, LayoutDashboard, Briefcase, Send, Mail, Settings as SettingsIcon,
  Plus, Menu, X, Sparkles, ChevronRight, Trash2, Zap, Database, CircleUser,
} from 'lucide-react';
import { useStore } from './Store';
import { Badge, Dot, IconButton, Spinner } from './ui';

const NAV = [
  { href: '/', label: 'Chat', icon: MessageSquare, hint: 'Ask Jober to find & apply' },
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, hint: 'Applications, replies, rates' },
  { href: '/jobs', label: 'Jobs', icon: Briefcase, hint: 'Discovered & ranked' },
  { href: '/applications', label: 'Applications', icon: Send, hint: 'CVs, prefills, stages' },
  { href: '/inbox', label: 'Inbox', icon: Mail, hint: 'Employer replies from Gmail' },
  { href: '/automations', label: 'Automations', icon: Zap, hint: 'Build n8n workflows' },
  { href: '/settings', label: 'Settings', icon: SettingsIcon, hint: 'Profile, providers, platforms' },
];

type Conversation = { id: string; title: string; updatedAt: string };

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { data, loading, refresh } = useStore();
  const [open, setOpen] = React.useState(false);
  const [conversations, setConversations] = React.useState<Conversation[]>([]);

  const bare = pathname.startsWith('/apply/') || pathname.startsWith('/cv/');

  const loadConversations = React.useCallback(async () => {
    try {
      const res = await fetch('/api/chat', { cache: 'no-store' });
      const json = await res.json();
      setConversations(json.conversations ?? []);
    } catch { /* ignore */ }
  }, []);

  React.useEffect(() => {
    if (!bare) void loadConversations();
  }, [bare, loadConversations, pathname]);

  React.useEffect(() => { setOpen(false); }, [pathname]);

  if (bare) return <>{children}</>;

  const activeProfile = data?.activeProfile;
  const stats = data?.stats;

  const sidebar = (
    <div className="flex h-full flex-col bg-[#FBFAF6]">
      {/* brand */}
      <div className="flex items-center gap-2.5 px-4 pb-3 pt-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-gold-sheen shadow-[0_2px_8px_-2px_rgba(184,145,42,.5)]">
          <span className="text-[15px] font-bold leading-none text-white">J</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold leading-none tracking-[-0.01em] text-ink-900">Jober</p>
          <p className="mt-0.5 text-[10.5px] uppercase tracking-[0.11em] text-gold-700">AI job automation</p>
        </div>
        <IconButton label="Close menu" className="lg:hidden" onClick={() => setOpen(false)}><X className="h-4 w-4" /></IconButton>
      </div>

      <div className="px-3">
        <Link
          href="/"
          onClick={() => { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('jober:new-chat')); }}
          className="btn-gold w-full justify-between"
        >
          <span className="flex items-center gap-2"><Plus className="h-4 w-4" />New job hunt</span>
          <Sparkles className="h-3.5 w-3.5 opacity-80" />
        </Link>
      </div>

      {/* nav */}
      <nav className="mt-4 space-y-0.5 px-2">
        {NAV.map((item) => {
          const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={clsx(
                'group relative flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13.5px] transition',
                active ? 'bg-white font-medium text-ink-900 shadow-card' : 'text-ink-600 hover:bg-white/70 hover:text-ink-900',
              )}
            >
              {active && <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r bg-gold-sheen" />}
              <Icon className={clsx('h-4 w-4 shrink-0', active ? 'text-gold-600' : 'text-ink-400 group-hover:text-gold-600')} />
              <span className="flex-1 truncate">{item.label}</span>
              {item.href === '/jobs' && stats ? <span className="text-[11px] tabular-nums text-ink-400">{stats.jobsFound}</span> : null}
              {item.href === '/applications' && stats ? <span className="text-[11px] tabular-nums text-ink-400">{stats.applications}</span> : null}
              {item.href === '/inbox' && data?.integrations.gmail.relevant ? (
                <span className="rounded-full bg-gold-100 px-1.5 text-[10.5px] font-semibold text-gold-800">{data.integrations.gmail.relevant}</span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      {/* conversations */}
      <div className="mt-5 min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        <p className="section-title px-3 pb-1.5">Recent chats</p>
        {conversations.length === 0 ? (
          <p className="px-3 py-2 text-[12px] leading-relaxed text-ink-400">Your job hunts will appear here.</p>
        ) : (
          <div className="space-y-0.5">
            {conversations.map((c) => (
              <div key={c.id} className="group flex items-center gap-1 rounded-lg px-1 hover:bg-white">
                <Link
                  href={`/?c=${c.id}`}
                  className="min-w-0 flex-1 truncate px-2 py-1.5 text-[12.5px] text-ink-600 hover:text-ink-900"
                  title={c.title}
                >
                  {c.title}
                </Link>
                <button
                  onClick={async (e) => {
                    e.preventDefault();
                    await fetch(`/api/chat?conversationId=${c.id}`, { method: 'DELETE' });
                    void loadConversations();
                    if (pathname === '/' && window.location.search.includes(c.id)) router.push('/');
                  }}
                  className="hidden h-6 w-6 shrink-0 items-center justify-center rounded text-ink-400 hover:bg-red-50 hover:text-red-600 group-hover:flex"
                  title="Delete chat"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* integration status */}
      <div className="border-t border-ink-200/70 px-3 py-3">
        <div className="mb-2 flex flex-wrap gap-1.5">
          <Badge tone={data?.aiReady ? 'gold' : 'ink'}><Dot ok={data?.aiReady} />AI</Badge>
          <Badge tone={data?.integrations.n8n.ready ? 'gold' : 'ink'}><Zap className="h-3 w-3" />n8n</Badge>
          <Badge tone={data?.integrations.notion.ready ? 'gold' : 'ink'}><Database className="h-3 w-3" />Notion</Badge>
          <Badge tone={data?.integrations.gmail.connected ? 'gold' : 'ink'}><Mail className="h-3 w-3" />Gmail</Badge>
        </div>
        <Link href="/settings" className="flex items-center gap-2.5 rounded-xl border border-ink-200/70 bg-white px-2.5 py-2 transition hover:border-gold-300">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gold-50 text-gold-700">
            <CircleUser className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12.5px] font-medium text-ink-800">{activeProfile?.data.fullName || activeProfile?.label || 'No profile yet'}</span>
            <span className="block truncate text-[11px] text-ink-400">{activeProfile?.data.headline || 'Add your details in Settings'}</span>
          </span>
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-300" />
        </Link>
      </div>
    </div>
  );

  return (
    <div className="flex h-[100dvh] overflow-hidden bg-white">
      <aside className="hidden w-[268px] shrink-0 border-r border-ink-200/70 lg:block">{sidebar}</aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink-900/25 backdrop-blur-[2px]" onClick={() => setOpen(false)} />
          <aside className="absolute left-0 top-0 h-full w-[280px] border-r border-ink-200 shadow-lift">{sidebar}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-ink-200/70 bg-white/90 px-4 backdrop-blur">
          <IconButton label="Open menu" className="lg:hidden" onClick={() => setOpen(true)}><Menu className="h-4.5 w-4.5" /></IconButton>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-medium text-ink-800">
              {NAV.find((n) => (n.href === '/' ? pathname === '/' : pathname.startsWith(n.href)))?.label ?? 'Jober'}
            </p>
            <p className="hidden truncate text-[11.5px] text-ink-400 sm:block">
              {NAV.find((n) => (n.href === '/' ? pathname === '/' : pathname.startsWith(n.href)))?.hint}
            </p>
          </div>
          {loading && <Spinner />}
          {data?.settings.demoMode && <Badge tone="amber">Demo data</Badge>}
          {!loading && !data?.aiReady && (
            <Link href="/settings?tab=providers" className="chip border-gold-300 bg-gold-50 text-gold-800 hover:bg-gold-100">
              <Sparkles className="h-3 w-3" />Add AI key
            </Link>
          )}
          <button onClick={() => void refresh()} className="chip border-ink-200 bg-white text-ink-500 hover:border-gold-300 hover:text-gold-700" title="Refresh workspace">
            {stats ? `${stats.applied} applied · ${stats.interviews} interviews` : 'Refresh'}
          </button>
        </header>
        <main className="min-h-0 flex-1 overflow-hidden">{children}</main>
      </div>
    </div>
  );
}
