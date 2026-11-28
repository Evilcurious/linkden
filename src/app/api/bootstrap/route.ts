import { listProfiles, listProviders, listPlatforms, listJobs, listApplications, getProfile } from '@/lib/store';
import { publicSettings } from '@/lib/secrets';
import { buildStats } from '@/lib/stats';
import { n8nStatus } from '@/lib/n8n';
import { notionStatus } from '@/lib/notion';
import { gmailStatus } from '@/lib/gmail';
import { hasProvider } from '@/lib/ai/client';
import { PROVIDER_CATALOG, PROVIDER_GROUPS } from '@/lib/ai/catalog';
import { ADAPTERS, DEFAULT_PLATFORMS } from '@/lib/jobs/adapters';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const profiles = listProfiles();
  return Response.json({
    settings: publicSettings(),
    profiles,
    activeProfile: getProfile() ?? null,
    providers: listProviders(),
    platforms: listPlatforms(),
    stats: buildStats(),
    integrations: { n8n: n8nStatus(), notion: notionStatus(), gmail: gmailStatus() },
    aiReady: hasProvider(),
    catalog: {
      providers: PROVIDER_CATALOG,
      providerGroups: PROVIDER_GROUPS,
      adapters: Object.values(ADAPTERS).map(({ id, label, needsKey, keyHint, description }) => ({ id, label, needsKey, keyHint, description })),
      defaultPlatforms: DEFAULT_PLATFORMS,
    },
    counts: { jobs: listJobs({ limit: 2000 }).length, applications: listApplications({ limit: 2000 }).length },
  });
}
