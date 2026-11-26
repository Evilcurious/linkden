import { NextRequest } from 'next/server';
import { listProfiles, saveProfile } from '@/lib/store';
import { patchSettings } from '@/lib/secrets';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json({ profiles: listProfiles() });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const profile = saveProfile({ label: body.label, data: body.data, isActive: body.isActive ?? true });
  patchSettings({ activeProfileId: profile.id, onboarded: true });
  return Response.json({ profile });
}
