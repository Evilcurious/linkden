export type ActionKind =
  | 'search_jobs' | 'prepare_applications' | 'sync_gmail' | 'sync_notion'
  | 'pipeline_digest' | 'alert_interviews' | 'prefill_ready';

export type AutomationConfig = {
  scheduleMode: 'daily' | 'interval' | 'weekly' | 'manual';
  atTime: string;
  everyN: number;
  everyUnit: 'minutes' | 'hours';
  weekday: number;
  keywords: string;
  location: string;
  remoteOnly: boolean;
  minScore: number;
  prepareTop: number;
  lookbackDays: number;
  notionDirection: 'push' | 'pull' | 'both';
  steps: ActionKind[];
  notifyKind: 'none' | 'discord' | 'slack' | 'telegram' | 'webhook';
  notifyUrl: string;
  notifyChatId: string;
  notifyOnlyIfChanged: boolean;
};

export type FieldSpec = {
  key: keyof AutomationConfig;
  label: string;
  type: 'text' | 'number' | 'select' | 'toggle' | 'time' | 'schedule' | 'notify' | 'steps';
  help?: string;
  placeholder?: string;
  min?: number;
  max?: number;
  options?: { value: string; label: string }[];
};

export type Recipe = {
  id: string;
  name: string;
  tagline: string;
  detail: string;
  icon: string;
  category: 'find' | 'apply' | 'track' | 'organise';
  steps: ActionKind[];
  defaults: Partial<AutomationConfig>;
  fields: FieldSpec[];
};

export type Automation = {
  id: string;
  name: string;
  recipeId: string;
  description: string | null;
  config: AutomationConfig;
  n8nWorkflowId: string | null;
  n8nWorkflowName: string | null;
  webhookPath: string | null;
  active: boolean;
  lastDeployedAt: string | null;
  lastRunAt: string | null;
  lastResult: string | null;
  lastError: string | null;
  runCount: number;
  createdAt: string;
  updatedAt: string;
  runUrl: string | null;
  editorUrl: string | null;
};

export type Execution = {
  id: string;
  status: string;
  mode?: string;
  startedAt?: string;
  stoppedAt?: string;
  workflowId?: string;
  durationMs: number | null;
};

export type ConnectionStatus = {
  ok: boolean;
  note: string;
  hint?: string;
  configured: boolean;
  baseUrl?: string;
  workflowCount?: number;
  activeCount?: number;
  joberCallbackUrl?: string;
  joberPublicUrl?: string;
  apiKeySet?: boolean;
};

export const ACTION_LABELS: Record<ActionKind, string> = {
  search_jobs: 'Search & rank jobs',
  prepare_applications: 'Draft applications',
  sync_gmail: 'Read Gmail & update stages',
  sync_notion: 'Sync Notion',
  pipeline_digest: 'Summarise my pipeline',
  alert_interviews: 'Check for interviews & offers',
  prefill_ready: 'Prefill approved forms',
};

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function describeSchedule(c: AutomationConfig): string {
  if (c.scheduleMode === 'manual') return 'Only when you press Run now';
  if (c.scheduleMode === 'interval') {
    const unit = c.everyUnit === 'hours' ? (c.everyN === 1 ? 'hour' : 'hours') : (c.everyN === 1 ? 'minute' : 'minutes');
    return `Every ${c.everyN} ${unit}`;
  }
  if (c.scheduleMode === 'weekly') return `Every ${WEEKDAYS[c.weekday] ?? 'Monday'} at ${c.atTime}`;
  return `Every day at ${c.atTime}`;
}

export function describeNotify(c: AutomationConfig): string {
  if (c.notifyKind === 'none' || !c.notifyUrl) return 'No notification';
  const names: Record<string, string> = { discord: 'Discord', slack: 'Slack', telegram: 'Telegram', webhook: 'Webhook' };
  return `${names[c.notifyKind] ?? c.notifyKind}${c.notifyOnlyIfChanged ? ' (only when something changes)' : ''}`;
}
