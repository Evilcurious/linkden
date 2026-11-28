/* ------------------------------- Core models ------------------------------- */

export type ExperienceItem = {
  company: string;
  title: string;
  location?: string;
  start?: string;
  end?: string;
  current?: boolean;
  bullets: string[];
  tech?: string[];
};

export type EducationItem = {
  school: string;
  degree: string;
  field?: string;
  start?: string;
  end?: string;
  grade?: string;
  notes?: string;
};

export type ProjectItem = {
  name: string;
  role?: string;
  url?: string;
  description: string;
  tech?: string[];
};

export type LinkItem = { label: string; url: string };

export type Profile = {
  id: string;
  label: string;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
  data: ProfileData;
};

export type ProfileData = {
  fullName: string;
  headline: string;
  email: string;
  phone: string;
  city: string;
  country: string;
  address: string;
  postalCode: string;
  dateOfBirth: string;
  nationality: string;
  gender: string;
  pronouns: string;
  photoUrl: string;
  summary: string;
  yearsExperience: number;
  skills: string[];
  softSkills: string[];
  languages: { name: string; level: string }[];
  experience: ExperienceItem[];
  education: EducationItem[];
  projects: ProjectItem[];
  certifications: { name: string; issuer: string; year: string; url?: string }[];
  awards: string[];
  links: LinkItem[];
  targetRoles: string[];
  targetIndustries: string[];
  preferredLocations: string[];
  remotePreference: 'remote' | 'hybrid' | 'onsite' | 'any';
  willingToRelocate: boolean;
  employmentTypes: string[];
  salaryExpectation: string;
  salaryCurrency: string;
  noticePeriod: string;
  workAuthorization: string;
  requiresSponsorship: boolean;
  veteranStatus: string;
  disabilityStatus: string;
  raceEthnicity: string;
  drivingLicence: string;
  availabilityDate: string;
  travelWillingness: string;
  customAnswers: { question: string; answer: string }[];
  toneOfVoice: string;
  extraNotes: string;
};

export const EMPTY_PROFILE: ProfileData = {
  fullName: '',
  headline: '',
  email: '',
  phone: '',
  city: '',
  country: '',
  address: '',
  postalCode: '',
  dateOfBirth: '',
  nationality: '',
  gender: '',
  pronouns: '',
  photoUrl: '',
  summary: '',
  yearsExperience: 0,
  skills: [],
  softSkills: [],
  languages: [],
  experience: [],
  education: [],
  projects: [],
  certifications: [],
  awards: [],
  links: [],
  targetRoles: [],
  targetIndustries: [],
  preferredLocations: [],
  remotePreference: 'any',
  willingToRelocate: false,
  employmentTypes: ['Full-time'],
  salaryExpectation: '',
  salaryCurrency: 'USD',
  noticePeriod: '',
  workAuthorization: '',
  requiresSponsorship: false,
  veteranStatus: '',
  disabilityStatus: '',
  raceEthnicity: '',
  drivingLicence: '',
  availabilityDate: '',
  travelWillingness: '',
  customAnswers: [],
  toneOfVoice: 'professional, concise, confident',
  extraNotes: '',
};

/* --------------------------------- AI layer -------------------------------- */

export type ProviderKind =
  | 'openai'
  | 'anthropic'
  | 'gemini'
  | 'groq'
  | 'openrouter'
  | 'mistral'
  | 'deepseek'
  | 'together'
  | 'xai'
  | 'cerebras'
  | 'fireworks'
  | 'deepinfra'
  | 'moonshot'
  | 'zai'
  | 'qwen'
  | 'huggingface'
  | 'nebius'
  | 'azure'
  | 'curiosity'
  | 'curiosity-anthropic'
  | 'curiosity-spark'
  | 'ollama'
  | 'lmstudio'
  | 'vllm'
  | 'llamacpp'
  | 'litellm'
  | 'jan'
  | 'custom';

export type Provider = {
  id: string;
  label: string;
  kind: ProviderKind;
  baseUrl: string;
  model: string;
  enabled: boolean;
  isDefault: boolean;
  temperature: number;
  apiKeySet?: boolean;
  /** unset = never saved; undecryptable = stored but this app secret cannot open it. */
  apiKeyStatus?: 'unset' | 'ok' | 'undecryptable';
  apiKeyMasked?: string;
  lastTestAt?: string | null;
  lastTestOk?: boolean | null;
  lastTestNote?: string | null;
  createdAt?: string;
};

export type ChatMessage = {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  toolCallId?: string;
  toolCalls?: ToolCall[];
  name?: string;
};

export type ToolCall = { id: string; name: string; arguments: Record<string, unknown> };

export type ToolSpec = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};

/* ---------------------------------- Jobs ----------------------------------- */

export type JobStatus = 'new' | 'shortlisted' | 'applying' | 'applied' | 'skipped' | 'closed';

export type Job = {
  id: string;
  profileId: string | null;
  platformId: string | null;
  platformName: string | null;
  externalId: string | null;
  title: string;
  company: string;
  companyLogo: string | null;
  location: string | null;
  remote: boolean;
  employmentType: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string | null;
  salaryText: string | null;
  description: string | null;
  url: string;
  applyUrl: string | null;
  tags: string[];
  postedAt: string | null;
  discoveredAt: string;
  matchScore: number | null;
  matchReasons: string[];
  matchGaps: string[];
  status: JobStatus;
  notionPageId: string | null;
  demo: boolean;
};

/* ------------------------------ Applications ------------------------------- */

export const APPLICATION_STATUSES = [
  'draft',
  'ready',
  'prefilled',
  'applied',
  'screening',
  'assessment',
  'interview',
  'offer',
  'rejected',
  'withdrawn',
  'no_response',
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const STATUS_META: Record<ApplicationStatus, { label: string; tone: string; group: 'pipeline' | 'won' | 'lost' | 'idle' }> = {
  draft: { label: 'Draft', tone: 'ink', group: 'pipeline' },
  ready: { label: 'CV approved', tone: 'gold', group: 'pipeline' },
  prefilled: { label: 'Form prefilled', tone: 'gold', group: 'pipeline' },
  applied: { label: 'Applied', tone: 'blue', group: 'pipeline' },
  screening: { label: 'Screening', tone: 'blue', group: 'pipeline' },
  assessment: { label: 'Assessment', tone: 'violet', group: 'pipeline' },
  interview: { label: 'Interview', tone: 'violet', group: 'pipeline' },
  offer: { label: 'Offer', tone: 'green', group: 'won' },
  rejected: { label: 'Rejected', tone: 'red', group: 'lost' },
  withdrawn: { label: 'Withdrawn', tone: 'ink', group: 'idle' },
  no_response: { label: 'No response', tone: 'ink', group: 'idle' },
};

export type AnswerItem = {
  question: string;
  answer: string;
  fieldHint?: string;
  kind?: 'text' | 'textarea' | 'select' | 'boolean' | 'file' | 'number' | 'date';
  options?: string[];
  confidence?: number;
};

export type CvReview = {
  score: number;
  atsScore: number;
  verdict: string;
  strengths: string[];
  issues: { severity: 'high' | 'medium' | 'low'; issue: string; fix: string }[];
  keywordCoverage: { matched: string[]; missing: string[] };
  suggestions: string[];
};

export type Cv = {
  id: string;
  profileId: string | null;
  jobId: string | null;
  label: string;
  markdown: string;
  structured: Record<string, unknown>;
  review: CvReview | null;
  score: number | null;
  version: number;
  createdAt: string;
};

export type Application = {
  id: string;
  profileId: string | null;
  jobId: string;
  cvId: string | null;
  status: ApplicationStatus;
  coverLetter: string | null;
  answers: AnswerItem[];
  autofillToken: string | null;
  autofillOpens: number;
  autofillFills: number;
  appliedAt: string | null;
  submittedVia: string | null;
  notionPageId: string | null;
  n8nExecutionId: string | null;
  browserSessionId: string | null;
  browserLiveUrl: string | null;
  browserScreenshot: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  job?: Job;
  cv?: Cv | null;
  events?: ApplicationEvent[];
};

export type ApplicationEvent = {
  id: string;
  applicationId: string;
  type: string;
  title: string;
  detail: string | null;
  source: 'user' | 'ai' | 'gmail' | 'n8n' | 'notion' | 'system';
  createdAt: string;
};

/* -------------------------------- Platforms -------------------------------- */

export type Platform = {
  id: string;
  name: string;
  url: string;
  adapter: string;
  enabled: boolean;
  apiKeySet?: boolean;
  /** unset = never saved; undecryptable = stored but this app secret cannot open it. */
  apiKeyStatus?: 'unset' | 'ok' | 'undecryptable';
  apiKeyMasked?: string;
  config: Record<string, unknown>;
  notes: string | null;
  lastRunAt: string | null;
  lastCount: number | null;
  lastError: string | null;
  createdAt: string;
};

/* ---------------------------------- Mail ----------------------------------- */

export type MailClassification =
  | 'acknowledgement'
  | 'assessment'
  | 'interview'
  | 'offer'
  | 'rejection'
  | 'request_info'
  | 'unrelated';

export type MailMessage = {
  id: string;
  account: string | null;
  messageId: string;
  threadId: string | null;
  fromAddr: string | null;
  fromName: string | null;
  subject: string | null;
  snippet: string | null;
  receivedAt: string | null;
  classification: MailClassification | null;
  confidence: number | null;
  applicationId: string | null;
  matchedJob: string | null;
};

/* --------------------------------- Stats ----------------------------------- */

export type Stats = {
  jobsFound: number;
  jobsMatched: number;
  shortlisted: number;
  applications: number;
  applied: number;
  inProgress: number;
  interviews: number;
  offers: number;
  rejected: number;
  noResponse: number;
  responseRate: number;
  interviewRate: number;
  offerRate: number;
  rejectionRate: number;
  avgMatch: number;
  byStatus: Record<string, number>;
  byPlatform: { name: string; count: number; applied: number }[];
  timeline: { date: string; found: number; applied: number }[];
  mailSynced: number;
  mailClassified: number;
  lastSync: { kind: string; at: string; status: string; items: number; detail: string }[];
};
