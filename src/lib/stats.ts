import { all, get } from './db';
import { APPLICATION_STATUSES, type Stats } from './types';
import { recentRuns } from './store';

export function buildStats(): Stats {
  const jobAgg = get<{ total: number; matched: number; shortlisted: number; avg: number }>(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN match_score IS NOT NULL THEN 1 ELSE 0 END) AS matched,
            SUM(CASE WHEN status = 'shortlisted' THEN 1 ELSE 0 END) AS shortlisted,
            AVG(match_score) AS avg
     FROM jobs`,
  );

  const statusRows = all<{ status: string; c: number }>('SELECT status, COUNT(*) AS c FROM applications GROUP BY status');
  const byStatus: Record<string, number> = {};
  for (const s of APPLICATION_STATUSES) byStatus[s] = 0;
  let applications = 0;
  for (const r of statusRows) {
    byStatus[r.status] = Number(r.c);
    applications += Number(r.c);
  }

  const submitted =
    (byStatus.applied ?? 0) + (byStatus.screening ?? 0) + (byStatus.assessment ?? 0) +
    (byStatus.interview ?? 0) + (byStatus.offer ?? 0) + (byStatus.rejected ?? 0) +
    (byStatus.no_response ?? 0) + (byStatus.withdrawn ?? 0);
  const responded = (byStatus.screening ?? 0) + (byStatus.assessment ?? 0) + (byStatus.interview ?? 0) + (byStatus.offer ?? 0) + (byStatus.rejected ?? 0);
  const interviews = (byStatus.interview ?? 0) + (byStatus.offer ?? 0);
  const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : 0);

  const byPlatform = all<{ name: string; count: number; applied: number }>(
    `SELECT COALESCE(j.platform_name, 'Unknown') AS name,
            COUNT(DISTINCT j.id) AS count,
            SUM(CASE WHEN a.status IN ('applied','screening','assessment','interview','offer','rejected','no_response') THEN 1 ELSE 0 END) AS applied
     FROM jobs j LEFT JOIN applications a ON a.job_id = j.id
     GROUP BY COALESCE(j.platform_name, 'Unknown')
     ORDER BY count DESC LIMIT 12`,
  ).map((r) => ({ name: r.name, count: Number(r.count), applied: Number(r.applied ?? 0) }));

  const foundRows = all<{ d: string; c: number }>(
    `SELECT substr(discovered_at, 1, 10) AS d, COUNT(*) AS c FROM jobs
     WHERE discovered_at >= datetime('now', '-29 days') GROUP BY d`,
  );
  const appliedRows = all<{ d: string; c: number }>(
    `SELECT substr(applied_at, 1, 10) AS d, COUNT(*) AS c FROM applications
     WHERE applied_at IS NOT NULL AND applied_at >= datetime('now', '-29 days') GROUP BY d`,
  );
  const timeline: Stats['timeline'] = [];
  for (let i = 29; i >= 0; i--) {
    const date = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    timeline.push({
      date,
      found: Number(foundRows.find((r) => r.d === date)?.c ?? 0),
      applied: Number(appliedRows.find((r) => r.d === date)?.c ?? 0),
    });
  }

  const mail = get<{ total: number; relevant: number }>(
    `SELECT COUNT(*) AS total, SUM(CASE WHEN classification IS NOT NULL AND classification != 'unrelated' THEN 1 ELSE 0 END) AS relevant FROM mail_messages`,
  );

  return {
    jobsFound: Number(jobAgg?.total ?? 0),
    jobsMatched: Number(jobAgg?.matched ?? 0),
    shortlisted: Number(jobAgg?.shortlisted ?? 0),
    applications,
    applied: submitted,
    inProgress: (byStatus.draft ?? 0) + (byStatus.ready ?? 0) + (byStatus.prefilled ?? 0),
    interviews,
    offers: byStatus.offer ?? 0,
    rejected: byStatus.rejected ?? 0,
    noResponse: byStatus.no_response ?? 0,
    responseRate: pct(responded, submitted),
    interviewRate: pct(interviews, submitted),
    offerRate: pct(byStatus.offer ?? 0, submitted),
    rejectionRate: pct(byStatus.rejected ?? 0, submitted),
    avgMatch: Math.round(Number(jobAgg?.avg ?? 0)),
    byStatus,
    byPlatform,
    timeline,
    mailSynced: Number(mail?.total ?? 0),
    mailClassified: Number(mail?.relevant ?? 0),
    lastSync: recentRuns(6),
  };
}
