/**
 * Automations: plain-English recipes that compile into real n8n workflows and are
 * pushed to your self-hosted n8n over its REST API.
 *
 * Design goal — zero setup inside n8n. Every generated node is an HTTP Request
 * that calls Jober with the shared secret, so the user never has to create n8n
 * credentials. The resulting workflow is a normal n8n workflow: open it in the
 * editor and extend it however you like.
 *
 * Node parameter names verified against n8n@1.75.2 sources:
 *   scheduleTrigger 1.2 → rule.interval[{field, minutesInterval, hoursInterval,
 *                          daysInterval, triggerAtHour, triggerAtMinute,
 *                          triggerAtDay[], expression}]  (Mon=1 … Sun=0)
 *   webhook 2           → httpMethod, path, responseMode
 *   httpRequest 4.2     → method, url, sendHeaders, headerParameters,
 *                          sendBody, specifyBody:'json', jsonBody, options
 *   if 2.2              → conditions{options,conditions[],combinator}
 */
import { randomBytes } from 'node:crypto';
import { all, get, run } from './db';
import { getSettings } from './secrets';
import type { N8nNode, N8nWorkflow } from './n8n-api';
import { webhookUrlFor } from './n8n-api';

/* ---------------------------------- types ---------------------------------- */

export type ActionKind =
  | 'search_jobs'
  | 'prepare_applications'
  | 'sync_gmail'
  | 'sync_notion'
  | 'pipeline_digest'
  | 'alert_interviews'
  | 'prefill_ready';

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
};

export const DEFAULT_CONFIG: AutomationConfig = {
  scheduleMode: 'daily',
  atTime: '09:00',
  everyN: 30,
  everyUnit: 'minutes',
  weekday: 1,
  keywords: '',
  location: '',
  remoteOnly: false,
  minScore: 80,
  prepareTop: 3,
  lookbackDays: 14,
  notionDirection: 'both',
  steps: ['search_jobs'],
  notifyKind: 'none',
  notifyUrl: '',
  notifyChatId: '',
  notifyOnlyIfChanged: true,
};

/* ------------------------------ field schema ------------------------------- */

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

const SCHEDULE_FIELD: FieldSpec = {
  key: 'scheduleMode',
  label: 'When should it run?',
  type: 'schedule',
  help: 'Every automation also gets a "Run now" button in Jober, whatever you pick here.',
};

const NOTIFY_FIELD: FieldSpec = {
  key: 'notifyKind',
  label: 'Where should it tell you?',
  type: 'notify',
  help: 'Optional. Paste a Discord/Slack webhook, a Telegram bot token, or any URL. No n8n credentials needed.',
};

const KEYWORDS: FieldSpec = { key: 'keywords', label: 'What to search for', type: 'text', placeholder: 'backend engineer, python, n8n', help: 'Leave empty to use your profile’s target roles.' };
const LOCATION: FieldSpec = { key: 'location', label: 'Location', type: 'text', placeholder: 'Remote, Europe, Lahore' };
const REMOTE: FieldSpec = { key: 'remoteOnly', label: 'Remote jobs only', type: 'toggle' };
const MIN_SCORE: FieldSpec = { key: 'minScore', label: 'Minimum match score', type: 'number', min: 0, max: 100, help: 'Only jobs at or above this score count.' };
const PREPARE_TOP: FieldSpec = { key: 'prepareTop', label: 'How many to prepare', type: 'number', min: 1, max: 10, help: 'A CV + cover letter + answers are drafted for each. Nothing is submitted.' };
const LOOKBACK: FieldSpec = { key: 'lookbackDays', label: 'How far back to read mail', type: 'number', min: 1, max: 90 };

/* -------------------------------- recipes ---------------------------------- */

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

export const ACTION_LABELS: Record<ActionKind, { label: string; blurb: string }> = {
  search_jobs: { label: 'Search & rank jobs', blurb: 'Searches every enabled platform and scores each result against the profile.' },
  prepare_applications: { label: 'Draft applications', blurb: 'Tailors a CV, cover letter and screening answers for the best matches. Waits for your approval.' },
  sync_gmail: { label: 'Read Gmail & update stages', blurb: 'Reads employer replies and moves applications to screening / interview / offer / rejected.' },
  sync_notion: { label: 'Sync Notion', blurb: 'Mirrors jobs and applications into your Notion database.' },
  pipeline_digest: { label: 'Summarise my pipeline', blurb: 'Counts applied, interviews, offers, rejections and response rate.' },
  alert_interviews: { label: 'Check for interviews & offers', blurb: 'Reads mail and reports only interview invitations and offers.' },
  prefill_ready: { label: 'Prefill approved forms', blurb: 'Opens approved applications in the remote browser and fills them for your review.' },
};

export const RECIPES: Recipe[] = [
  {
    id: 'daily-hunt',
    name: 'Find new jobs every morning',
    tagline: 'Wake up to a ranked shortlist.',
    detail: 'Searches all your enabled platforms on a schedule, scores every listing against your profile, and messages you the best new matches.',
    icon: 'search',
    category: 'find',
    steps: ['search_jobs'],
    defaults: { scheduleMode: 'daily', atTime: '08:00', notifyOnlyIfChanged: true },
    fields: [SCHEDULE_FIELD, KEYWORDS, LOCATION, REMOTE, MIN_SCORE, NOTIFY_FIELD],
  },
  {
    id: 'auto-prepare',
    name: 'Draft applications for my best matches',
    tagline: 'Search, then write the CVs — you approve.',
    detail: 'Finds jobs, then drafts a tailored CV, cover letter and screening answers for the top few. They wait in Applications for your review; nothing is ever submitted automatically.',
    icon: 'wand',
    category: 'apply',
    steps: ['search_jobs', 'prepare_applications'],
    defaults: { scheduleMode: 'daily', atTime: '08:30', prepareTop: 3, minScore: 85, notifyOnlyIfChanged: true },
    fields: [SCHEDULE_FIELD, KEYWORDS, LOCATION, REMOTE, MIN_SCORE, PREPARE_TOP, NOTIFY_FIELD],
  },
  {
    id: 'inbox-watch',
    name: 'Watch my inbox and update statuses',
    tagline: 'Replies move the pipeline by themselves.',
    detail: 'Reads your Gmail every so often, works out which employer replied, and moves that application to screening, assessment, interview, offer or rejected. Read-only — Jober never sends mail.',
    icon: 'mail',
    category: 'track',
    steps: ['sync_gmail'],
    defaults: { scheduleMode: 'interval', everyN: 30, everyUnit: 'minutes', notifyOnlyIfChanged: true },
    fields: [SCHEDULE_FIELD, LOOKBACK, NOTIFY_FIELD],
  },
  {
    id: 'interview-alert',
    name: 'Ping me about interviews and offers',
    tagline: 'Only the good news, instantly.',
    detail: 'Checks mail frequently but only messages you when an interview invitation or an offer lands.',
    icon: 'trophy',
    category: 'track',
    steps: ['alert_interviews'],
    defaults: { scheduleMode: 'interval', everyN: 20, everyUnit: 'minutes', notifyOnlyIfChanged: true },
    fields: [SCHEDULE_FIELD, LOOKBACK, NOTIFY_FIELD],
  },
  {
    id: 'notion-mirror',
    name: 'Keep Notion up to date',
    tagline: 'Your job list, mirrored both ways.',
    detail: 'Pushes jobs and applications into your Notion database and pulls back any stage you changed by hand in Notion.',
    icon: 'database',
    category: 'organise',
    steps: ['sync_notion'],
    defaults: { scheduleMode: 'interval', everyN: 1, everyUnit: 'hours', notionDirection: 'both', notifyOnlyIfChanged: true },
    fields: [SCHEDULE_FIELD, { key: 'notionDirection', label: 'Direction', type: 'select', options: [{ value: 'both', label: 'Push and pull' }, { value: 'push', label: 'Push to Notion only' }, { value: 'pull', label: 'Pull from Notion only' }] }, NOTIFY_FIELD],
  },
  {
    id: 'weekly-digest',
    name: 'Weekly pipeline digest',
    tagline: 'One message with all your numbers.',
    detail: 'Once a week, sends how many applications are out, how many replies, interviews, offers and rejections you have, and your response rate.',
    icon: 'chart',
    category: 'track',
    steps: ['pipeline_digest'],
    defaults: { scheduleMode: 'weekly', weekday: 1, atTime: '09:00', notifyOnlyIfChanged: false },
    fields: [SCHEDULE_FIELD, NOTIFY_FIELD],
  },
  {
    id: 'prefill-bridge',
    name: 'Prefill approved forms for me',
    tagline: 'Approved CVs become filled forms.',
    detail: 'Takes applications you have approved and fills the employer form in the remote browser, then hands you a live link to check and submit. Needs the browser service running.',
    icon: 'monitor',
    category: 'apply',
    steps: ['prefill_ready'],
    defaults: { scheduleMode: 'interval', everyN: 15, everyUnit: 'minutes', notifyOnlyIfChanged: true },
    fields: [SCHEDULE_FIELD, NOTIFY_FIELD],
  },
  {
    id: 'custom',
    name: 'Build your own',
    tagline: 'Pick the steps, in order.',
    detail: 'Choose any combination of Jober actions and run them in sequence on your schedule. The result is a normal n8n workflow you can open and extend.',
    icon: 'sliders',
    category: 'organise',
    steps: ['search_jobs'],
    defaults: { scheduleMode: 'daily', atTime: '09:00', steps: ['search_jobs', 'sync_gmail'] },
    fields: [
      SCHEDULE_FIELD,
      { key: 'steps', label: 'Steps, in order', type: 'steps', help: 'Each step becomes one node in n8n.' },
      KEYWORDS, LOCATION, REMOTE, MIN_SCORE, PREPARE_TOP, LOOKBACK, NOTIFY_FIELD,
    ],
  },
];

export function getRecipe(id: string): Recipe | undefined {
  return RECIPES.find((r) => r.id === id);
}

export function normaliseConfig(recipeId: string, input: Partial<AutomationConfig> = {}): AutomationConfig {
  const recipe = getRecipe(recipeId);
  const base: AutomationConfig = { ...DEFAULT_CONFIG, ...(recipe?.defaults ?? {}), steps: recipe?.steps ?? DEFAULT_CONFIG.steps };
  const out = { ...base, ...input } as AutomationConfig;
  out.minScore = Math.max(0, Math.min(100, Number(out.minScore) || 0));
  out.prepareTop = Math.max(1, Math.min(10, Number(out.prepareTop) || 3));
  out.everyN = Math.max(1, Math.min(720, Number(out.everyN) || 30));
  out.lookbackDays = Math.max(1, Math.min(90, Number(out.lookbackDays) || 14));
  if (!/^\d{2}:\d{2}$/.test(out.atTime ?? '')) out.atTime = '09:00';
  if (!Array.isArray(out.steps) || !out.steps.length) out.steps = recipe?.steps ?? ['search_jobs'];
  out.steps = out.steps.filter((s) => s in ACTION_LABELS);
  if (recipeId !== 'custom' && recipe) out.steps = recipe.steps;
  return out;
}

/* ------------------------------ node builders ------------------------------ */

function node(id: string, name: string, type: string, typeVersion: number, position: [number, number], parameters: Record<string, unknown>): N8nNode {
  return { id, name, type, typeVersion, position, parameters };
}

function scheduleRule(c: AutomationConfig): Record<string, unknown> {
  const [h, m] = c.atTime.split(':').map((n) => Number(n));
  if (c.scheduleMode === 'interval') {
    return c.everyUnit === 'hours'
      ? { field: 'hours', hoursInterval: c.everyN }
      : { field: 'minutes', minutesInterval: c.everyN };
  }
  if (c.scheduleMode === 'weekly') {
    return { field: 'weeks', weeksInterval: 1, triggerAtDay: [c.weekday], triggerAtHour: h, triggerAtMinute: m };
  }
  return { field: 'days', daysInterval: 1, triggerAtHour: h, triggerAtMinute: m };
}

export function describeSchedule(c: AutomationConfig): string {
  if (c.scheduleMode === 'manual') return 'Only when you press Run now';
  if (c.scheduleMode === 'interval') return `Every ${c.everyN} ${c.everyUnit === 'hours' ? (c.everyN === 1 ? 'hour' : 'hours') : (c.everyN === 1 ? 'minute' : 'minutes')}`;
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  if (c.scheduleMode === 'weekly') return `Every ${days[c.weekday] ?? 'Monday'} at ${c.atTime}`;
  return `Every day at ${c.atTime}`;
}

function actionOptions(action: ActionKind, c: AutomationConfig): Record<string, unknown> {
  switch (action) {
    case 'search_jobs':
      return { keywords: c.keywords, location: c.location, remoteOnly: c.remoteOnly, minScore: c.minScore };
    case 'prepare_applications':
      return { minScore: c.minScore, limit: c.prepareTop };
    case 'sync_gmail':
      return { days: c.lookbackDays };
    case 'alert_interviews':
      return { days: c.lookbackDays };
    case 'sync_notion':
      return { direction: c.notionDirection };
    default:
      return {};
  }
}

function notifyNode(id: string, c: AutomationConfig, position: [number, number], title: string): N8nNode | null {
  const text = `={{ '${title.replace(/'/g, "\\'")}\\n' + $json.summary }}`;
  if (c.notifyKind === 'discord' && c.notifyUrl) {
    return node(id, 'Notify Discord', 'n8n-nodes-base.httpRequest', 4.2, position, {
      method: 'POST', url: c.notifyUrl, sendBody: true, specifyBody: 'json',
      jsonBody: `={{ JSON.stringify({ content: ${JSON.stringify(title + '\n')} + $json.summary }) }}`,
      options: { timeout: 20000 },
    });
  }
  if (c.notifyKind === 'slack' && c.notifyUrl) {
    return node(id, 'Notify Slack', 'n8n-nodes-base.httpRequest', 4.2, position, {
      method: 'POST', url: c.notifyUrl, sendBody: true, specifyBody: 'json',
      jsonBody: `={{ JSON.stringify({ text: ${JSON.stringify(title + '\n')} + $json.summary }) }}`,
      options: { timeout: 20000 },
    });
  }
  if (c.notifyKind === 'telegram' && c.notifyUrl && c.notifyChatId) {
    const token = c.notifyUrl.replace(/^https?:\/\/api\.telegram\.org\/bot/i, '').replace(/\/.*$/, '');
    return node(id, 'Notify Telegram', 'n8n-nodes-base.httpRequest', 4.2, position, {
      method: 'POST', url: `https://api.telegram.org/bot${token}/sendMessage`,
      sendBody: true, specifyBody: 'json',
      jsonBody: `={{ JSON.stringify({ chat_id: ${JSON.stringify(c.notifyChatId)}, text: ${JSON.stringify(title + '\n')} + $json.summary, disable_web_page_preview: true }) }}`,
      options: { timeout: 20000 },
    });
  }
  if (c.notifyKind === 'webhook' && c.notifyUrl) {
    return node(id, 'Notify webhook', 'n8n-nodes-base.httpRequest', 4.2, position, {
      method: 'POST', url: c.notifyUrl, sendBody: true, specifyBody: 'json',
      jsonBody: `={{ JSON.stringify({ automation: ${JSON.stringify(title)}, summary: $json.summary, changed: $json.changed, data: $json.data }) }}`,
      options: { timeout: 20000 },
    });
  }
  void text;
  return null;
}

/* -------------------------------- compiler --------------------------------- */

export type CompiledAutomation = {
  workflow: N8nWorkflow;
  webhookPath: string;
  steps: { name: string; action: ActionKind }[];
};

export function compileAutomation(opts: {
  id: string;
  name: string;
  recipeId: string;
  config: AutomationConfig;
  joberBaseUrl: string;
  secret: string;
}): CompiledAutomation {
  const c = normaliseConfig(opts.recipeId, opts.config);
  const root = opts.joberBaseUrl.replace(/\/+$/, '');
  const webhookPath = `jober-${opts.id.replace(/[^a-zA-Z0-9]/g, '')}`;
  const nodes: N8nNode[] = [];
  const connections: Record<string, { main: { node: string; type: string; index: number }[][] }> = {};
  const link = (from: string, to: string, outputIndex = 0) => {
    connections[from] ??= { main: [] };
    connections[from].main[outputIndex] ??= [];
    connections[from].main[outputIndex].push({ node: to, type: 'main', index: 0 });
  };

  const steps = c.steps;
  const firstStepName = ACTION_LABELS[steps[0]].label;

  // Triggers. A webhook is always present so "Run now" works from Jober.
  let y = 160;
  if (c.scheduleMode !== 'manual') {
    const schedName = describeSchedule(c);
    nodes.push(node('trigger-schedule', schedName, 'n8n-nodes-base.scheduleTrigger', 1.2, [0, y], {
      rule: { interval: [scheduleRule(c)] },
    }));
    link(schedName, firstStepName);
    y += 200;
  }
  const hookName = 'Run now from Jober';
  nodes.push(node('trigger-webhook', hookName, 'n8n-nodes-base.webhook', 2, [0, y], {
    httpMethod: 'POST',
    path: webhookPath,
    responseMode: 'lastNode',
    options: {},
  }));
  nodes.find((n) => n.id === 'trigger-webhook')!.webhookId = webhookPath;
  link(hookName, firstStepName);

  // One HTTP node per step, chained left to right.
  let x = 260;
  steps.forEach((action, i) => {
    const label = ACTION_LABELS[action].label;
    nodes.push(node(`step-${i}`, label, 'n8n-nodes-base.httpRequest', 4.2, [x, 160], {
      method: 'POST',
      url: `${root}/api/automation/execute`,
      sendHeaders: true,
      headerParameters: { parameters: [{ name: 'X-Jober-Secret', value: opts.secret }] },
      sendBody: true,
      specifyBody: 'json',
      jsonBody: JSON.stringify({ automationId: opts.id, action, options: actionOptions(action, c) }, null, 2),
      options: { timeout: 240000, response: { response: { neverError: false } } },
    }));
    if (i > 0) link(ACTION_LABELS[steps[i - 1]].label, label);
    x += 240;
  });

  const lastStepName = ACTION_LABELS[steps[steps.length - 1]].label;
  const notify = notifyNode('notify', c, [x + 240, 100], opts.name);

  if (notify) {
    if (c.notifyOnlyIfChanged) {
      const gateName = 'Anything to report?';
      nodes.push(node('gate', gateName, 'n8n-nodes-base.if', 2.2, [x, 160], {
        conditions: {
          options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
          conditions: [
            {
              id: 'changed',
              leftValue: '={{ $json.changed }}',
              rightValue: 0,
              operator: { type: 'number', operation: 'gt' },
            },
          ],
          combinator: 'and',
        },
        options: {},
      }));
      link(lastStepName, gateName);
      nodes.push(notify);
      link(gateName, notify.name, 0);
      const quiet = 'Nothing new';
      nodes.push(node('quiet', quiet, 'n8n-nodes-base.noOp', 1, [x + 240, 280], {}));
      link(gateName, quiet, 1);
    } else {
      nodes.push(notify);
      link(lastStepName, notify.name);
    }
  }

  nodes.push(node('note', 'About this workflow', 'n8n-nodes-base.stickyNote', 1, [-40, -260], {
    content: `## ${opts.name}\nGenerated by Jober.\n\n**Schedule:** ${describeSchedule(c)}\n**Steps:** ${steps.map((s) => ACTION_LABELS[s].label).join(' → ')}\n\nEvery step calls Jober's \`/api/automation/execute\` with the shared secret, so no n8n credentials are needed. Edit freely in n8n — re-deploying from Jober overwrites this workflow.\n\nRun it any time from Jober → Automations → Run now.`,
    width: 420,
    height: 260,
    color: 4,
  }));

  return {
    workflow: {
      name: opts.name,
      nodes,
      connections,
      settings: { executionOrder: 'v1', saveManualExecutions: true, saveDataErrorExecution: 'all', saveDataSuccessExecution: 'all', timezone: process.env.TZ || 'UTC' },
    },
    webhookPath,
    steps: steps.map((action) => ({ name: ACTION_LABELS[action].label, action })),
  };
}

/** Public URL the "Run now" button posts to. */
export function runUrlFor(a: Automation): string | null {
  if (!a.webhookPath) return null;
  return webhookUrlFor(a.webhookPath);
}

/* --------------------------------- storage --------------------------------- */

type Row = Record<string, unknown>;

function toAutomation(r: Row): Automation {
  const parse = <T,>(v: unknown, fallback: T): T => {
    try { return JSON.parse(String(v)) as T; } catch { return fallback; }
  };
  return {
    id: String(r.id),
    name: String(r.name),
    recipeId: String(r.recipe_id),
    description: (r.description as string) ?? null,
    config: normaliseConfig(String(r.recipe_id), parse<Partial<AutomationConfig>>(r.config, {})),
    n8nWorkflowId: (r.n8n_workflow_id as string) ?? null,
    n8nWorkflowName: (r.n8n_workflow_name as string) ?? null,
    webhookPath: (r.webhook_path as string) ?? null,
    active: Number(r.active ?? 0) === 1,
    lastDeployedAt: (r.last_deployed_at as string) ?? null,
    lastRunAt: (r.last_run_at as string) ?? null,
    lastResult: (r.last_result as string) ?? null,
    lastError: (r.last_error as string) ?? null,
    runCount: Number(r.run_count ?? 0),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function listAutomations(): Automation[] {
  return all<Row>('SELECT * FROM automations ORDER BY created_at DESC').map(toAutomation);
}

export function getAutomation(id: string): Automation | null {
  const r = get<Row>('SELECT * FROM automations WHERE id = ?', id);
  return r ? toAutomation(r) : null;
}

export function createAutomation(input: { name: string; recipeId: string; config?: Partial<AutomationConfig>; description?: string }): Automation {
  const id = `auto_${randomBytes(9).toString('hex')}`;
  const recipe = getRecipe(input.recipeId);
  const config = normaliseConfig(input.recipeId, input.config);
  run(
    `INSERT INTO automations (id,name,recipe_id,description,config,webhook_path)
     VALUES (?,?,?,?,?,?)`,
    id,
    input.name || recipe?.name || 'Jober automation',
    input.recipeId,
    input.description ?? recipe?.tagline ?? null,
    JSON.stringify(config),
    `jober-${id.replace(/[^a-zA-Z0-9]/g, '')}`,
  );
  return getAutomation(id)!;
}

export function updateAutomation(id: string, patch: Partial<{
  name: string;
  description: string;
  config: Partial<AutomationConfig>;
  n8nWorkflowId: string | null;
  n8nWorkflowName: string | null;
  webhookPath: string | null;
  active: boolean;
  lastDeployedAt: string | null;
  lastRunAt: string | null;
  lastResult: string | null;
  lastError: string | null;
  bumpRuns: boolean;
}>): Automation | null {
  const current = getAutomation(id);
  if (!current) return null;
  const sets: string[] = [];
  const vals: unknown[] = [];
  const put = (col: string, v: unknown) => { sets.push(`${col} = ?`); vals.push(v); };

  if (patch.name !== undefined) put('name', patch.name);
  if (patch.description !== undefined) put('description', patch.description);
  if (patch.config !== undefined) put('config', JSON.stringify(normaliseConfig(current.recipeId, { ...current.config, ...patch.config })));
  if (patch.n8nWorkflowId !== undefined) put('n8n_workflow_id', patch.n8nWorkflowId);
  if (patch.n8nWorkflowName !== undefined) put('n8n_workflow_name', patch.n8nWorkflowName);
  if (patch.webhookPath !== undefined) put('webhook_path', patch.webhookPath);
  if (patch.active !== undefined) put('active', patch.active ? 1 : 0);
  if (patch.lastDeployedAt !== undefined) put('last_deployed_at', patch.lastDeployedAt);
  if (patch.lastRunAt !== undefined) put('last_run_at', patch.lastRunAt);
  if (patch.lastResult !== undefined) put('last_result', patch.lastResult);
  if (patch.lastError !== undefined) put('last_error', patch.lastError);
  if (patch.bumpRuns) sets.push('run_count = run_count + 1');

  if (sets.length) {
    sets.push(`updated_at = datetime('now')`);
    run(`UPDATE automations SET ${sets.join(', ')} WHERE id = ?`, ...vals, id);
  }
  return getAutomation(id);
}

export function deleteAutomation(id: string): void {
  run('DELETE FROM automations WHERE id = ?', id);
}

/**
 * Base URL embedded in generated workflows — i.e. the address *n8n* uses to reach
 * Jober. Resolution order matters:
 *   1. publicBaseUrl        — what the operator configured (works for both)
 *   2. JOBER_INTERNAL_URL   — the compose network name (http://jober:3000)
 *   3. JOBER_PUBLIC_URL     — deployment URL
 *   4. loopback             — correct for local dev and bare-metal/systemd runs
 *
 * Defaulting straight to `http://jober:3000` used to break every non-Docker run,
 * because that hostname only resolves inside the compose network.
 */
export function joberBaseForN8n(): string {
  const s = getSettings();
  const candidates = [
    s.publicBaseUrl,
    process.env.JOBER_INTERNAL_URL,
    process.env.JOBER_PUBLIC_URL,
    `http://127.0.0.1:${process.env.PORT || 3000}`,
  ];
  for (const c of candidates) {
    const v = (c || '').trim().replace(/\/+$/, '');
    if (v) return v;
  }
  return 'http://127.0.0.1:3000';
}

/** Jober calling itself — always loopback, never a public or container hostname. */
export function joberSelfUrl(): string {
  return `http://127.0.0.1:${process.env.PORT || 3000}`;
}
