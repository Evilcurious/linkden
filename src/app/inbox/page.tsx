'use client';

import React from 'react';
import Link from 'next/link';
import { Mail, RefreshCw, ExternalLink, Settings as SettingsIcon, ShieldCheck } from 'lucide-react';
import { useStore } from '@/components/Store';
import { Badge, Button, Card, EmptyState, Field, Select, Spinner, timeAgo, formatDate, Callout, SectionHead } from '@/components/ui';
import type { MailMessage } from '@/lib/types';

const TONE: Record<string, string> = {
  offer: 'green', interview: 'violet', assessment: 'violet', rejection: 'red',
  acknowledgement: 'blue', request_info: 'amber', unrelated: 'ink',
};
const LABEL: Record<string, string> = {
  offer: 'Offer', interview: 'Interview', assessment: 'Assessment', rejection: 'Rejected',
  acknowledgement: 'Received', request_info: 'Info requested', unrelated: 'Unrelated',
};

export default function InboxPage() {
  const { data, refresh, refreshApplications, toast } = useStore();
  const [messages, setMessages] = React.useState<MailMessage[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [syncing, setSyncing] = React.useState(false);
  const [days, setDays] = React.useState(14);
  const [filter, setFilter] = React.useState('all');
  const [notes, setNotes] = React.useState<string[]>([]);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/gmail/sync', { cache: 'no-store' });
      const json = await res.json();
      setMessages(json.messages ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => { void load(); }, [load]);
  React.useEffect(() => { if (data?.settings.gmailLookbackDays) setDays(data.settings.gmailLookbackDays); }, [data?.settings.gmailLookbackDays]);

  const sync = async () => {
    setSyncing(true);
    try {
      const res = await fetch('/api/gmail/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ days }) });
      const json = await res.json();
      setNotes(json.notes ?? []);
      setMessages(json.messages ?? []);
      if (json.fetched === 0 && json.notes?.[0]) toast(json.notes[0], 'error');
      else toast(`${json.relevant} job emails · ${json.updated} stages auto-updated`);
      await refresh();
      await refreshApplications();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setSyncing(false);
    }
  };

  const gmail = data?.integrations.gmail;
  const filtered = filter === 'all' ? messages : messages.filter((m) => m.classification === filter);
  const counts = messages.reduce<Record<string, number>>((acc, m) => {
    const k = m.classification ?? 'unrelated';
    acc[k] = (acc[k] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <SectionHead
          title="Employer replies"
          subtitle="Jober reads your Gmail, classifies every job-related message and moves the matching application to the right stage automatically."
          action={
            <div className="flex flex-wrap items-end gap-1.5">
              <Field label="Look back"><Select value={String(days)} onChange={(e) => setDays(Number(e.target.value))} className="w-auto"><option value="3">3 days</option><option value="7">7 days</option><option value="14">14 days</option><option value="30">30 days</option><option value="60">60 days</option></Select></Field>
              <Button variant="gold" icon={<RefreshCw className="h-4 w-4" />} loading={syncing} onClick={() => void sync()}>Check mail now</Button>
            </div>
          }
        />

        {!gmail?.connected ? (
          <EmptyState
            icon={<Mail className="h-5 w-5" />}
            title="Gmail is not connected"
            body="Connect with Google OAuth (read-only scope) or an IMAP app password. Jober only reads — it never sends, deletes or modifies your mail."
            action={<Link href="/settings?tab=gmail" className="btn-gold"><SettingsIcon className="h-4 w-4" />Connect Gmail</Link>}
          />
        ) : (
          <>
            <div className="mb-4 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {(['acknowledgement', 'assessment', 'interview', 'offer', 'rejection', 'request_info'] as const).map((k) => (
                <button key={k} onClick={() => setFilter(filter === k ? 'all' : k)} className={`rounded-xl border p-3 text-left transition ${filter === k ? 'border-gold-400 bg-gold-50' : 'border-ink-200/70 bg-white hover:border-gold-300'}`}>
                  <p className="text-[20px] font-bold leading-none tabular-nums text-ink-900">{counts[k] ?? 0}</p>
                  <p className="mt-1 text-[11.5px] text-ink-500">{LABEL[k]}</p>
                </button>
              ))}
            </div>

            <div className="mb-3 flex flex-wrap items-center gap-2 text-[12px] text-ink-500">
              <Badge tone="gold"><ShieldCheck className="h-3 w-3" />Read-only</Badge>
              <span>{gmail.address || 'Gmail'} · {gmail.mode === 'oauth' ? 'Google OAuth' : 'IMAP app password'}</span>
              <span className="text-ink-300">·</span>
              <span>{gmail.total} messages scanned, {gmail.relevant} job-related</span>
              {filter !== 'all' && <Button size="sm" variant="ghost" onClick={() => setFilter('all')}>Clear filter</Button>}
            </div>

            {notes.length > 0 && (
              <div className="mb-3 space-y-1.5">
                {notes.map((n, i) => (
                  <Callout key={i} tone={/error|failed|not |missing|incomplete/i.test(n) ? 'red' : 'ink'}>{n}</Callout>
                ))}
              </div>
            )}

            {loading ? (
              <div className="flex justify-center py-12"><Spinner className="h-5 w-5" /></div>
            ) : filtered.length === 0 ? (
              <EmptyState
                icon={<Mail className="h-5 w-5" />}
                title="No job emails tracked yet"
                body="Run “Check mail now” to scan your inbox. Jober matches senders and subjects against your applications, then updates their stage."
                action={<Button variant="gold" loading={syncing} onClick={() => void sync()}>Scan inbox</Button>}
              />
            ) : (
              <div className="space-y-2">
                {filtered.map((m) => (
                  <Card key={m.id} className="p-3.5">
                    <div className="flex flex-wrap items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={TONE[m.classification ?? 'unrelated']}>{LABEL[m.classification ?? 'unrelated']}</Badge>
                          {m.confidence != null && <span className="text-[11px] text-ink-400">{Math.round(m.confidence * 100)}% confident</span>}
                          <span className="ml-auto text-[11.5px] text-ink-400">{formatDate(m.receivedAt)} · {timeAgo(m.receivedAt)}</span>
                        </div>
                        <p className="mt-1.5 text-[14px] font-medium leading-snug text-ink-900">{m.subject || '(no subject)'}</p>
                        <p className="mt-0.5 truncate text-[12px] text-ink-500">{m.fromName ? `${m.fromName} <${m.fromAddr}>` : m.fromAddr}</p>
                        {m.snippet && <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-relaxed text-ink-600">{m.snippet}</p>}
                      </div>
                      {m.applicationId && (
                        <Link href={`/applications?focus=${m.applicationId}`} className="btn-quiet shrink-0 px-2.5 py-1.5 text-[12.5px] rounded-lg">
                          <ExternalLink className="h-3.5 w-3.5" />Application
                        </Link>
                      )}
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
