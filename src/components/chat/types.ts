import type { CvReview, Stats } from '@/lib/types';

export type JobCardData = {
  id: string;
  title: string;
  company: string;
  location: string | null;
  remote: boolean;
  salary: string | null;
  matchScore: number | null;
  reasons: string[];
  gaps: string[];
  platform: string | null;
  url: string;
  status: string;
  postedAt: string | null;
  demo?: boolean;
};

export type CvReviewData = {
  kind: 'cv-review';
  applicationId: string;
  jobId: string;
  cvId: string;
  jobTitle: string;
  company: string;
  score: number;
  review: CvReview | null;
  markdown: string;
  coverLetter: string;
};

export type ApplyLinkData = { applicationId: string; jobTitle: string; company: string; url: string; token: string };

export type MailCardData = {
  subject: string | null;
  from: string | null;
  receivedAt: string | null;
  classification: string | null;
  label?: string;
  confidence?: number | null;
  company: string | null;
  role?: string | null;
  applicationStatus: string | null;
};

export type Artifact =
  | { kind: 'jobs'; jobs: JobCardData[] }
  | CvReviewData
  | { kind: 'apply-links'; links: ApplyLinkData[] }
  | { kind: 'stats'; stats: Stats }
  | { kind: 'inbox'; messages: MailCardData[]; summary: string }
  | { kind: 'platform-outcomes'; outcomes: { platform: string; adapter: string; count: number; note: string; ok: boolean }[] };

export type Activity = {
  name: string;
  label: string;
  args?: Record<string, unknown>;
  ok?: boolean;
  summary?: string;
  done: boolean;
};

export type UiMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  activity: Activity[];
  artifacts: Artifact[];
  streaming?: boolean;
  status?: string;
  error?: string;
};
