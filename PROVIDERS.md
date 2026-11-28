# AI provider troubleshooting

Every provider card has **Test connection** and **Diagnose**. Diagnose probes `GET {base}/models`,
checks whether your model is actually offered, then runs a real completion — so it can tell
"wrong URL" apart from "wrong model" apart from "server down".

---

## `fetch failed` → now explains itself

Node's `fetch` throws a bare `TypeError: fetch failed`; the real reason lives in `error.cause.code`.
Jober now unwraps it. What you see instead:

| Message | Meaning | Fix |
|---|---|---|
| `Connection refused by … — nothing is listening on that port` | Service is down or wrong port | Start the service; check the port |
| `Could not resolve the hostname "…"` | DNS / typo | Fix the URL; in Docker use the service name |
| `No route to …` | Firewall or different network | Open the port; use a reachable address |
| `TLS certificate … rejected` | Bad / self-signed cert | Use a valid cert, or `http://` on a private network |
| `Protocol mismatch` | `https://` against a plain-HTTP port | Ollama is `http://` by default |
| `Timed out after Ns` | Endpoint accepted but never finished | Retry; raise `JOBER_AI_TIMEOUT_MS` |

**A 10ms failure is never a timeout** — it means the socket was refused immediately.

---

## Ollama: `http://127.0.0.1:11434/v1` fails

### The trap

`127.0.0.1` means **the machine Jober runs on**, not your laptop.

- Jober in Docker → `127.0.0.1` is the **container**. Ollama on your host is invisible to it.
- Jober on a VPS → `127.0.0.1` is the **VPS**. Ollama on your laptop is invisible to it.

Diagnose detects this and says so when Jober is containerised and the URL is loopback.

### Fix by topology

**Ollama and Jober on the same machine, no Docker**
```bash
ollama serve                 # if it is not already running
ollama pull llama3.1
curl http://127.0.0.1:11434/api/tags     # must list your models
```
Base URL `http://127.0.0.1:11434/v1` is then correct. **Leave the API key empty** — Ollama needs none.

**Jober in Docker, Ollama on the host**
```
http://host.docker.internal:11434/v1
```
On Linux add this to the `jober` service in `docker-compose.yml`:
```yaml
    extra_hosts:
      - "host.docker.internal:host-gateway"
```
Start Ollama so it accepts non-loopback connections:
```bash
OLLAMA_HOST=0.0.0.0 ollama serve
```

**Ollama on another machine on your LAN**
```
http://192.168.1.20:11434/v1
```
Run `OLLAMA_HOST=0.0.0.0 ollama serve` there and allow port 11434 through its firewall.

**Ollama as a compose service** — add to `docker-compose.yml`:
```yaml
  ollama:
    image: ollama/ollama:latest
    restart: unless-stopped
    volumes: [ollama-models:/root/.ollama]
    ports: ["11434:11434"]
    networks: [jober]
```
Then use base URL `http://ollama:11434/v1`, and pull a model once:
```bash
docker compose exec ollama ollama pull llama3.1
```

### Model choice matters

Jober's agent uses tool calling. Pick a tool-capable model: `llama3.1`, `qwen2.5`, `mistral`.
Very small models often ignore tools — Jober still works, but falls back to simpler behaviour.

---

## `Empty response` → now explains itself

This was the more interesting bug. A HTTP 200 arrived, but `choices[0].message.content` was empty.

### Cause 1 — the test's token budget was too small *(the actual bug)*

The old test sent `max_tokens: 20`. A **reasoning model** spends those tokens thinking, emits its
prose in `reasoning_content`, and returns `content: null` with `finish_reason: "length"`. The result
looked like a dead endpoint when the endpoint was fine.

**Fixed:** the test now sends **512** tokens (`JOBER_TEST_MAX_TOKENS` to override), and Jober reads
`reasoning_content` / `reasoning` as a fallback for real work.

Your `deepseek-v4.1-flash-free` at 24.5s is very likely this: a slow free proxy fronting a reasoning
model. Re-test — it should pass now.

### Cause 2 — an error hidden inside a HTTP 200

Some gateways return `{"error": {...}}` with status 200. Jober now surfaces that message instead of
calling it "Empty response".

### Cause 3 — HTML instead of JSON

A login page or proxy error page. Now reported as *"The endpoint returned an HTML page instead of
JSON"* with a reminder that the base URL should be the API root (`https://host/v1`), not the website.

### Cause 4 — content as an array of blocks

Some servers return `content: [{type:"text", text:"…"}]`. Now parsed correctly.

### What you see now

```
The model stopped at the 512-token limit before writing an answer (finish_reason: length).
→ This is typical of reasoning models — they spend the budget thinking…
```

If a model still returns reasoning but no answer, Diagnose says so plainly rather than reporting a
false pass. Switch to a non-reasoning model, or raise the token budget.

---

## About `https://100milionseek.top/v1`

Third-party "free" gateways are frequently slow, queued, rate-limited, or fronted by a login page.
Jober cannot make them reliable. If Diagnose shows the host reachable and the model listed but
completions keep timing out, the endpoint is the problem — add a second provider (Groq and OpenRouter
have generous free tiers) and make that one active.

Also: a key sent to an unknown proxy is visible to its operator. Do not reuse a key you use elsewhere.

---

## Useful environment variables

| Variable | Default | Purpose |
|---|---|---|
| `JOBER_AI_TIMEOUT_MS` | `120000` | Per-request timeout for provider calls |
| `JOBER_TEST_MAX_TOKENS` | `512` | Completion budget used by Test connection |

---

## Diagnose from the shell

```bash
# full report for a provider
curl -s -X POST localhost:3000/api/providers/<providerId>/diagnose | python3 -m json.tool

# just the model list, straight from the endpoint
curl -s http://127.0.0.1:11434/v1/models | python3 -m json.tool

# is Ollama alive at all?
curl -s http://127.0.0.1:11434/api/tags
```

Regression suite:

```bash
npm run test:providers     # 24 assertions covering both failures and 8 other shapes
```
