# Automations — build n8n workflows from Jober

Jober can write workflows **into the n8n running on your VPS**, activate them, run them on demand and
read their execution history. You never touch JSON or import a file.

```
Jober  ──REST──▶  n8n on your VPS
       ◀──HTTP──  (each workflow step calls back into Jober)
```

---

## 1. Connect n8n (once, ~30 seconds)

1. Open your n8n and sign in.
2. **Settings → n8n API → Create an API key**, copy it.
3. In Jober go to **Automations**, expand **Set up**, paste:
   - **n8n URL** — the root of your instance, e.g. `https://n8n.example.com`
     (inside the same Docker stack you can use `http://n8n:5678`)
   - **n8n API key**
4. Press **Connect to n8n**. You should see *"Connected to n8n. N workflows visible."*

The key is encrypted with AES-256-GCM at rest and never returned to the browser.

### The address n8n uses to call Jober

Every generated step is an HTTP node pointing at Jober. That address is resolved in this order:

| Priority | Source | When it applies |
|---|---|---|
| 1 | Settings → n8n → **Jober public URL** | You set it explicitly — always wins |
| 2 | `JOBER_INTERNAL_URL` | Docker Compose sets `http://jober:3000` automatically |
| 3 | `JOBER_PUBLIC_URL` | Bare-metal / systemd deployments |
| 4 | `http://127.0.0.1:3000` | Local development |

If n8n runs on a **different machine** from Jober, set **Jober public URL** to something n8n can
reach. The connection panel shows the address currently in use.

---

## 2. Pick a recipe

| Recipe | What it does | Default schedule |
|---|---|---|
| **Find new jobs every morning** | Search all enabled platforms, score against your profile, message you the best matches | Daily 08:00 |
| **Draft applications for my best matches** | Search, then tailor a CV + cover letter + answers for the top N. Waits for your approval | Daily 08:30 |
| **Watch my inbox and update statuses** | Read Gmail, move applications to screening / interview / offer / rejected | Every 30 min |
| **Ping me about interviews and offers** | Same read, but only messages you for interviews and offers | Every 20 min |
| **Keep Notion up to date** | Push jobs to Notion and pull back stage edits | Hourly |
| **Weekly pipeline digest** | One message with applied / interviews / offers / response rate | Mondays 09:00 |
| **Prefill approved forms for me** | Fill approved applications in the remote browser, return a live review link | Every 15 min |
| **Build your own** | Choose any steps, in any order | Daily 09:00 |

Every recipe lets you set:

- **When** — daily at a time, every N minutes/hours, weekly on a weekday, or manual only
- **Filters** — keywords, location, remote-only, minimum match score, how many to prepare
- **Where to tell you** — Discord webhook, Slack webhook, Telegram bot, or any URL
- **Only when something changed** — adds an `IF` node so quiet runs stay quiet

Press **Create & activate in n8n**. Jober compiles the workflow, POSTs it to n8n, and switches it on.

---

## 3. What gets built

A typical "find jobs every morning" workflow:

```
Schedule Trigger (daily 08:00) ─┐
                                ├─▶ Search & rank jobs ─▶ IF changed > 0 ─▶ Notify Discord
Run now from Jober (webhook) ───┘                                    └────▶ Nothing new
```

- **Every automation gets a webhook trigger**, so **Run now** works from Jober regardless of schedule.
- **Every step is one HTTP Request node** calling `POST /api/automation/execute` with the
  `X-Jober-Secret` header. That means **no n8n credentials to create** — the whole thing works the
  moment it is deployed.
- A sticky note in the canvas explains the workflow and warns that re-deploying overwrites it.

Open any workflow in n8n and add your own nodes. If you extend one, **rename your fork** — pressing
*Save & update* in Jober overwrites the workflow it owns.

---

## 4. Running and watching

On each automation card:

| Button | What it does |
|---|---|
| **Run now** | Fires the n8n production webhook. Appears in n8n's execution history like a scheduled run. Requires the automation to be active. |
| **Test** | Runs the same steps inside Jober, bypassing n8n. Use it before deploying, or when the workflow is paused. |
| **Activate / Pause** | Turns the workflow on or off in n8n. |
| **n8n** | Deep link straight into the workflow in the n8n editor. |
| **Runs** | Recent executions with status and duration, read from n8n. |
| **Edit** | Change the config and push the update to n8n. |
| **Delete** | Remove from Jober, and optionally delete the workflow in n8n too. |

The card shows the last result summary and any error, so you can see what happened without opening n8n.

---

## 5. The executor endpoint

All steps call one endpoint:

```
POST /api/automation/execute
X-Jober-Secret: <your shared secret>

{ "automationId": "auto_…", "action": "search_jobs", "options": { "minScore": 80 } }
```

Returns:

```json
{
  "ok": true,
  "action": "search_jobs",
  "summary": "4 jobs at 80%+ from 4/5 platforms.\n• 98% — …",
  "changed": 4,
  "data": { "found": 12, "qualified": 4, "jobIds": ["job_…"] }
}
```

`summary` is what the notify node sends. `changed` drives the optional IF gate.

| Action | Options |
|---|---|
| `search_jobs` | `keywords`, `location`, `remoteOnly`, `minScore` |
| `prepare_applications` | `minScore`, `limit` |
| `sync_gmail` | `days` |
| `alert_interviews` | `days` |
| `sync_notion` | `direction`: `push` \| `pull` \| `both` |
| `pipeline_digest` | — |
| `prefill_ready` | — (needs `JOBER_BROWSER_URL`) |

Actions that depend on an integration you have not configured say so plainly rather than reporting a
silent success.

You can call this endpoint from your own n8n workflows too — it is a normal authenticated API.

---

## 6. Notification setup

| Channel | What to paste |
|---|---|
| **Discord** | Server Settings → Integrations → Webhooks → New Webhook → Copy URL |
| **Slack** | Create an Incoming Webhook app, copy the `https://hooks.slack.com/services/…` URL |
| **Telegram** | Bot token from `@BotFather`, plus your chat ID (message `@userinfobot` to get it) |
| **Any webhook** | Your URL. Receives `{ automation, summary, changed, data }` |

No n8n credential is needed for any of these — they are plain HTTP nodes.

---

## 7. Manual route (no API key)

If you would rather not give Jober an API key, the original path still works:
**Settings → n8n → Download workflow**, then import the JSON into n8n yourself. You get the search
bridge, prefill driver and the Gmail/Notion schedules, but you manage activation by hand.

---

## 8. Testing

```bash
npm run test:automations
```

66 assertions against a mock n8n that enforces the **real** n8n public-API schema
(`additionalProperties: false` on workflow, node and settings objects; required fields; enum values;
real `scheduleTrigger` / `webhook` / `httpRequest` parameter names). It deploys all eight recipes,
checks graph integrity, fires a webhook run end-to-end into Jober, and exercises pause / resume /
edit / delete and executor auth.

A real n8n cannot be installed in this sandbox — its `xlsx` dependency is fetched from
`cdn.sheetjs.com`, which is not reachable here. The mock validates the payload contract, which is
where workflow pushes actually fail; the first run against your own instance is still worth watching.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| `The API key was rejected` | Create a fresh key in n8n → Settings → n8n API. Keys are shown once. |
| `No n8n API at that address` | Use the instance root, not a `/webhook/…` URL. `/api/v1` is appended for you. |
| `Could not reach n8n` | Check the URL resolves **from the Jober server**. In Docker use `http://n8n:5678`. |
| Run now → `fetch failed` | n8n cannot reach Jober. Set **Jober public URL** to an address n8n can resolve. |
| Run now → `webhook returned 404` | The automation is paused, or n8n was restarted. Press **Activate**. |
| `n8n rejected the workflow payload` | Re-deploy. Jober strips disallowed keys, so this usually means an old n8n version — 1.75+ is expected. |
| Automation runs but nothing is notified | The IF gate only passes when `changed > 0`. Turn off *only when something changed* to always send. |
| Steps say "Gmail is not connected" | Configure Settings → Gmail first; the automation is working, the integration is not. |
