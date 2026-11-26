# Deploying Jober to a VPS

This guide takes a fresh Ubuntu/Debian VPS to a running, HTTPS-protected Jober with n8n automation,
a Notion mirror, Gmail tracking and the live prefill browser.

**Sizing:** 2 vCPU / 4 GB RAM / 40 GB disk is comfortable for app + n8n. Add ~1 GB RAM if you also run
the remote browser (each Chromium tab is ~250 MB). 1 vCPU / 2 GB works for app-only.

---

## 1. Server prep

```bash
ssh root@your-vps

apt update && apt upgrade -y
apt install -y ca-certificates curl git ufw

# Docker + compose plugin
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] \
  https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  > /etc/apt/sources.list.d/docker.list
apt update && apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
```

**DNS:** point three A records at the VPS — `jober.example.com`, `n8n.example.com`,
`browser.example.com`. Caddy needs these resolving before it can issue certificates.

## 2. Get the code and configure

```bash
cd /opt
git clone <your-fork> jober && cd jober

cp .env.example .env
nano .env
```

Generate the secrets:

```bash
echo "JOBER_APP_SECRET=$(openssl rand -hex 32)"
echo "N8N_ENCRYPTION_KEY=$(openssl rand -hex 32)"
echo "JOBER_ACCESS_TOKEN=$(openssl rand -hex 24)"
echo "JOBER_BROWSER_SECRET=$(openssl rand -hex 24)"
echo "VNC_PASSWORD=$(openssl rand -base64 18)"
```

Minimum values to set in `.env`:

```ini
JOBER_APP_SECRET=<generated>          # back this up — it decrypts your stored API keys
JOBER_ACCESS_TOKEN=<generated>        # locks the UI; remove only on a private network
JOBER_PUBLIC_URL=https://jober.example.com
N8N_ENCRYPTION_KEY=<generated>
N8N_PASSWORD=<strong password>
N8N_HOST=n8n.example.com
N8N_PROTOCOL=https
N8N_EDITOR_BASE_URL=https://n8n.example.com
N8N_WEBHOOK_URL=https://n8n.example.com/
BROWSER_PUBLIC_URL=https://browser.example.com
JOBER_BROWSER_SECRET=<generated>
VNC_PASSWORD=<generated>
JOBER_DOMAIN=jober.example.com
N8N_DOMAIN=n8n.example.com
BROWSER_DOMAIN=browser.example.com
TZ=Asia/Karachi
```

> `BROWSER_PUBLIC_URL` must be reachable **from your laptop**, not just from the containers — that's
> the link you open to review the filled form.

## 3. Launch

```bash
# app + n8n only
docker compose up -d --build

# everything, including the live browser and automatic HTTPS
docker compose --profile browser --profile proxy up -d --build

docker compose ps
docker compose logs -f jober
```

First build takes a few minutes. Caddy obtains certificates automatically on first request.

## 4. First login

Open `https://jober.example.com/?token=<JOBER_ACCESS_TOKEN>`.

The token sets an HTTP-only cookie valid for 30 days. Subsequent visits need no token. Without it you
get a lock screen.

Only these routes bypass the token gate, and each authenticates itself:

| Route | How it authenticates |
|---|---|
| `/api/n8n/callback` | Shared secret in the JSON body |
| `/api/autofill/<token>/payload`, `/report` | The 32-char per-application token in the URL |
| `/api/gmail/callback` | OAuth `state` parameter |
| `/api/gmail/sync`, `/api/notion/sync` | `X-Jober-Secret` header, verified against the stored secret |

The `X-Jober-Secret` bypass is deliberately limited to those two sync routes. A blanket header bypass
would let anyone reach `/api/settings/secret` and read the secret that protects your callbacks.

`/api/settings/secret` additionally requires `Sec-Fetch-Site: same-origin`, so only your own browser
tab can read it — curl, n8n and cross-site scripts get `403`.

## 5. Configure the app

In **Settings**:

1. **Profile** — your details. Or run `docker compose exec jober npx next --help` … simpler: click
   **Load sample workspace** on the Dashboard first to see the shape, then replace it.
2. **AI providers** — add a key, **Test connection**, mark it active.
3. **Job platforms** — **Install starter set**, enable what you want, add your own boards.
4. **Notion** — token + parent page ID → **Create database** → **Push jobs now**.
5. **Gmail** — OAuth client or IMAP app password → **Test connection** → **Sync inbox now**.

## 6. Wire n8n

```
https://n8n.example.com   →  login with N8N_USER / N8N_PASSWORD
```

1. In Jober: **Settings → n8n → Download workflow**. The file already contains your callback URL and
   shared secret.
2. In n8n: **Workflows → Import from File** → pick the JSON.
3. Open the two webhook nodes and copy their **Production URL**:
   - `Jober: search jobs` → paste into Jober's **Job search webhook**
   - `Jober: prefill application` → paste into Jober's **Application prefill webhook**
4. Set **Jober public URL** in Jober to `https://jober.example.com`, enable n8n, **Save**.
5. **Activate** the workflow in n8n. The Gmail (30 min) and Notion (hourly) schedules start immediately.
6. Back in Jober, click **Test the bridge → Search / Gmail / Notion** to confirm each path.

If n8n runs in the same compose stack, you can use `http://jober:3000` for internal calls, but the
generated workflow uses your public URL so it also works with an external n8n.

### Scheduled endpoints and auth

The generated workflow sends `X-Jober-Secret: <your shared secret>` on the Gmail and Notion calls.
That header satisfies both the access-token middleware and the endpoint's own authorisation check, so
schedules work even with `JOBER_ACCESS_TOKEN` set.

## 7. Live prefill browser

With `--profile browser` running:

```bash
curl -s https://browser.example.com/health
# {"ok":true,"service":"jober-browser","sessions":0,...}
```

Approve a CV in Jober → n8n calls the browser service → it opens the real form, fills it, and calls
back with a `liveUrl`. The application card shows **Live remote browser**; opening it brings that tab
to the front and loads the noVNC desktop, where you review, attach the CV and submit.

**Harden it:**

- `VNC_PASSWORD` must be set. Without it the desktop is unauthenticated.
- Prefer an allowlist or VPN over public exposure. With Caddy you can add:

  ```
  {$BROWSER_DOMAIN} {
      @blocked not remote_ip 203.0.113.0/24 198.51.100.7
      respond @blocked "Forbidden" 403
      reverse_proxy jober-browser:8080
  }
  ```

- Sessions auto-expire after `BROWSER_SESSION_TTL_MINUTES` (default 45) and are capped at
  `BROWSER_MAX_SESSIONS` (default 4).

**First-run check.** The browser image pulls Playwright's bundled Chromium at build time, so the first
`--build` needs outbound access to `mcr.microsoft.com` and the Playwright CDN. Verify the desktop came
up before relying on it:

```bash
docker compose logs jober-browser | grep -E "Xvfb|x11vnc|listening"
curl -s https://browser.example.com/health
```

You should see Xvfb start, x11vnc bind 5900, and the API listening on 8080. If `/vnc.html` returns 503,
the `novnc` package didn't install — rebuild the image.

**No browser service?** The bookmarklet and Chrome extension fill forms in your own browser with no
server-side browser at all. That path needs zero extra infrastructure, and it is the one verified
end-to-end (24 assertions against live payloads). Prefer it unless you specifically need the
server-side live view.

## 8. Chrome extension (optional)

On your laptop:

```bash
git clone <your-fork> jober && cd jober
npm install                 # postinstall generates extension/filler.js
```

`chrome://extensions` → enable **Developer mode** → **Load unpacked** → select `extension/`.
Paste a Jober review link into the popup once; after that, open any application form and click
**Fill this page** (or right-click → *Fill this application with Jober*).

## 9. Backups

Everything lives in two Docker volumes. The critical files are `jober.db` and `.app-secret`.

```bash
mkdir -p /opt/backups

docker compose exec jober sh -c 'cd /data && tar cz jober.db .app-secret' \
  > /opt/backups/jober-$(date +%F).tar.gz
```

Restore:

```bash
docker compose stop jober
cat /opt/backups/jober-2026-01-15.tar.gz | docker compose exec -T jober tar xz -C /data
docker compose start jober
```

Cron it:

```bash
crontab -e
# 30 3 * * * cd /opt/jober && docker compose exec -T jober sh -c 'cd /data && tar cz jober.db .app-secret' > /opt/backups/jober-$(date +\%F).tar.gz
# 0 4 * * 0 find /opt/backups -name 'jober-*.tar.gz' -mtime +30 -delete
```

Also back up the `n8n-data` volume — it holds your workflow credentials, encrypted with
`N8N_ENCRYPTION_KEY`.

> **Losing `JOBER_APP_SECRET` or `.app-secret` makes every stored API key unreadable.** You'd have to
> re-enter them. Keep a copy off-box.

## 10. Updates

```bash
cd /opt/jober
git pull
docker compose --profile browser --profile proxy up -d --build
docker compose logs -f jober
```

SQLite migrations are additive and run automatically at startup.

## 11. Running without Docker

```bash
# Node 22.5+ required (built-in SQLite)
curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt install -y nodejs

cd /opt/jober
npm ci
npm run build

export JOBER_APP_SECRET=… JOBER_ACCESS_TOKEN=… JOBER_PUBLIC_URL=https://jober.example.com
export JOBER_DATA_DIR=/var/lib/jober
npm start
```

systemd unit at `/etc/systemd/system/jober.service`:

```ini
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
```

```bash
useradd -r -s /usr/sbin/nologin jober
mkdir -p /var/lib/jober && chown jober:jober /var/lib/jober
systemctl daemon-reload && systemctl enable --now jober
```

Put Caddy or nginx in front. **Disable response buffering for `/api/chat`** — it's an SSE stream.
nginx: `proxy_buffering off; proxy_read_timeout 300s;`

## Troubleshooting

| Symptom | Fix |
|---|---|
| Lock screen keeps appearing | Visit `/?token=…` once; check `JOBER_ACCESS_TOKEN` matches; cookies must be allowed |
| Chat replies arrive all at once | Reverse proxy is buffering SSE — set `flush_interval -1` (Caddy) or `proxy_buffering off` (nginx) |
| `No AI provider configured` | Settings → AI providers → add key, **Test connection**, mark active |
| Provider test fails | Check model name and base URL; Ollama needs a tool-capable model and a reachable host |
| All platforms return `fetch failed` | VPS egress/DNS blocked, or the board changed. Test one platform card; switch it to the n8n adapter |
| `node:sqlite` unavailable | Node < 22.5. Upgrade to Node 22 LTS |
| n8n callback returns 400 | Secret mismatch — re-download the workflow from Settings after any secret change |
| Notion `401` / `object_not_found` | Integration not shared with the parent page; re-share via **… → Connections** |
| Gmail `invalid_grant` | Refresh token revoked. Revoke at myaccount.google.com/permissions and reconnect |
| Gmail IMAP login fails | Needs an **app password**, not your account password; 2-Step Verification must be on |
| Live view is blank | `docker compose logs jober-browser`; confirm Xvfb started and `VNC_PASSWORD` is set |
| Autofill fills nothing | Form is in an iframe or Shadow DOM — use the review page's per-field Copy buttons |
| Stored keys unreadable after a move | `.app-secret` / `JOBER_APP_SECRET` didn't come across with the backup |

## Security checklist

- [ ] `JOBER_APP_SECRET` set to a random 32-byte hex and backed up off-box
- [ ] `JOBER_ACCESS_TOKEN` set (or the app is on a VPN / private network)
- [ ] HTTPS working on all three hostnames; port 3000/5678/8080 not publicly exposed
- [ ] `VNC_PASSWORD` set, browser host allowlisted or VPN-only
- [ ] `N8N_PASSWORD` strong; `N8N_ENCRYPTION_KEY` backed up
- [ ] `ufw` allows only 22, 80, 443
- [ ] Nightly backup of `jober.db` + `.app-secret` verified by a test restore
- [ ] Gmail scope is read-only (it is, by construction)
