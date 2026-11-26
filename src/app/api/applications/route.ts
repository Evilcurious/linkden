import { NextRequest } from 'next/server';
import { listApplications, createApplication, getJob } from '@/lib/store';
import { tailorCv, generateAnswers } from '@/lib/ai/cv';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const status = req.nextUrl.searchParams.get('status') ?? 'all';
  return Response.json({ applications: listApplications({ status, limit: 300 }) });
}

/** POST = prepare (tailor CV + answers) for one or more jobs. Never submits. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const jobIds: string[] = Array.isArray(body.jobIds) ? body.jobIds : body.jobId ? [body.jobId] : [];
  if (!jobIds.length) return new Response(JSON.stringify({ error: 'jobIds required' }), { status: 400 });

  const prepared = [];
  const errors: string[] = [];
  for (const jobId of jobIds.slice(0, 12)) {
    const job = getJob(jobId);
    if (!job) { errors.push(`Unknown job ${jobId}`); continue; }
    try {
      const { cv, coverLetter } = await tailorCv({ jobId, profileId: body.profileId, instructions: body.instructions });
      const answers = await generateAnswers({ jobId, profileId: body.profileId, coverLetter, questions: body.questions });
      const app = createApplication({ jobId, profileId: cv.profileId, cvId: cv.id, coverLetter, answers, status: 'draft' });
      prepared.push({ ...app, job, cv });
    } catch (e) {
      errors.push(`${job.company}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return Response.json({ prepared, errors, applications: listApplications({ limit: 300 }) });
}
