import { NextRequest } from 'next/server';
import { getApplication, updateApplication, addEvent, updateJob, getProfile } from '@/lib/store';
import { STATUS_META, type ApplicationStatus } from '@/lib/types';
import { buildPayload } from '@/lib/autofill';
import { baseUrlFrom } from '@/lib/agent/tools';
import { dispatch } from '@/lib/n8n';
import { getSettings } from '@/lib/secrets';
import { syncJobsToNotion } from '@/lib/notion';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const app = getApplication(id);
  if (!app) return new Response('Not found', { status: 404 });
  const profile = getProfile(app.profileId ?? undefined);
  const payload = app.job ? buildPayload(app, app.job, profile?.data, baseUrlFrom(req)) : null;
  return Response.json({ application: app, payload });
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const app = getApplication(id);
  if (!app) return new Response('Not found', { status: 404 });

  if (body.status && !(body.status in STATUS_META)) {
    return new Response(JSON.stringify({ error: `Unknown status ${body.status}` }), { status: 400 });
  }

  const patch: Record<string, unknown> = {};
  if (body.status) patch.status = body.status;
  if (body.answers) patch.answers = body.answers;
  if (body.coverLetter !== undefined) patch.coverLetter = body.coverLetter;
  if (body.notes !== undefined) patch.notes = body.notes;

  const action = String(body.action ?? '');
  const settings = getSettings();
  const baseUrl = baseUrlFrom(req);
  let automationNote = '';

  if (action === 'approve') {
    patch.status = 'ready';
    addEvent(id, 'approved', 'Candidate approved the CV', body.note ?? null, 'user');
    if (settings.n8nEnabled && settings.n8nApplyWebhook && body.triggerAutomation !== false) {
      const res = await dispatch('application.apply', {
        applicationId: id,
        jobId: app.jobId,
        applyUrl: app.job?.applyUrl || app.job?.url,
        callbackUrl: `${baseUrl}/api/n8n/callback`,
        payloadUrl: `${baseUrl}/api/autofill/${app.autofillToken}/payload`,
        profile: getProfile(app.profileId ?? undefined)?.data ?? null,
        answers: body.answers ?? app.answers,
        coverLetter: body.coverLetter ?? app.coverLetter,
        cvMarkdown: app.cv?.markdown ?? '',
      });
      automationNote = res.note;
      if (res.sent) {
        patch.status = 'prefilled';
        addEvent(id, 'n8n', 'Prefill workflow triggered', res.note, 'n8n');
      }
    }
  } else if (action === 'applied' || body.status === 'applied') {
    patch.status = 'applied';
    patch.appliedAt = new Date().toISOString();
    patch.submittedVia = body.submittedVia ?? 'manual';
    addEvent(id, 'submitted', 'Application submitted', `via ${patch.submittedVia}`, 'user');
    updateJob(app.jobId, { status: 'applied' });
  } else if (body.status) {
    addEvent(id, 'status', `Stage → ${STATUS_META[body.status as ApplicationStatus].label}`, body.note ?? null, 'user');
    if (body.status === 'rejected') updateJob(app.jobId, { status: 'closed' });
  }

  updateApplication(id, patch);
  if (settings.notionEnabled && settings.notionAutoSync && (action === 'approve' || action === 'applied' || body.status)) {
    void syncJobsToNotion({ limit: 25 }).catch(() => {});
  }
  const updated = getApplication(id)!;
  return Response.json({
    application: updated,
    automationNote,
    reviewUrl: updated.autofillToken ? `${baseUrl}/apply/${updated.autofillToken}` : null,
  });
}
