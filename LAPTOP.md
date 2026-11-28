# Running Jober on your laptop

Verified end-to-end from a fresh clone: install → seed → automations → extension → tests.

> **Read this first — the one thing that bites people.**
> If Jober runs on your **laptop** and n8n runs on your **VPS**, n8n cannot call back into your laptop.
> Your laptop has no public address, so scheduled runs will fail with `fetch failed`.
> Pick one of the three setups in [§5](#5-laptop--vps-n8n-read-this) before wiring automations.

---

## 1. Install Node 22.5 or newer

Jober uses Node's built-in SQLite, so there is nothing to compile — but it needs a recent Node.

```bash
node -v      # must print v22.5.0 or higher
```

If it is older or missing:

**macOS**
```bash
brew install node@22
brew link --overwrite --force node@22
```

**Windows (PowerShell)**
```powershell
winget install OpenJS.NodeJS.LTS
# close and reopen PowerShell, then: node -v
```

**Ubuntu / Debian**
```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
```

Any OS, via nvm:
```bash
nvm install 22 && nvm use 22
```

---

## 2. Clone and run

```bash
git clone -b arena/f42a1af8-linkden https://github.com/Evilcurious/linkden.git jober
cd jober
npm install
npm run dev
```

Open **http://localhost:3000**.

`npm install` also generates `extension/filler.js` automatically — you will need that in §4.

Load the sample workspace so there is something to look at:

```bash
npm run db:seed
```

That gives you 1 profile, 12 platforms, 8 ranked jobs and a 5-stage application pipeline. Every row is
badged `sample`; wipe it any time from **Settings → Behaviour & data**.

**Different port?** The npm scripts pin 3000. To use another:

```bash
npx next dev -H 127.0.0.1 -p 3100
JOBER_URL=http://localhost:3100 npm run db:seed
```

---

## 3. Set it up in the browser

1. **Settings → Profile** — your details, skills, experience, target roles.
2. **Settings → AI providers** — add one key (OpenAI, Claude, Gemini, Groq, OpenRouter, DeepSeek,
   Ollama…). Press **Test connection**. Without a key Jober still works in rule-based mode.
3. **Settings → Job platforms** — **Install starter set** (Remotive, Arbeitnow, Himalayas, Jobicy are
   all key-free), then add your own boards by name + URL.
4. **Chat** — *"find remote backend jobs and rank them"*, then *"apply to the top 3"*.
5. Review each CV, press **Approve & prefill**, open the review link.

---

## 4. Load the Chrome extension (laptop only)

This is the part that only makes sense on your laptop — it fills forms in *your* browser.

```bash
# from the jober folder — already done if you ran npm install
npm run build:extension
```

Then in Chrome:

1. Go to `chrome://extensions`
2. Turn on **Developer mode** (top right)
3. Click **Load unpacked**
4. Select the **`extension/`** folder inside your cloned repo

Pin the gold **J.** icon. Open any Jober review link (`/apply/<token>`), paste it into the extension
popup once, then on any application form click **Fill this page** — or right-click →
*Fill this application with Jober*.

No extension? The review page also has a **bookmarklet** you drag to your bookmarks bar. Same engine,
zero install.

Both never touch password/file fields or legal consent checkboxes, and never submit the form.

---

## 5. Laptop + VPS n8n (read this)

n8n needs to reach Jober over HTTP. Your laptop is not reachable from the internet, so choose:

### Option A — run Jober on the VPS too *(recommended)*

Automations then work unattended, which is the whole point. Follow [DEPLOY.md](DEPLOY.md). Keep the
laptop for the Chrome extension only — it talks to the VPS URL, so it works fine.

In the extension popup, paste your VPS review link (`https://jober.example.com/apply/<token>`).

### Option B — laptop Jober + VPS n8n, via a tunnel

Give your laptop a temporary public URL and point n8n at it:

```bash
# Cloudflare quick tunnel (no account needed)
cloudflared tunnel --url http://localhost:3000

# or ngrok
ngrok http 3000
```

Copy the `https://…` URL it prints, then in Jober set
**Settings → n8n → Jober public URL** to that URL. Now n8n can reach you.

Caveats: the URL changes each restart (update the setting when it does), and your laptop must stay
awake. Fine for testing, not for a daily 08:00 job hunt.

### Option C — laptop only, no n8n

Everything except scheduled automation works locally:

- Chat, search, scoring, CV tailoring, reviews
- Prefill via bookmarklet or extension
- Gmail and Notion sync on demand
- **Automations → Test** runs a recipe's steps inside Jober, no n8n involved

Create automations as **Save as draft**, then press **Test** to run them. Deploy them for real once
Jober is on the VPS.

---

## 6. Connect the Automations page to your VPS n8n

Works from the laptop regardless of where Jober runs — this is an outbound call.

1. In n8n: **Settings → n8n API → Create an API key**, copy it.
2. In Jober: **Automations → Set up**
   - **n8n URL**: `https://n8n.example.com` (your VPS — *not* `http://n8n:5678`, that only works
     inside the Docker network)
   - **n8n API key**: paste it
3. **Connect to n8n** → expect *"Connected to n8n. N workflows visible."*
4. Pick a recipe → **Create & activate in n8n**.

If you are on Option B or C, remember the callback direction still needs §5.

Check it from the shell:

```bash
curl -s localhost:3000/api/n8n/api/status | python3 -m json.tool
```

---

## 7. Useful laptop commands

```bash
npm run dev                  # dev server, hot reload
npm run build && npm start   # production mode locally
npm run typecheck            # tsc --noEmit
npm run test:autofill        # 24 assertions on the fill engine
npm run test:automations     # 66 assertions against a mock n8n API
npm run build:extension      # regenerate extension/filler.js after editing autofill.ts
npm run db:seed              # load sample data
npm run db:seed -- --reset   # wipe jobs/apps, then reload
```

Test the fill engine against a real application:

```bash
JOBER_URL=http://localhost:3000 JOBER_TOKEN=<token-from-/apply/URL> npm run test:autofill
```

---

## 8. Where your data lives

```
jober/
  data/jober.db        ← everything: profiles, jobs, applications, settings
  data/.app-secret     ← decrypts your stored API keys
```

Both are gitignored. **Back up both together** — without `.app-secret` your saved provider keys are
unreadable. To move to the VPS, copy these two files into the `jober-data` volume.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| `node:sqlite` unavailable / `ExperimentalWarning` | The warning is normal. An *error* means Node < 22.5 — upgrade. |
| `Cannot find module './NNNN.js'` | You ran `npm run build` while `npm run dev` was live. `rm -rf .next && npm run dev` |
| Port 3000 in use | `npx next dev -H 127.0.0.1 -p 3100` |
| Extension fills nothing | Re-run `npm run build:extension`, then press the reload arrow on `chrome://extensions` |
| Extension: "could not load payload" | The review link must be reachable from your browser. Use the VPS URL if Jober is deployed there. |
| Automation → `fetch failed` | n8n cannot reach your laptop. See §5. |
| `ECONNREFUSED` connecting to n8n | Use your public n8n URL from the laptop, not `http://n8n:5678` |
| All platforms return `fetch failed` | Your network blocks those APIs, or they changed. Jober falls back to sample data so you can still test the flow. |
