# Jober — command sheet

Every command below is copy-pasteable. Run them from the repo root unless stated.

> **Note on the Docker image:** the runtime image contains only the built app, not `scripts/`.
> So `npm run db:seed` works on a local checkout, but on a deployed container you seed via `curl`
> (shown in §3).

---

## 1. Run locally

```bash
# Node 22.5+ is required (Jober uses Node's built-in SQLite — nothing to compile)
node -v

npm install                 # postinstall also generates extension/filler.js
npm run dev                 # http://localhost:3000
```

Load the sample workspace (profile, 12 platforms, 8 jobs, a 5-stage pipeline):

```bash
npm run db:seed
npm run db:seed -- --reset   # wipe jobs/applications first, then reload
```

Production mode locally:

```bash
npm run build
npm start
```

> Don't run `npm run build` while `npm run dev` is live — they share `.next` and the dev server
> will start throwing `Cannot find module './NNNN.js'`. If that happens:
> `rm -rf .next && npm run dev`

---

## 2. Deploy to a VPS

### 2a. One-time server setup (Ubuntu/Debian, as root)

```bash
apt update && apt upgrade -y
apt install -y ca-certificates curl git ufw

install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] \
https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  > /etc/apt/sources.list.d/docker.list
apt update && apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw --force enable
docker --version && docker compose version
```

Point DNS A records at the VPS **before** starting Caddy: `jober.`, `n8n.`, `browser.yourdomain.com`.

### 2b. Get the code and generate secrets

```bash
cd /opt
git clone <your-repo-url> jober && cd jober

cp .env.example .env

# Print the values, then paste them into .env
cat <<EOF
JOBER_APP_SECRET=$(openssl rand -hex 32)
N8N_ENCRYPTION_KEY=$(openssl rand -hex 32)
JOBER_ACCESS_TOKEN=$(openssl rand -hex 24)
JOBER_BROWSER_SECRET=$(openssl rand -hex 24)
VNC_PASSWORD=$(openssl rand -base64 18)
N8N_PASSWORD=$(openssl rand -base64 18)
EOF

nano .env
```

Three vars are **hard-required** — compose refuses to start without them:
`JOBER_APP_SECRET`, `N8N_ENCRYPTION_KEY`, `N8N_PASSWORD`.

Also set `JOBER_PUBLIC_URL`, `BROWSER_PUBLIC_URL`, `JOBER_DOMAIN`, `N8N_DOMAIN`, `BROWSER_DOMAIN`,
`N8N_HOST`, `N8N_PROTOCOL=https`, `N8N_EDITOR_BASE_URL`, `N8N_WEBHOOK_URL`, `TZ`.

Validate before launching:

```bash
docker compose config >/dev/null && echo "compose config OK"
```

### 2c. Launch

```bash
# app + n8n only
docker compose up -d --build

# everything: + live prefill browser + automatic HTTPS
docker compose --profile browser --profile proxy up -d --build

docker compose ps
docker compose logs -f jober
```

### 2d. First login

```bash
# Token gate is on when JOBER_ACCESS_TOKEN is set. Open this once in your browser:
echo "https://jober.yourdomain.com/?token=$(grep '^JOBER_ACCESS_TOKEN=' .env | cut -d= -f2)"
```

It sets a 30-day cookie; later visits need no token.

---

## 3. Seed / inspect a deployed instance

`scripts/` isn't in the runtime image, so use the API:

```bash
TOKEN=$(grep '^JOBER_ACCESS_TOKEN=' .env | cut -d= -f2)
URL=$(grep '^JOBER_PUBLIC_URL=' .env | cut -d= -f2)

# load sample workspace
curl -s -X POST "$URL/api/seed?token=$TOKEN" \
  -H 'Content-Type: application/json' -d '{"reset":true}'

# check the numbers
curl -s "$URL/api/stats?token=$TOKEN" | python3 -m json.tool | head -30

# clear jobs, applications, CVs, emails and chats
# (keeps profiles, providers, platforms and all settings/keys)
curl -s -X DELETE "$URL/api/seed?token=$TOKEN"
```

---

## 4. Wire n8n

```bash
# 1. Open n8n and log in with N8N_USER / N8N_PASSWORD
echo "https://n8n.yourdomain.com"
```

2. In Jober: **Settings → n8n → Download workflow** (already contains your callback URL + secret).
3. In n8n: **Workflows → Import from File** → pick the JSON.
4. Copy the two webhook **Production URLs** back into Jober → Settings → n8n:
   - `Jober: search jobs` → **Job search webhook**
   - `Jober: prefill application` → **Application prefill webhook**
5. Set **Jober public URL**, enable n8n, **Save**, then **Activate** the workflow in n8n.

Test each path:

```bash
TOKEN=$(grep '^JOBER_ACCESS_TOKEN=' .env | cut -d= -f2)
URL=$(grep '^JOBER_PUBLIC_URL=' .env | cut -d= -f2)

for EV in job.search gmail.sync notion.sync; do
  echo "--- $EV ---"
  curl -s -X POST "$URL/api/n8n/trigger?token=$TOKEN" \
    -H 'Content-Type: application/json' \
    -d "{\"event\":\"$EV\",\"payload\":{\"test\":true}}"
  echo
done
```

Regenerate the shareable placeholder template (needs a running Jober):

```bash
npm run workflow:export
JOBER_URL=https://jober.yourdomain.com npm run workflow:export
```

---

## 4b. Automations (build workflows from the UI)

No commands needed — it is all in the browser:

1. n8n → **Settings → n8n API → Create an API key**, copy it.
2. Jober → **Automations → Set up** → paste the n8n URL + key → **Connect to n8n**.
3. Pick a recipe → set the schedule → **Create & activate in n8n**.

Check the connection from the shell:

```bash
TOKEN=$(grep '^JOBER_ACCESS_TOKEN=' .env | cut -d= -f2)
URL=$(grep '^JOBER_PUBLIC_URL=' .env | cut -d= -f2)

curl -s "$URL/api/n8n/api/status?token=$TOKEN" | python3 -m json.tool
curl -s "$URL/api/automations?token=$TOKEN" | python3 -c \
  "import json,sys; [print(a['name'], '| active:', a['active'], '|', a['n8nWorkflowId']) for a in json.load(sys.stdin)['automations']]"
```

Test the whole pipeline against a schema-faithful mock n8n:

```bash
npm run test:automations        # 66 assertions
```

Check the AI provider catalog, the Curiosity LLM Router, Azure OpenAI and the local-server presets
against mock backends (needs Jober serving on :3000):

```bash
npm run test:catalog            # 73 assertions
npm run test:providers          # 51 assertions — dead/slow endpoints, missing/undecryptable keys
```

If **Run now** says `fetch failed`, n8n cannot reach Jober — set **Jober public URL** in
Settings → n8n to an address your n8n can resolve.

## 5. Live prefill browser

```bash
docker compose --profile browser up -d --build
docker compose logs jober-browser | grep -E "Xvfb|x11vnc|listening"

curl -s https://browser.yourdomain.com/health
# expect {"ok":true,"service":"jober-browser","sessions":0,...}
```

`/vnc.html` returning 503 means the `novnc` package didn't install — rebuild the image.
**Always set `VNC_PASSWORD`**; without it the desktop is unauthenticated.

---

## 6. Chrome extension (on your laptop)

```bash
git clone <your-repo-url> jober && cd jober
npm install                  # generates extension/filler.js
npm run build:extension      # regenerate after editing src/lib/autofill.ts
npm run icons                # re-render PNG icons (pure Python, no deps)
```

Then `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select `extension/`.
Paste a Jober review link into the popup once, then click **Fill this page** on any application form.

---

## 7. Verify / test

```bash
npm run typecheck            # tsc --noEmit
npm run build                # production build
npm run test:autofill        # 24 assertions on a synthetic messy ATS form

# against a real application (grab the token from the review URL /apply/<token>)
JOBER_URL=http://localhost:3000 JOBER_TOKEN=<autofill-token> npm run test:autofill

# syntax-check the extension
node --check extension/filler.js
node --check extension/popup.js
node --check extension/background.js
```

Smoke-test every page and API:

```bash
for P in / /dashboard /jobs /applications /inbox /settings \
         /api/bootstrap /api/stats /api/jobs /api/applications; do
  printf "%-24s %s\n" "$P" "$(curl -s -o /dev/null -w '%{http_code}' localhost:3000$P)"
done
```

---

## 8. Backups

```bash
mkdir -p /opt/backups

# back up (the two files that matter: jober.db and .app-secret)
docker compose exec -T jober sh -c 'cd /data && tar cz jober.db .app-secret' \
  > /opt/backups/jober-$(date +%F).tar.gz

# restore
docker compose stop jober
cat /opt/backups/jober-2026-01-15.tar.gz | docker compose exec -T jober tar xz -C /data
docker compose start jober
```

Nightly cron (`crontab -e` — note the escaped `\%`):

```
30 3 * * * cd /opt/jober && docker compose exec -T jober sh -c 'cd /data && tar cz jober.db .app-secret' > /opt/backups/jober-$(date +\%F).tar.gz
0 4 * * 0 find /opt/backups -name 'jober-*.tar.gz' -mtime +30 -delete
```

> Losing `.app-secret` / `JOBER_APP_SECRET` makes every stored API key unreadable. Keep a copy off-box.
> Also back up the `n8n-data` volume — its credentials are encrypted with `N8N_ENCRYPTION_KEY`.

---

## 9. Update / restart / teardown

```bash
cd /opt/jober
git pull
docker compose --profile browser --profile proxy up -d --build

docker compose restart jober
docker compose logs -f --tail=100 jober

docker compose down                    # stop, KEEP data volumes
docker compose down -v                 # stop and DELETE all data — destructive
```

SQLite migrations are additive and run automatically at startup.

---

## 10. Run without Docker

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt install -y nodejs
node -v                                  # must be >= 22.5

cd /opt/jober
npm ci
npm run build

export JOBER_DATA_DIR=/var/lib/jober
set -a && . ./.env && set +a             # load .env into the environment
npm start
```

systemd:

```bash
useradd -r -s /usr/sbin/nologin jober
mkdir -p /var/lib/jober && chown jober:jober /var/lib/jober

cat > /etc/systemd/system/jober.service <<'UNIT'
[Unit]
Description=Jober
After=network.target

[Service]
Type=simple
User=jober
WorkingDirectory=/opt/jober
EnvironmentFile=/opt/jober/.env
Environment=NODE_ENV=production
ExecStart=/usr/bin/npx next start -H 0.0.0.0 -p 3000
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload && systemctl enable --now jober
systemctl status jober
journalctl -u jober -f
```

Behind nginx, **disable buffering for the chat SSE stream**:

```nginx
location /api/chat {
    proxy_pass http://127.0.0.1:3000;
    proxy_buffering off;
    proxy_read_timeout 300s;
}
```

---

## 11. Quick diagnostics

```bash
# is the token gate blocking you?
curl -s -o /dev/null -w "%{http_code}\n" https://jober.yourdomain.com/api/stats
# 401 = need ?token=…   200 = gate off or cookie present

# read the n8n shared secret (browser-only endpoint — must send this header)
curl -s -H 'Sec-Fetch-Site: same-origin' localhost:3000/api/settings/secret

# which platforms are failing?
curl -s "localhost:3000/api/bootstrap" | python3 -c \
  "import json,sys; [print(p['name'], p['enabled'], p['adapter']) for p in json.load(sys.stdin)['platforms']]"

# container health
docker compose ps
docker inspect --format='{{.State.Health.Status}}' $(docker compose ps -q jober)

# disk / volume usage
docker system df
docker volume ls | grep jober
```

| Symptom | Command / fix |
|---|---|
| `Cannot find module './NNNN.js'` in dev | `rm -rf .next && npm run dev` |
| `node:sqlite` unavailable | Node < 22.5 — upgrade to Node 22 LTS |
| compose won't start | `docker compose config` — a `:?` var is missing in `.env` |
| chat arrives all at once | proxy buffering SSE — `proxy_buffering off` / Caddy `flush_interval -1` |
| n8n callback `400` | secret mismatch — re-download the workflow from Settings |
| `/vnc.html` → 503 | `docker compose build --no-cache jober-browser` |
| stored keys unreadable | `.app-secret` didn't come across with the backup |
