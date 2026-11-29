import type { AIProviderType } from './providers.js';

export type { AIProviderType };

export type AIMode = 'standard' | 'ai-research' | 'ats-coach';

export type SearchScope = 'worldwide' | 'local';

export interface AIProviderProfile {
  id: string;
  name: string;
  providerType: AIProviderType;
  apiKey: string;
  baseUrl: string;
  model: string;
  availableModels: string[];
  temperature: number;
  customHeaders?: string;
}

export interface AISettings {
  provider: AIProviderType;
  apiKey: string;
  model: string;
  baseUrl: string;
  temperature: number;
}

export type JobPlatformId =
  | 'rozee'
  | 'indeed_pk'
  | 'mustakbil'
  | 'jsearch'
  | 'serpapi'
  | 'serper'
  | 'tavily'
  | 'adzuna'
  | 'jooble'
  | 'remotive'
  | 'arbeitnow'
  | 'remoteok'
  | 'themuse'
  | 'himalayas'
  | 'jobicy'
  | 'custom';

export interface JobPlatformConfig {
  id: JobPlatformId;
  name: string;
  enabled: boolean;
  requiresKey: boolean;
  apiKey: string;
  secondaryKey: string;
  endpointUrl: string;
  region: string;
  description: string;
}

export interface CandidatePreset {
  id: string;
  presetName: string;
  fullName: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  portfolio: string;
  targetRole: string;
  experienceLevel: string;
  yearsOfExperience: string;
  workPreference: string;
  salaryExpectation: string;
  summary: string;
  skills: string[];
  experience: string;
  education: string;
  certifications: string;
  customNotes: string;
  updatedAt: string;
}

export interface AutoPromptPreset {
  id: string;
  label: string;
  badge: string;
  description: string;
  promptTemplate: string;
}

export interface AppSettings {
  ai: AISettings;
  aiProviders: AIProviderProfile[];
  activeAiProviderId: string;
  defaultAiMode: AIMode;
  jobPlatforms: JobPlatformConfig[];
  candidatePresets: CandidatePreset[];
  activeCandidatePresetId: string | null;
  autoPrompts: AutoPromptPreset[];
}

export interface CVExperienceItem {
  role: string;
  company: string;
  period: string;
  location?: string;
  bullets: string[];
}

export interface CVEducationItem {
  degree: string;
  institution: string;
  year: string;
}

export interface GeneratedCV {
  fullName: string;
  headline: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  portfolio: string;
  summary: string;
  skills: string[];
  experience: CVExperienceItem[];
  education: CVEducationItem[];
  certifications: string[];
  atsKeywords: string[];
}

export interface MatchedJob {
  id: string;
  title: string;
  company: string;
  location: string;
  workType: string;
  salary: string;
  platform: string;
  sourceMode: 'live-api' | 'web-search';
  applyUrl: string;
  postedAt: string;
  description: string;
  requiredSkills: string[];
  matchScore: number;
  fitTier: 'Top Pick' | 'Strong Fit' | 'Good Fit' | 'Stretch Role';
  matchReason: string;
  matchedSkills: string[];
  missingSkills: string[];
}

export interface ApplyField {
  id: string;
  label: string;
  value: string;
  category: 'contact' | 'pitch' | 'experience' | 'screening';
}

export interface ApplyKit {
  jobId: string;
  jobTitle: string;
  company: string;
  applyUrl: string;
  fields: ApplyField[];
  tailoredBullets: string[];
  tips: string[];
}

export interface DirectBoardLink {
  label: string;
  platform: string;
  url: string;
}

export interface AIResearchBrief {
  targetCompanies: string[];
  booleanSearchQueries: string[];
  directBoardLinks: DirectBoardLink[];
  marketSalaryRange: string;
  strategyTip: string;
}

export interface SearchMeta {
  platformsQueried: string[];
  liveResultsCount: number;
  webSearchCount: number;
  excludedDuplicatesCount?: number;
  searchScope?: SearchScope;
  aiModeUsed: AIMode;
  providerUsed: string;
  platformErrors?: string[];
  researchBrief?: AIResearchBrief;
  notes?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  aiMode?: AIMode;
  providerName?: string;
  cv?: GeneratedCV;
  jobs?: MatchedJob[];
  bestJobId?: string;
  applyKit?: ApplyKit;
  searchMeta?: SearchMeta;
}

export interface ChatThread {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
  latestCV: GeneratedCV | null;
  latestJobs: MatchedJob[];
  bestJobId: string | null;
  latestApplyKit: ApplyKit | null;
  latestSearchMeta: SearchMeta | null;
  seenJobKeys: string[];
}

export interface ChatSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  jobsShownCount: number;
  hasCV: boolean;
  headline?: string;
}

