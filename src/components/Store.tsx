'use client';

import React from 'react';
import type { Job, Platform, Profile, Provider, Stats, Application, CvReview, MailMessage } from '@/lib/types';
import type { Settings } from '@/lib/secrets';

export type PublicSettings = Omit<Settings, 'notionToken' | 'gmailClientSecret' | 'gmailRefreshToken' | 'gmailImapPassword' | 'n8nApiKey'> & {
  notionTokenSet: boolean;
  gmailClientSecretSet: boolean;
  gmailRefreshTokenSet: boolean;
  gmailImapPasswordSet: boolean;
  n8nCallbackSecretSet: boolean;
  n8nApiKeySet: boolean;
  n8nApiKeyMasked: string;
};

export type Bootstrap = {
  settings: PublicSettings;
  profiles: Profile[];
  activeProfile: Profile | null;
  providers: Provider[];
  platforms: Platform[];
  stats: Stats;
  integrations: {
    n8n: { enabled: boolean; baseUrl: string; webhooks: Record<string, boolean>; ready: boolean };
    notion: { enabled: boolean; hasToken: boolean; databaseId: string; parentPageId: string; autoSync: boolean; ready: boolean };
    gmail: { enabled: boolean; mode: string; address: string; connected: boolean; hasClient: boolean; autoSync: boolean; lookbackDays: number; total: number; relevant: number };
  };
  aiReady: boolean;
  catalog: {
    providers: { kind: string; label: string; family: string; baseUrl: string; models: string[]; defaultModel: string; keyUrl: string; keyPrefix?: string; needsKey: boolean; note: string; group: 'popular' | 'hosted' | 'local' | 'gateway'; fetchModels?: boolean; docsUrl?: string }[];
    providerGroups: { id: string; label: string }[];
    adapters: { id: string; label: string; needsKey: boolean; keyHint?: string; description: string }[];
    defaultPlatforms: { name: string; url: string; adapter: string; notes: string; enabled: boolean }[];
  };
  counts: { jobs: number; applications: number };
};

type Ctx = {
  data: Bootstrap | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  patch: (partial: Partial<Bootstrap>) => void;
  jobs: Job[];
  jobsLoading: boolean;
  refreshJobs: (params?: Record<string, string>) => Promise<Job[]>;
  applications: Application[];
  refreshApplications: () => Promise<Application[]>;
  toast: (message: string, tone?: 'ok' | 'error') => void;
};

const StoreContext = React.createContext<Ctx | null>(null);

export function useStore(): Ctx {
  const ctx = React.useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}

export type Toast = { id: number; message: string; tone: 'ok' | 'error' };

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = React.useState<Bootstrap | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [jobs, setJobs] = React.useState<Job[]>([]);
  const [jobsLoading, setJobsLoading] = React.useState(false);
  const [applications, setApplications] = React.useState<Application[]>([]);
  const [toasts, setToasts] = React.useState<Toast[]>([]);

  const toast = React.useCallback((message: string, tone: 'ok' | 'error' = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const refresh = React.useCallback(async () => {
    try {
      const res = await fetch('/api/bootstrap', { cache: 'no-store' });
      if (!res.ok) throw new Error(`Bootstrap failed (${res.status})`);
      const json = (await res.json()) as Bootstrap;
      setData(json);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshJobs = React.useCallback(async (params?: Record<string, string>) => {
    setJobsLoading(true);
    try {
      const qs = new URLSearchParams(params ?? {}).toString();
      const res = await fetch(`/api/jobs${qs ? `?${qs}` : ''}`, { cache: 'no-store' });
      const json = await res.json();
      setJobs(json.jobs ?? []);
      return json.jobs ?? [];
    } finally {
      setJobsLoading(false);
    }
  }, []);

  const refreshApplications = React.useCallback(async () => {
    const res = await fetch('/api/applications', { cache: 'no-store' });
    const json = await res.json();
    setApplications(json.applications ?? []);
    return json.applications ?? [];
  }, []);

  const patch = React.useCallback((partial: Partial<Bootstrap>) => {
    setData((d) => (d ? { ...d, ...partial } : d));
  }, []);

  React.useEffect(() => {
    void refresh();
    void refreshJobs();
    void refreshApplications();
  }, [refresh, refreshJobs, refreshApplications]);

  const value: Ctx = { data, loading, error, refresh, patch, jobs, jobsLoading, refreshJobs, applications, refreshApplications, toast };

  return (
    <StoreContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-5 left-1/2 z-[60] flex w-full max-w-sm -translate-x-1/2 flex-col gap-2 px-4">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`animate-fade-up pointer-events-auto rounded-xl border px-4 py-2.5 text-[13px] shadow-lift ${
              t.tone === 'error' ? 'border-red-200 bg-red-50 text-red-800' : 'border-gold-200 bg-white text-ink-800'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </StoreContext.Provider>
  );
}

export type { Job, Platform, Profile, Provider, Stats, Application, CvReview, MailMessage };
