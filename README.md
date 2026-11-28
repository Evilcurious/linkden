<div align="center">

# Jober

**AI job-hunting automation — find, tailor, prefill, track.**

Gold & white. ChatGPT-style. Self-hosted on your VPS.

`Next.js 15` · `Node built-in SQLite` · `n8n` · `Notion` · `Gmail` · `Playwright`

</div>

---

Jober is a single-operator job-application copilot. You give it your details once; it searches every
job platform you connect, ranks the openings against your profile, writes a tailored CV and cover
letter, shows you a review, and — after you approve — **fills the employer's application form for you**
and hands back a link where you check it and press Submit. Then it reads your Gmail and moves each
application through the pipeline automatically.

> **Jober never submits an application for you.** It does the typing; you keep the final click and
> every legal consent checkbox. That is a deliberate design constraint, not a missing feature.

## Contents

- [What it does](#what-it-does)
- [Quick start](#quick-start)
- [Running on your laptop](LAPTOP.md)
- [The five-minute tour](#the-five-minute-tour)
- [How autofill works](#how-autofill-works)
- [AI providers](#ai-providers)
- [Provider troubleshooting](PROVIDERS.md)
- [Job platforms](#job-platforms)
- [Automations — build n8n workflows](#automations--build-n8n-workflows)
- [n8n automation](#n8n-automation)
- [Notion](#notion)
- [Gmail](#gmail)
- [Deploying to a VPS](#deploying-to-a-vps)
- [Architecture](#architecture)
- [Configuration reference](#configuration-reference)
- [API reference](#api-reference)
- [Development](#development)
- [Safety, privacy and limits](#safety-privacy-and-limits)

---

## What it does

| | |
|---|---|
| 🔎 **Discover** | Searches every enabled platform in parallel — free public APIs, any custom URL you add, or an n8n browser workflow for LinkedIn/Indeed. |
| 🎯 **Match** | Scores each job 0–100 against your profile with concrete reasons and honest gaps. Works with AI, falls back to a deterministic heuristic without a key. |
| ✍️ **Tailor** | Rewrites your CV per job (ATS-safe markdown), writes a cover letter, drafts every screening answer. Never invents experience. |
| 🧪 **Review** | CV score + ATS parseability score, keyword coverage, severity-ranked issues with fixes. Ask for revisions in plain language. |
| 🖊️ **Prefill** | After your approval, fills the real employer form — via bookmarklet, Chrome extension, or a remote browser you view live. |
| 📊 **Track** | Applied / screening / assessment / interview / offer / rejected, response and interview rates, per-platform breakdown, 30-day activity chart. |
| 📬 **Auto-update** | Reads Gmail, classifies employer replies, moves applications to the right stage. Read-only. |
| 🗂️ **Notion** | Mirrors the whole job + application list into a Notion database it creates for you. Pull manual stage edits back. |
| ⚙️ **n8n** | **Build workflows from the UI** — pick a recipe, Jober writes it into your n8n, activates it and runs it. No JSON, no credentials to create. |
| 👤 **Presets** | Multiple candidate profiles — one per role type — switchable at any time. |

## Quick start

**Requirements:** Node **22.5+** (Jober uses Node's built-in SQLite, so there is nothing to compile).

```bash
git clone <your-fork> jober && cd jober
npm install
npm run dev
```

Open <http://localhost:3000>.

To explore everything immediately with realistic sample data:

```bash
npm run db:seed          # sample profile, 12 platforms, 8 jobs, a 5-stage pipeline
```

…or click **Load sample workspace** on the Dashboard. Every sample row is badged `sample` and can be
wiped from **Settings → Behaviour & data**.

For production, see [Deploying to a VPS](#deploying-to-a-vps).

## The five-minute tour

1. **Settings → Profile.** Fill identity, summary, skills, work experience (with numbers in your
   bullets), education, target roles and the standard eligibility answers. Save several presets if
   you're targeting different role types. Completeness is shown as a percentage.
2. **Settings → AI providers.** Pick from 28 presets — OpenAI, Claude, Gemini, Groq, OpenRouter,
   DeepSeek, xAI, Cerebras, Fireworks, DeepInfra, Qwen, Curiosity Studio, Azure, a local Ollama /
   LM Studio / vLLM server, or any OpenAI-compatible endpoint. Click **Fetch models**, then **Test
   connection**.
3. **Settings → Job platforms.** **Install starter set** gives you Remotive, Arbeitnow, Himalayas and
   Jobicy — all key-free. Add your own boards by name + URL (use `{query}` / `{location}` placeholders).
4. **Chat.** Say *"find remote backend jobs in Europe and rank them"*. Jober searches, scores, and
   shows ranked cards.
5. Say *"apply to the top 3"*. You get a CV review per job: score, ATS score, missing keywords,
   issues with fixes, plus the full CV and cover letter.
6. Say *"ok"* (or click **Approve & prefill**). Jober produces a review link per application.
7. **Open the link.** Drag the gold **Jober Autofill** button to your bookmarks bar, open the
   employer's form, click it. Every field fills; low-confidence answers are amber; consent checkboxes
   are left for you. Attach the CV, submit, then click **I submitted this application**.
8. **Settings → Gmail.** Connect, then ask *"did I get any mail from those platforms?"* — stages update
   themselves.
9. **Automations** — connect your n8n with an API key, pick a recipe like *Find new jobs every morning*, press **Create & activate in n8n**. Jober builds the workflow on your VPS and switches it on.
10. **Settings → Notion** to mirror the job list.

## How autofill works

Employer ATS forms have no standard markup, so Jober scores **every** input on the page against each
prepared answer using label text, `name`/`id`, `placeholder`, `aria-label` and `autocomplete` tokens.
It then assigns the strongest (answer, field) pairs globally — so "First name" always beats
"Full name" on a first-name input, regardless of payload order.

It handles text inputs, textareas, `<select>` (fuzzy option matching, including Yes/Y/true), radio
groups and checkboxes, and fires the `input`/`change`/`blur` events React and Vue forms need.

**It deliberately refuses to touch:** hidden inputs, password fields, file inputs, and anything that
looks like legal consent (terms, privacy, GDPR, background-check, marketing opt-in). Those are
reported back to you as pending.

Three ways to run it — all share one engine (`src/lib/autofill.ts` → `FILLER_SOURCE`):

| Method | Setup | Best for |
|---|---|---|
| **Bookmarklet** | Drag one button to your bookmarks bar | Zero install, works everywhere |
| **Chrome extension** | Load `extension/` unpacked | Repeat use, right-click menu, badge |
| **Remote browser** | `docker compose --profile browser up -d` | A live view of the filled form on a server, driven by n8n |

Verify the engine against a deliberately messy form:

```bash
npm run test:autofill
# 24 assertions: text/select/radio/checkbox filling, consent skipped,
# hidden/password/file untouched, low-confidence flagging, banner rendering
```

Point it at a real application:

```bash
JOBER_URL=http://localhost:3000 JOBER_TOKEN=<autofill-token> npm run test:autofill
```

## AI providers

Keys are encrypted with **AES-256-GCM** using `JOBER_APP_SECRET` (auto-generated on first run if
unset) and are never returned to the browser — only a masked hint.

| Provider | Protocol | Notes |
|---|---|---|
| OpenAI | OpenAI | Best all-round tool calling; `gpt-4o-mini` is cheap and fast |
| Anthropic Claude | Anthropic | Strongest CV prose and nuanced screening answers |
| Google Gemini | Gemini | Very large context for whole job descriptions |
| Groq | OpenAI | Extremely fast — ideal for bulk scoring |
| OpenRouter | OpenAI | One key, hundreds of models; good rate-limit fallback |
| Mistral | OpenAI | EU-hosted option |
| DeepSeek | OpenAI | Lowest cost per token at volume |
| Together AI | OpenAI | Open-weight models at scale |
| xAI Grok | OpenAI | Strong agentic tool calling |
| Cerebras | OpenAI | Very high throughput on open weights |
| Fireworks AI | OpenAI | `/inference/v1`; open-weight hosting |
| DeepInfra | OpenAI | `/v1/openai`; cheap open weights |
| Moonshot Kimi | OpenAI | Very long context |
| Z.AI (GLM) | OpenAI | `/api/paas/v4`; cheap, solid tool calling |
| Alibaba Qwen | OpenAI | DashScope compatible mode |
| Hugging Face | OpenAI | Inference router; `:fastest` picks the backend |
| Nebius AI Studio | OpenAI | EU-hosted open weights |
| **Curiosity Studio** | OpenAI **or** Anthropic | Your workspace's LLM Router; each "model" is a provider UID |
| Curiosity Spark | OpenAI | Self-hosted GGUF server on port 8080 |
| Azure OpenAI | OpenAI | Deployment path, `api-key` header, `api-version` handled for you |
| LiteLLM proxy | OpenAI | One endpoint in front of 100+ providers |
| Ollama / LM Studio / vLLM / llama.cpp / Jan | OpenAI | Run on your own machine; nothing leaves it |
| Custom | OpenAI | Any compatible endpoint |

Presets whose model ids cannot be guessed (Curiosity, Azure, every local server) are tagged
**fetch models**: the provider dialog lists what the endpoint really serves and lets you click one.

Add several; mark one **active**. The agent uses real tool calling with true token streaming on
OpenAI-compatible endpoints, and a uniform fallback for Anthropic/Gemini.

**Connection problems?** Every provider card has **Diagnose** — it probes `/models`, checks your model
is actually offered, then runs a real completion, and explains the failure in plain language.
A 401 saying **"Missing Authentication header"** means no key was sent at all — either none is
stored, or one is stored but cannot be decrypted because `data/.app-secret` / `JOBER_APP_SECRET`
changed. The provider card and **Diagnose** now distinguish those two cases, and Jober refuses to
send an unauthenticated request in the first place.

See **[PROVIDERS.md](PROVIDERS.md)** for the full catalog, the Curiosity router and Azure setup,
the Ollama loopback trap, missing/undecryptable keys and reasoning-model token budgets.

**No key?** Jober still works: a deterministic intent router runs the same tools, matching uses a
transparent heuristic, CVs render from your profile, and reviews use a rule-based ATS audit. The UI
says clearly when it's in this mode.

## Job platforms

Built-in adapters, all key-free unless noted:

`Remotive` · `Arbeitnow` · `Himalayas` · `Jobicy` · `RemoteOK` · `We Work Remotely (RSS)` ·
`The Muse` · `Working Nomads` · `Adzuna` (needs `APP_ID:APP_KEY`) · `USAJobs` (needs `EMAIL:API_KEY`)

**Generic adapter** — for any URL you add. It tries, in order:
1. a JSON feed (auto-detects the array; configurable via `config.listPath` and `config.fieldMap`),
2. `schema.org/JobPosting` JSON-LD blocks,
3. job-link mining, then optional AI extraction from the page text.

Use `{query}` and `{location}` in the URL, or set `config.searchUrl` for a separate search endpoint.

**n8n adapter** — for boards with no API and JS-heavy pages (LinkedIn, Indeed). Jober POSTs the query
to your search webhook and expects `{ jobs: [...] }` back.

Starter set also includes pre-configured (disabled) entries for LinkedIn, Indeed, Rozee.pk and Bayt.

## Automations — build n8n workflows

Full guide: **[AUTOMATIONS.md](AUTOMATIONS.md)**.

Connect the n8n on your VPS once (**Automations → Set up** → n8n URL + API key from
n8n → Settings → n8n API), then pick a recipe:

*Find new jobs every morning* · *Draft applications for my best matches* · *Watch my inbox and update
statuses* · *Ping me about interviews and offers* · *Keep Notion up to date* · *Weekly pipeline digest* ·
*Prefill approved forms* · *Build your own*

Choose the schedule, filters and where to notify you (Discord / Slack / Telegram / any webhook), then
press **Create & activate in n8n**. Jober compiles a real n8n workflow, pushes it over n8n's REST API
and activates it.

```
Schedule Trigger (daily 08:00) ─┐
                                ├─▶ Search & rank jobs ─▶ IF changed > 0 ─▶ Notify Discord
Run now from Jober (webhook) ───┘                                    └────▶ Nothing new
```

Every step is an HTTP node calling Jober with the shared secret, so **there are no n8n credentials to
set up**. Each automation also gets a webhook trigger, so **Run now** works from the UI, and **Runs**
shows n8n's execution history. Open any workflow in n8n to extend it.

```bash
npm run test:automations   # 66 assertions against n8n's real API schema
```

## n8n automation

**Settings → n8n → Download workflow** produces a JSON with your URLs and shared secret already
wired in. Import it into n8n and activate. It contains four independent chains:

1. **Search bridge** — `POST /webhook/jober-search` → fetch platform → extract listings → return jobs.
2. **Application prefill** — `POST /webhook/jober-apply` → remote browser opens and fills the form →
   callbacks to Jober with the **live review URL** → application becomes *Form prefilled*.
3. **Gmail watcher** — every 30 min → `POST /api/gmail/sync`.
4. **Notion mirror** — hourly → `POST /api/notion/sync`.

Jober's callback endpoint is `POST /api/n8n/callback`, authenticated with the shared secret shown in
Settings:

```json
{
  "secret": "…",
  "applicationId": "app_…",
  "status": "prefilled",
  "sessionId": "…",
  "liveUrl": "https://browser.example.com/session/…/view",
  "filledFields": 21,
  "missed": ["Portfolio"],
  "message": "Remote browser prefilled 21 fields."
}
```

`status: "applied"` stamps the submission time and updates the dashboard.

A placeholder template lives at [`n8n/jober-workflow.json`](n8n/jober-workflow.json) — regenerate with
`npm run workflow:export`. **For real use download the instance-wired version from Settings.**

### The remote browser

`automation/browser/` runs headed Chromium inside Xvfb, exposed through noVNC on a single port:

- `POST /session` — opens `applyUrl`, loads the Jober payload, fills the form, screenshots it,
  callbacks to Jober, returns `{ sessionId, liveUrl, filled, missed, consentPending }`.
- `GET /session/:id/view` — brings that tab to the front and redirects to the noVNC desktop, so you
  see the actual filled form and can correct, attach and submit.
- `GET /session/:id/screenshot`, `POST /session/:id/refill`, `POST /session/:id/close`, `GET /health`.

Sessions expire after 45 minutes by default. **Set `VNC_PASSWORD`** — anyone with the URL can see that
desktop. Keep it behind a VPN or an allowlist if you can.

## Notion

1. Create an internal integration at <https://www.notion.so/my-integrations> with Read / Insert /
   Update content capabilities.
2. Share a page with it (page **…** menu → Connections).
3. Paste the token and that page's ID into **Settings → Notion**, click **Create database**.

Jober creates **Jober — Jobs & Applications** with Title, Company, Platform, Location, Remote,
Match %, Salary, Status, Application stage, URL, Apply URL, Tags, Posted at, Discovered at, Jober ID —
and puts the match reasoning and description in the page body. Rows are upserted by `Jober ID`, so
re-syncing never duplicates. **Pull stage edits** reads manual changes back into Jober.

## Gmail

Two modes, both **read-only** (`gmail.readonly`):

- **OAuth (recommended)** — create an OAuth client in Google Cloud, add the redirect URI shown in
  Settings, paste client ID/secret, click **Connect with Google**.
- **IMAP** — enable 2-Step Verification, create an [app password](https://myaccount.google.com/apppasswords),
  paste it. Fastest to set up.

Classification: `acknowledgement → Screening`, `assessment → Assessment`, `interview → Interview`,
`offer → Offer`, `rejection → Rejected`, `request_info → logged`. With an AI provider it reads the
whole message and matches by company, role and sender domain; without one it uses a conservative
keyword ruleset. **Stages never regress** — a late acknowledgement won't overwrite an interview.

## Deploying to a VPS

Full guide: **[DEPLOY.md](DEPLOY.md)**. The short version:

```bash
cp .env.example .env
# set JOBER_APP_SECRET, N8N_ENCRYPTION_KEY, N8N_PASSWORD (openssl rand -hex 32)
# set JOBER_PUBLIC_URL and the domains

docker compose up -d --build                              # app + n8n
docker compose --profile browser --profile proxy up -d --build   # + live browser + HTTPS
```

Then in the app: **Settings → n8n → Download workflow**, import into n8n, paste the two webhook URLs
back into Settings, activate.

**Lock the app down.** Jober is a single-operator tool with no user accounts. On a public host either
set `JOBER_ACCESS_TOKEN` (first visit: `https://your-host/?token=…`, which sets a cookie) or keep it on
a private network / VPN. Only the n8n callback, the per-application autofill routes, the Gmail OAuth
callback and the two scheduled sync routes bypass that gate, and each verifies its own credential.
`/api/settings/secret` is readable only from your own browser tab (`Sec-Fetch-Site: same-origin`).

Data lives in two files inside the `jober-data` volume: `jober.db` and `.app-secret`. **Back up both** —
without the secret, stored API keys are unrecoverable.

## Architecture

```
src/
  app/
    page.tsx                  chat (the main surface)
    dashboard/                stats, funnel, activity, platform breakdown, automation log
    jobs/                     ranked list, filters, bulk prepare, detail modal
    applications/             CV review, answer editor, cover letter, timeline, live-form link
    inbox/                    classified employer emails
    settings/                 profile · providers · platforms · n8n · notion · gmail · data
    automations/              recipe builder → creates & activates n8n workflows
    apply/[token]/            standalone prefilled-application review page
    cv/[id]/print/            print-optimised CV → Save as PDF
    api/                      28 REST + SSE endpoints
  lib/
    db.ts                     node:sqlite schema, migrations, helpers
    secrets.ts                AES-256-GCM at rest, typed settings store
    store.ts                  typed data access for every entity
    types.ts                  shared domain model
    stats.ts                  dashboard aggregation
    autofill.ts               payload builder + the browser fill engine + bookmarklet
    ai/
      catalog.ts              provider metadata
      client.ts               OpenAI / Anthropic / Gemini, tools, streaming, JSON mode
      prompts.ts              agent system prompt + profile/job serialisation
      match.ts                AI scoring + deterministic fallback
      cv.ts                   tailoring, ATS review, screening answers
    jobs/
      adapters.ts             10 built-in adapters + generic JSON/JSON-LD/link reader
      search.ts               parallel orchestration, n8n delegation, demo fallback
      demo.ts                 sample board
    agent/
      tools.ts                16 tools the model can call
      fallback.ts             rule-based intent router (no API key needed)
    n8n.ts                    dispatch + authenticated inbound callbacks
    n8n-api.ts                n8n REST client + strict payload sanitiser
    automations.ts            recipe catalog, workflow compiler, storage
    n8n-workflow.ts           generates the importable workflow
    notion.ts                 database provisioning, upsert sync, stage pull-back
    gmail.ts                  OAuth + IMAP, classification, stage updates
  components/                 design system, shell, chat, artifacts, settings tabs
extension/                    Chrome MV3 autofill extension (filler.js is generated)
automation/browser/           Playwright + Xvfb + noVNC remote browser service
n8n/jober-workflow.json       placeholder workflow template (manual import route)
scripts/                      seed, autofill tests, extension build, icon render, workflow export
deploy/Caddyfile              automatic HTTPS
```

**Data model:** `profiles`, `providers`, `platforms`, `jobs`, `cvs`, `applications`,
`application_events`, `mail_messages`, `conversations`, `messages`, `sync_runs`, `settings`.
Jobs are deduplicated on `company::title::location`. Every application carries an immutable event
timeline tagged by source (`user`, `ai`, `gmail`, `n8n`, `notion`).

## Configuration reference

| Variable | Default | Purpose |
|---|---|---|
| `JOBER_APP_SECRET` | auto-generated | Encrypts stored keys. **Back it up.** |
| `JOBER_ACCESS_TOKEN` | unset | Optional single-operator gate |
| `JOBER_PUBLIC_URL` | request host | Absolute base for links, callbacks, emails |
| `JOBER_DATA_DIR` | `./data` | SQLite + secret location |
| `JOBER_DB_PATH` | `$DATA_DIR/jober.db` | Override the DB file |
| `JOBER_MAX_AGENT_STEPS` | `8` | Tool-call iterations per chat turn |
| `JOBER_AI_TIMEOUT_MS` | `120000` | Provider request timeout |
| `JOBER_TEST_MAX_TOKENS` | `512` | Completion budget for Test connection |
| `JOBER_FETCH_TIMEOUT_MS` | `25000` | Job-board fetch timeout |
| `JOBER_N8N_TIMEOUT_MS` | `90000` | Webhook timeout |
| `JOBER_BROWSER_URL` | `http://jober-browser:8080` | Remote browser service |
| `JOBER_INTERNAL_URL` | loopback | Address n8n uses to reach Jober (compose sets `http://jober:3000`) |
| `TZ` | `UTC` | Timezone for schedules and dates |

Everything else — providers, platforms, thresholds, demo mode, Notion, Gmail, n8n webhooks — is
configured in the UI and stored encrypted in SQLite.

## API reference

| Endpoint | Methods | Purpose |
|---|---|---|
| `/api/chat` | `GET` `POST` `DELETE` | SSE agent stream; list/load/delete conversations |
| `/api/bootstrap` | `GET` | Everything the UI needs in one call |
| `/api/jobs` | `GET` `POST` | List / run discovery + scoring |
| `/api/jobs/[id]` | `GET` `PATCH` | Detail (`?hydrate=1` fetches description), stage, re-score |
| `/api/jobs/score` | `POST` | Re-score a set |
| `/api/applications` | `GET` `POST` | List / prepare (tailor CV + answers) |
| `/api/applications/[id]` | `GET` `PATCH` | Detail + payload; `action: approve \| applied`, stage, answers |
| `/api/cv/[id]` | `GET` `POST` | Fetch / revise with instructions |
| `/api/cv/[id]/download` | `GET` | Printable HTML (`?format=md` for markdown) |
| `/api/autofill/[token]/payload` | `GET` `OPTIONS` | CORS-open payload for bookmarklet/extension |
| `/api/autofill/[token]/report` | `POST` `OPTIONS` | Fill report from the browser |
| `/api/profiles`, `/api/providers`, `/api/platforms` | `GET` `POST` | Collections |
| `/api/{profiles,providers,platforms}/[id]` | `GET` `PATCH` `DELETE` | Items; providers accept `{test:true}` |
| `/api/providers/[id]/diagnose` | `POST` | Reachability, model list, model check, completion |
| `/api/providers/probe` | `POST` | List an endpoint's models before saving; `{kind,baseUrl,apiKey}` or `{providerId}` |
| `/api/settings` | `GET` `PATCH` | Typed settings; `{installDefaultPlatforms:true}` |
| `/api/settings/secret` | `GET` | Reveal the n8n shared secret (same-origin only) |
| `/api/gmail/sync` | `GET` `POST` | Status + tracked mail; sync, `{test:true}` |
| `/api/gmail/auth`, `/api/gmail/callback` | `GET` | OAuth connect flow |
| `/api/notion/sync` | `GET` `POST` | `{test:true}`, `{provision:true}`, `{direction:"push"\|"pull"\|"both"}` |
| `/api/n8n/trigger` | `GET` `POST` | Status; fire a webhook |
| `/api/n8n/callback` | `GET` `POST` | Authenticated inbound results |
| `/api/n8n/workflow` | `GET` | Download the wired workflow (`?preview=1` for JSON) |
| `/api/automations` | `GET` `POST` | List recipes + automations; create and deploy to n8n |
| `/api/automations/[id]` | `GET` `PATCH` `DELETE` | Detail + preview; edit & re-deploy; delete |
| `/api/automations/[id]/toggle` | `POST` | Activate / pause in n8n |
| `/api/automations/[id]/run` | `POST` | Run via n8n webhook, or `?direct=1` inside Jober |
| `/api/automations/preview` | `POST` | Compile to n8n JSON without deploying |
| `/api/n8n/api/status` | `GET` `POST` | Test/save the n8n REST connection |
| `/api/n8n/api/executions` | `GET` | Recent n8n runs |
| `/api/automation/execute` | `POST` | The action endpoint every generated workflow calls |
| `/api/stats` | `GET` | Dashboard numbers + run log |
| `/api/seed` | `POST` `DELETE` | Load sample workspace / clear job data |

## Development

```bash
npm run dev                # dev server on 0.0.0.0:3000
npm run typecheck          # tsc --noEmit
npm run build && npm start # production
npm run test:autofill      # 24-assertion fill-engine test (jsdom)
npm run test:automations   # 66-assertion n8n workflow/API test
npm run test:providers     # 51-assertion provider diagnostics test
npm run test:catalog       # 73-assertion catalog / Curiosity / Azure / local-server test
npm run build:extension    # regenerate extension/filler.js from the TS source
npm run icons              # re-render extension PNG icons (pure Python, no deps)
npm run workflow:export    # write the placeholder n8n template
npm run db:seed            # load sample data into a running instance
```

`extension/filler.js` is **generated** — edit `FILLER_SOURCE` in `src/lib/autofill.ts` and re-run
`npm run build:extension` (also runs on `postinstall`).

## Safety, privacy and limits

- **Human final click.** Jober never presses an employer's Submit button. `autoSubmit` is accepted by
  the browser API for symmetry and deliberately ignored.
- **Consent is yours.** Terms, privacy, GDPR, background-check and marketing checkboxes are never
  ticked by the filler; they're reported as pending.
- **No fabrication.** The CV writer is instructed never to invent employers, titles, dates, degrees
  or skills. The reviewer is given your profile as ground truth and asked to flag anything unsupported.
- **Read-only Gmail.** Scope is `gmail.readonly`. Jober cannot send, delete or label mail.
- **Encrypted at rest.** Provider keys, platform credentials, Notion tokens, Gmail secrets and the n8n
  shared secret are AES-256-GCM encrypted and never sent back to the browser.
- **Your data stays yours.** One SQLite file on your server. The only outbound calls are to the AI
  provider, job boards, Notion and Gmail endpoints you configure.
- **Rate limits are real.** Public job APIs throttle. Jober caps concurrency at 4 platforms, degrades
  gracefully per platform, and reports exactly which ones failed and why.
- **Job boards change.** Adapters target public endpoints that can move or start requiring auth. When
  one breaks, its error shows on the platform card; switch it to the n8n adapter or update the URL.
- **Single operator.** There are no user accounts or multi-tenant isolation. Protect the host.

---

<div align="center">

Built for people who'd rather interview than fill forms.

</div>
