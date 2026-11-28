import { all, get, run, id as newId, now } from './db';
import { decrypt, encrypt, mask, keyStatus, type KeyStatus } from './secrets';
import type { Application, ApplicationEvent, Cv, Job, Platform, Profile, Provider } from './types';
import { EMPTY_PROFILE } from './types';

/* --------------------------------- helpers --------------------------------- */

const J = <T>(value: unknown, fallback: T): T => {
  if (typeof value !== 'string' || !value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
};

/* -------------------------------- providers -------------------------------- */

export function rowToProvider(r: Record<string, unknown>): Provider {
  const key = decrypt(r.api_key_enc as string);
  const status = keyStatus(r.api_key_enc as string);
  return {
    id: r.id as string,
    label: r.label as string,
    kind: r.kind as Provider['kind'],
    baseUrl: (r.base_url as string) || '',
    model: r.model as string,
    enabled: Boolean(r.enabled),
    isDefault: Boolean(r.is_default),
    temperature: Number(r.temperature ?? 0.4),
    apiKeySet: Boolean(key),
    apiKeyStatus: status,
    apiKeyMasked: status === 'undecryptable' ? 'stored, cannot decrypt' : mask(key),
    lastTestAt: (r.last_test_at as string) ?? null,
    lastTestOk: r.last_test_ok === null || r.last_test_ok === undefined ? null : Boolean(r.last_test_ok),
    lastTestNote: (r.last_test_note as string) ?? null,
    createdAt: r.created_at as string,
  };
}

export function listProviders(): Provider[] {
  return all('SELECT * FROM providers ORDER BY is_default DESC, created_at ASC').map(rowToProvider);
}

export function getProviderRow(pid?: string) {
  if (pid) return get('SELECT * FROM providers WHERE id = ?', pid);
  return (
    get('SELECT * FROM providers WHERE is_default = 1 AND enabled = 1') ||
    get('SELECT * FROM providers WHERE enabled = 1 ORDER BY created_at ASC')
  );
}

export function providerKey(pid: string): string {
  const row = get<{ api_key_enc: string }>('SELECT api_key_enc FROM providers WHERE id = ?', pid);
  return decrypt(row?.api_key_enc);
}

export function providerKeyStatus(pid: string): KeyStatus {
  const row = get<{ api_key_enc: string }>('SELECT api_key_enc FROM providers WHERE id = ?', pid);
  return keyStatus(row?.api_key_enc);
}

export function saveProvider(input: Partial<Provider> & { apiKey?: string }): Provider {
  const pid = input.id || newId('prov');
  const existing = get('SELECT * FROM providers WHERE id = ?', pid);
  if (input.isDefault) run('UPDATE providers SET is_default = 0');
  // Pasted keys often carry a trailing newline or spaces — strip them once, here.
  const suppliedKey = typeof input.apiKey === 'string' ? input.apiKey.trim() : '';
  const keyEnc = suppliedKey
    ? encrypt(suppliedKey)
    : ((existing?.api_key_enc as string) ?? '');
  if (existing) {
    run(
      `UPDATE providers SET label=?, kind=?, base_url=?, model=?, enabled=?, is_default=?, temperature=?, api_key_enc=? WHERE id=?`,
      input.label ?? existing.label,
      input.kind ?? existing.kind,
      input.baseUrl ?? existing.base_url,
      input.model ?? existing.model,
      input.enabled ?? existing.enabled,
      input.isDefault ?? existing.is_default,
      input.temperature ?? existing.temperature,
      keyEnc,
      pid,
    );
  } else {
    const first = get('SELECT COUNT(*) AS c FROM providers') as { c: number };
    run(
      `INSERT INTO providers (id,label,kind,base_url,model,enabled,is_default,temperature,api_key_enc)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      pid,
      input.label || input.kind || 'Provider',
      input.kind || 'openai',
      input.baseUrl || '',
      input.model || 'gpt-4o-mini',
      input.enabled ?? true,
      input.isDefault ?? first.c === 0,
      input.temperature ?? 0.4,
      keyEnc,
    );
  }
  return rowToProvider(get('SELECT * FROM providers WHERE id = ?', pid)!);
}

export function deleteProvider(pid: string) {
  run('DELETE FROM providers WHERE id = ?', pid);
  const remaining = listProviders();
  if (remaining.length && !remaining.some((p) => p.isDefault)) {
    run('UPDATE providers SET is_default = 1 WHERE id = ?', remaining[0].id);
  }
}

/* --------------------------------- profiles -------------------------------- */

export function rowToProfile(r: Record<string, unknown>): Profile {
  return {
    id: r.id as string,
    label: r.label as string,
    isActive: Boolean(r.is_active),
    data: { ...EMPTY_PROFILE, ...J<Record<string, unknown>>(r.data, {}) } as Profile['data'],
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
  };
}

export function listProfiles(): Profile[] {
  return all('SELECT * FROM profiles ORDER BY is_active DESC, created_at ASC').map(rowToProfile);
}

export function getProfile(pid?: string): Profile | undefined {
  const row = pid
    ? get('SELECT * FROM profiles WHERE id = ?', pid)
    : get('SELECT * FROM profiles WHERE is_active = 1') || get('SELECT * FROM profiles ORDER BY created_at ASC');
  return row ? rowToProfile(row) : undefined;
}

export function saveProfile(input: { id?: string; label?: string; data?: Partial<Profile['data']>; isActive?: boolean }): Profile {
  const pid = input.id || newId('prof');
  const existing = get('SELECT * FROM profiles WHERE id = ?', pid);
  if (input.isActive) run('UPDATE profiles SET is_active = 0');
  if (existing) {
    const merged = { ...J<Record<string, unknown>>(existing.data, {}), ...(input.data || {}) };
    run(
      `UPDATE profiles SET label=?, data=?, is_active=?, updated_at=datetime('now') WHERE id=?`,
      input.label ?? existing.label,
      JSON.stringify(merged),
      input.isActive ?? existing.is_active,
      pid,
    );
  } else {
    const first = get('SELECT COUNT(*) AS c FROM profiles') as { c: number };
    run(
      'INSERT INTO profiles (id,label,data,is_active) VALUES (?,?,?,?)',
      pid,
      input.label || input.data?.fullName || 'My profile',
      JSON.stringify({ ...EMPTY_PROFILE, ...(input.data || {}) }),
      input.isActive ?? first.c === 0,
    );
  }
  return rowToProfile(get('SELECT * FROM profiles WHERE id = ?', pid)!);
}

export function deleteProfile(pid: string) {
  run('DELETE FROM profiles WHERE id = ?', pid);
  const rest = listProfiles();
  if (rest.length && !rest.some((p) => p.isActive)) run('UPDATE profiles SET is_active = 1 WHERE id = ?', rest[0].id);
}

/* -------------------------------- platforms -------------------------------- */

export function rowToPlatform(r: Record<string, unknown>): Platform {
  const key = decrypt(r.api_key_enc as string);
  const status = keyStatus(r.api_key_enc as string);
  return {
    id: r.id as string,
    name: r.name as string,
    url: r.url as string,
    adapter: r.adapter as string,
    enabled: Boolean(r.enabled),
    apiKeySet: Boolean(key),
    apiKeyStatus: status,
    apiKeyMasked: status === 'undecryptable' ? 'stored, cannot decrypt' : mask(key),
    config: J<Record<string, unknown>>(r.config, {}),
    notes: (r.notes as string) ?? null,
    lastRunAt: (r.last_run_at as string) ?? null,
    lastCount: (r.last_count as number) ?? null,
    lastError: (r.last_error as string) ?? null,
    createdAt: r.created_at as string,
  };
}

export function listPlatforms(onlyEnabled = false): Platform[] {
  const rows = all(`SELECT * FROM platforms ${onlyEnabled ? 'WHERE enabled = 1' : ''} ORDER BY created_at ASC`);
  return rows.map(rowToPlatform);
}

export function platformKey(pid: string): string {
  const row = get<{ api_key_enc: string }>('SELECT api_key_enc FROM platforms WHERE id = ?', pid);
  return decrypt(row?.api_key_enc);
}

export function savePlatform(input: Partial<Platform> & { apiKey?: string }): Platform {
  const pid = input.id || newId('plat');
  const existing = get('SELECT * FROM platforms WHERE id = ?', pid);
  const keyEnc =
    input.apiKey !== undefined && input.apiKey !== '' ? encrypt(input.apiKey) : ((existing?.api_key_enc as string) ?? '');
  if (existing) {
    run(
      `UPDATE platforms SET name=?, url=?, adapter=?, enabled=?, config=?, notes=?, api_key_enc=? WHERE id=?`,
      input.name ?? existing.name,
      input.url ?? existing.url,
      input.adapter ?? existing.adapter,
      input.enabled ?? existing.enabled,
      JSON.stringify(input.config ?? J(existing.config, {})),
      input.notes ?? existing.notes,
      keyEnc,
      pid,
    );
  } else {
    run(
      'INSERT INTO platforms (id,name,url,adapter,enabled,config,notes,api_key_enc) VALUES (?,?,?,?,?,?,?,?)',
      pid,
      input.name || 'New platform',
      input.url || '',
      input.adapter || 'custom',
      input.enabled ?? true,
      JSON.stringify(input.config ?? {}),
      input.notes ?? null,
      keyEnc,
    );
  }
  return rowToPlatform(get('SELECT * FROM platforms WHERE id = ?', pid)!);
}

export function deletePlatform(pid: string) {
  run('DELETE FROM platforms WHERE id = ?', pid);
}

/* ----------------------------------- jobs ---------------------------------- */

export function rowToJob(r: Record<string, unknown>): Job {
  return {
    id: r.id as string,
    profileId: (r.profile_id as string) ?? null,
    platformId: (r.platform_id as string) ?? null,
    platformName: (r.platform_name as string) ?? null,
    externalId: (r.external_id as string) ?? null,
    title: r.title as string,
    company: r.company as string,
    companyLogo: (r.company_logo as string) ?? null,
    location: (r.location as string) ?? null,
    remote: Boolean(r.remote),
    employmentType: (r.employment_type as string) ?? null,
    salaryMin: (r.salary_min as number) ?? null,
    salaryMax: (r.salary_max as number) ?? null,
    currency: (r.currency as string) ?? null,
    salaryText: (r.salary_text as string) ?? null,
    description: (r.description as string) ?? null,
    url: r.url as string,
    applyUrl: (r.apply_url as string) ?? null,
    tags: J<string[]>(r.tags, []),
    postedAt: (r.posted_at as string) ?? null,
    discoveredAt: r.discovered_at as string,
    matchScore: (r.match_score as number) ?? null,
    matchReasons: J<string[]>(r.match_reasons, []),
    matchGaps: J<string[]>(r.match_gaps, []),
    status: r.status as Job['status'],
    notionPageId: (r.notion_page_id as string) ?? null,
    demo: Boolean(r.demo),
  };
}

export function listJobs(opts: { status?: string; q?: string; minScore?: number; limit?: number; platformId?: string } = {}): Job[] {
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.status && opts.status !== 'all') {
    where.push('status = ?');
    params.push(opts.status);
  }
  if (opts.platformId) {
    where.push('platform_id = ?');
    params.push(opts.platformId);
  }
  if (opts.minScore) {
    where.push('match_score >= ?');
    params.push(opts.minScore);
  }
  if (opts.q) {
    where.push('(title LIKE ? OR company LIKE ? OR tags LIKE ? OR location LIKE ?)');
    const like = `%${opts.q}%`;
    params.push(like, like, like, like);
  }
  const sql = `SELECT * FROM jobs ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY (match_score IS NULL), match_score DESC, discovered_at DESC LIMIT ?`;
  params.push(opts.limit ?? 200);
  return all(sql, ...params).map(rowToJob);
}

export function getJob(jid: string): Job | undefined {
  const r = get('SELECT * FROM jobs WHERE id = ?', jid);
  return r ? rowToJob(r) : undefined;
}

export function upsertJob(job: Partial<Job> & { title: string; company: string; url: string }): Job {
  const dedupe = `${job.company}::${job.title}::${job.location || ''}`.toLowerCase().replace(/\s+/g, ' ').trim();
  const existing = get('SELECT * FROM jobs WHERE dedupe_key = ?', dedupe);
  if (existing) {
    const eid = existing.id as string;
    run(
      `UPDATE jobs SET match_score=COALESCE(?, match_score),
        match_reasons=CASE WHEN ? != '[]' THEN ? ELSE match_reasons END,
        match_gaps=CASE WHEN ? != '[]' THEN ? ELSE match_gaps END,
        description=COALESCE(?, description), apply_url=COALESCE(?, apply_url)
       WHERE id=?`,
      job.matchScore ?? null,
      JSON.stringify(job.matchReasons ?? []),
      JSON.stringify(job.matchReasons ?? []),
      JSON.stringify(job.matchGaps ?? []),
      JSON.stringify(job.matchGaps ?? []),
      job.description ?? null,
      job.applyUrl ?? null,
      eid,
    );
    return rowToJob(get('SELECT * FROM jobs WHERE id = ?', eid)!);
  }
  const jid = job.id || newId('job');
  run(
    `INSERT INTO jobs (id,dedupe_key,profile_id,platform_id,platform_name,external_id,title,company,company_logo,
      location,remote,employment_type,salary_min,salary_max,currency,salary_text,description,url,apply_url,tags,
      posted_at,match_score,match_reasons,match_gaps,status,notion_page_id,raw,demo)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    jid,
    dedupe,
    job.profileId ?? null,
    job.platformId ?? null,
    job.platformName ?? null,
    job.externalId ?? null,
    job.title,
    job.company,
    job.companyLogo ?? null,
    job.location ?? null,
    job.remote ?? false,
    job.employmentType ?? null,
    job.salaryMin ?? null,
    job.salaryMax ?? null,
    job.currency ?? null,
    job.salaryText ?? null,
    job.description ?? null,
    job.url,
    job.applyUrl ?? null,
    JSON.stringify(job.tags ?? []),
    job.postedAt ?? null,
    job.matchScore ?? null,
    JSON.stringify(job.matchReasons ?? []),
    JSON.stringify(job.matchGaps ?? []),
    job.status ?? 'new',
    job.notionPageId ?? null,
    JSON.stringify((job as unknown as { raw?: unknown }).raw ?? {}),
    job.demo ?? false,
  );
  return rowToJob(get('SELECT * FROM jobs WHERE id = ?', jid)!);
}

export function updateJob(jid: string, patch: Partial<Job>) {
  const map: Record<string, unknown> = {};
  if (patch.status !== undefined) map.status = patch.status;
  if (patch.matchScore !== undefined) map.match_score = patch.matchScore;
  if (patch.matchReasons !== undefined) map.match_reasons = JSON.stringify(patch.matchReasons);
  if (patch.matchGaps !== undefined) map.match_gaps = JSON.stringify(patch.matchGaps);
  if (patch.notionPageId !== undefined) map.notion_page_id = patch.notionPageId;
  if (patch.applyUrl !== undefined) map.apply_url = patch.applyUrl;
  if (patch.description !== undefined) map.description = patch.description;
  const keys = Object.keys(map);
  if (!keys.length) return getJob(jid);
  run(`UPDATE jobs SET ${keys.map((k) => `${k}=?`).join(', ')} WHERE id=?`, ...keys.map((k) => map[k]), jid);
  return getJob(jid);
}

/* ------------------------------- applications ------------------------------ */

export function rowToApplication(r: Record<string, unknown>): Application {
  return {
    id: r.id as string,
    profileId: (r.profile_id as string) ?? null,
    jobId: r.job_id as string,
    cvId: (r.cv_id as string) ?? null,
    status: r.status as Application['status'],
    coverLetter: (r.cover_letter as string) ?? null,
    answers: J<Application['answers']>(r.answers, []),
    autofillToken: (r.autofill_token as string) ?? null,
    autofillOpens: Number(r.autofill_opens ?? 0),
    autofillFills: Number(r.autofill_fills ?? 0),
    appliedAt: (r.applied_at as string) ?? null,
    submittedVia: (r.submitted_via as string) ?? null,
    notionPageId: (r.notion_page_id as string) ?? null,
    n8nExecutionId: (r.n8n_execution_id as string) ?? null,
    browserSessionId: (r.browser_session_id as string) ?? null,
    browserLiveUrl: (r.browser_live_url as string) ?? null,
    browserScreenshot: (r.browser_screenshot as string) ?? null,
    notes: (r.notes as string) ?? null,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
  };
}

export function listApplications(opts: { status?: string; limit?: number } = {}): Application[] {
  const params: unknown[] = [];
  let sql = 'SELECT * FROM applications';
  if (opts.status && opts.status !== 'all') {
    sql += ' WHERE status = ?';
    params.push(opts.status);
  }
  sql += ' ORDER BY updated_at DESC LIMIT ?';
  params.push(opts.limit ?? 300);
  return all(sql, ...params).map((r) => {
    const app = rowToApplication(r);
    app.job = getJob(app.jobId);
    return app;
  });
}

export function getApplication(aid: string): Application | undefined {
  const r = get('SELECT * FROM applications WHERE id = ?', aid);
  if (!r) return undefined;
  const app = rowToApplication(r);
  app.job = getJob(app.jobId);
  app.cv = app.cvId ? getCv(app.cvId) : null;
  app.events = listEvents(aid);
  return app;
}

export function getApplicationByToken(token: string): Application | undefined {
  const r = get('SELECT * FROM applications WHERE autofill_token = ?', token);
  return r ? getApplication(r.id as string) : undefined;
}

export function getApplicationForJob(jobId: string): Application | undefined {
  const r = get('SELECT * FROM applications WHERE job_id = ? ORDER BY created_at DESC', jobId);
  return r ? getApplication(r.id as string) : undefined;
}

export function createApplication(input: { jobId: string; profileId?: string | null; cvId?: string | null; status?: Application['status']; coverLetter?: string; answers?: Application['answers'] }): Application {
  const existing = getApplicationForJob(input.jobId);
  if (existing) {
    updateApplication(existing.id, {
      cvId: input.cvId ?? existing.cvId,
      coverLetter: input.coverLetter ?? existing.coverLetter ?? undefined,
      answers: input.answers ?? existing.answers,
      status: input.status ?? existing.status,
    });
    return getApplication(existing.id)!;
  }
  const aid = newId('app');
  const token = newId('af').replace('af_', '') + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  run(
    `INSERT INTO applications (id,profile_id,job_id,cv_id,status,cover_letter,answers,autofill_token)
     VALUES (?,?,?,?,?,?,?,?)`,
    aid,
    input.profileId ?? null,
    input.jobId,
    input.cvId ?? null,
    input.status ?? 'draft',
    input.coverLetter ?? null,
    JSON.stringify(input.answers ?? []),
    token,
  );
  addEvent(aid, 'created', 'Application created', null, 'ai');
  return getApplication(aid)!;
}

export function updateApplication(aid: string, patch: Partial<Application>) {
  const map: Record<string, unknown> = {};
  if (patch.status !== undefined) map.status = patch.status;
  if (patch.cvId !== undefined) map.cv_id = patch.cvId;
  if (patch.coverLetter !== undefined) map.cover_letter = patch.coverLetter;
  if (patch.answers !== undefined) map.answers = JSON.stringify(patch.answers);
  if (patch.appliedAt !== undefined) map.applied_at = patch.appliedAt;
  if (patch.submittedVia !== undefined) map.submitted_via = patch.submittedVia;
  if (patch.notionPageId !== undefined) map.notion_page_id = patch.notionPageId;
  if (patch.n8nExecutionId !== undefined) map.n8n_execution_id = patch.n8nExecutionId;
  if (patch.browserSessionId !== undefined) map.browser_session_id = patch.browserSessionId;
  if (patch.browserLiveUrl !== undefined) map.browser_live_url = patch.browserLiveUrl;
  if (patch.browserScreenshot !== undefined) map.browser_screenshot = patch.browserScreenshot;
  if (patch.notes !== undefined) map.notes = patch.notes;
  if (patch.autofillOpens !== undefined) map.autofill_opens = patch.autofillOpens;
  if (patch.autofillFills !== undefined) map.autofill_fills = patch.autofillFills;
  const keys = Object.keys(map);
  if (keys.length) {
    run(`UPDATE applications SET ${keys.map((k) => `${k}=?`).join(', ')}, updated_at=datetime('now') WHERE id=?`, ...keys.map((k) => map[k]), aid);
  }
  return getApplication(aid);
}

export function addEvent(applicationId: string, type: string, title: string, detail?: string | null, source: ApplicationEvent['source'] = 'system') {
  run(
    'INSERT INTO application_events (id,application_id,type,title,detail,source) VALUES (?,?,?,?,?,?)',
    newId('evt'),
    applicationId,
    type,
    title,
    detail ?? null,
    source,
  );
}

export function listEvents(applicationId: string): ApplicationEvent[] {
  return all('SELECT * FROM application_events WHERE application_id = ? ORDER BY created_at ASC', applicationId).map((r) => ({
    id: r.id as string,
    applicationId: r.application_id as string,
    type: r.type as string,
    title: r.title as string,
    detail: (r.detail as string) ?? null,
    source: r.source as ApplicationEvent['source'],
    createdAt: r.created_at as string,
  }));
}

/* ------------------------------------ CVs ---------------------------------- */

export function rowToCv(r: Record<string, unknown>): Cv {
  return {
    id: r.id as string,
    profileId: (r.profile_id as string) ?? null,
    jobId: (r.job_id as string) ?? null,
    label: r.label as string,
    markdown: r.markdown as string,
    structured: J<Record<string, unknown>>(r.structured, {}),
    review: J<Cv['review']>(r.review, null),
    score: (r.score as number) ?? null,
    version: Number(r.version ?? 1),
    createdAt: r.created_at as string,
  };
}

export function getCv(cid: string): Cv | null {
  const r = get('SELECT * FROM cvs WHERE id = ?', cid);
  return r ? rowToCv(r) : null;
}

export function listCvs(limit = 100): Cv[] {
  return all('SELECT * FROM cvs ORDER BY created_at DESC LIMIT ?', limit).map(rowToCv);
}

export function saveCv(input: { id?: string; profileId?: string | null; jobId?: string | null; label?: string; markdown: string; structured?: Record<string, unknown>; review?: Cv['review']; score?: number | null }): Cv {
  if (input.id) {
    const prev = get('SELECT * FROM cvs WHERE id = ?', input.id);
    if (prev) {
      run(
        'UPDATE cvs SET markdown=?, structured=?, review=?, score=?, label=? WHERE id=?',
        input.markdown,
        JSON.stringify(input.structured ?? J(prev.structured, {})),
        JSON.stringify(input.review ?? J(prev.review, null)),
        input.score ?? prev.score,
        input.label ?? prev.label,
        input.id,
      );
      return rowToCv(get('SELECT * FROM cvs WHERE id = ?', input.id)!);
    }
  }
  const cid = newId('cv');
  const version = (get<{ c: number }>('SELECT COUNT(*) AS c FROM cvs WHERE job_id = ?', input.jobId ?? null)?.c ?? 0) + 1;
  run(
    'INSERT INTO cvs (id,profile_id,job_id,label,markdown,structured,review,score,version) VALUES (?,?,?,?,?,?,?,?,?)',
    cid,
    input.profileId ?? null,
    input.jobId ?? null,
    input.label || 'Tailored CV',
    input.markdown,
    JSON.stringify(input.structured ?? {}),
    JSON.stringify(input.review ?? null),
    input.score ?? null,
    version,
  );
  return rowToCv(get('SELECT * FROM cvs WHERE id = ?', cid)!);
}

/* -------------------------------- sync runs -------------------------------- */

export function startRun(kind: string): string {
  const rid = newId('run');
  run('INSERT INTO sync_runs (id,kind) VALUES (?,?)', rid, kind);
  return rid;
}

export function finishRun(rid: string, status: 'ok' | 'error', detail: string, items = 0) {
  run(
    `UPDATE sync_runs SET status=?, detail=?, items=?, finished_at=datetime('now') WHERE id=?`,
    status,
    detail,
    items,
    rid,
  );
}

export function recentRuns(limit = 10) {
  return all('SELECT * FROM sync_runs ORDER BY started_at DESC LIMIT ?', limit).map((r) => ({
    kind: r.kind as string,
    at: (r.finished_at as string) || (r.started_at as string),
    status: r.status as string,
    items: Number(r.items ?? 0),
    detail: (r.detail as string) ?? '',
  }));
}

export { now };
