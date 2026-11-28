# AI provider troubleshooting

Every provider card has **Test connection** and **Diagnose**. Diagnose probes `GET {base}/models`,
checks whether your model is actually offered, then runs a real completion — so it can tell
"wrong URL" apart from "wrong model" apart from "server down".

---

## OpenRouter: `Authentication rejected (401) — Missing Authentication header`

```json
{"error":{"message":"Missing Authentication header","code":401}}
```

**This is not a wrong, expired or out-of-credit key.** OpenRouter says *missing* because the
request arrived with **no `Authorization` header at all**. A key that is present but wrong gets a
different reply (`Invalid API key` / `User not found`). So the question is not "is my key good?"
but "why did Jober send no key?"

There are exactly two reasons, and the provider card now tells them apart:

| Card shows | Meaning | Fix |
|---|---|---|
| `no key` | No key was ever saved for this provider | Edit the provider and paste the key |
| `stored, cannot decrypt` | A key **is** saved, but this app secret cannot open it | Restore the secret, or paste the key again |

### Cause 1 — no key saved

The edit dialog's API key field is **blank on purpose**: leaving it blank keeps the stored key
rather than erasing it. If the provider was created without a key (or the key was pasted into the
wrong field), it stays empty. Open **Settings → AI providers → Edit**, paste your OpenRouter key
from <https://openrouter.ai/keys> (it starts `sk-or-v1-`), save, then **Test connection**.

Jober now checks this *before* making a request, so you get:

> `openrouter: no API key is stored for this provider, so the request would be sent without an Authorization header.`

instead of a confusing 401 — and nothing is sent over the network.

### Cause 2 — the encryption secret changed

Keys are encrypted with AES-256-GCM using `JOBER_APP_SECRET`, or the auto-generated
**`data/.app-secret`** when that variable is unset. If the secret changes, every stored key becomes
unreadable — and an unreadable key is sent as *no* key.

This happens when:

- `data/jober.db` was copied to a new install **without** `data/.app-secret` (release archives
  deliberately exclude `data/`, so a fresh install generates a *new* secret);
- `JOBER_APP_SECRET` was set, changed, or removed between restarts;
- the container was recreated with a fresh volume for `data/`;
- the database was restored from a backup that did not include the secret.

Fix, in order of preference:

1. **Restore the original secret.** Put the old `data/.app-secret` back next to `jober.db`, or set
   `JOBER_APP_SECRET` to its original value, and restart. All keys become readable again.
2. **Re-enter the keys.** If the secret is gone for good, open each provider and paste its key again.
   The old ciphertext is useless, but nothing else is lost — jobs, applications and CVs are plaintext.

> **Back up `data/jober.db` and `data/.app-secret` together.** Either one alone is not a backup of
> your credentials.

### Confirming which case you have

**Diagnose** now has an explicit **API key** check:

- `Stored and decrypted successfully` → the key is fine; a 401 then really is about the key itself.
- `A key is stored but cannot be decrypted with the current app secret` → cause 2.
- `No key stored — requests would carry no Authorization header` → cause 1.

```bash
curl -s localhost:3000/api/providers | python3 -c "import json,sys; [print(p['label'], p['apiKeyStatus']) for p in json.load(sys.stdin)['providers']]"
# unset | ok | undecryptable
```

While no usable key exists, Jober reports **AI off** and uses its deterministic engine (heuristic
matching, profile-rendered CVs, rule-based ATS review) instead of failing every action.

---

## The catalog

28 presets, grouped in **Settings → AI providers**. Every preset is just a base URL, a protocol
family and a key hint — so anything OpenAI-, Anthropic- or Gemini-compatible works, including
endpoints not listed here (use **Custom**).

**Most used**

| Provider | Base URL | Notes |
|---|---|---|
| OpenAI | `https://api.openai.com/v1` | |
| Anthropic | `https://api.anthropic.com/v1` | Best CV prose |
| Google Gemini | `https://generativelanguage.googleapis.com/v1beta` | Native Gemini protocol |
| Groq | `https://api.groq.com/openai/v1` | Cheapest fast scoring |
| OpenRouter | `https://openrouter.ai/api/v1` | One key, hundreds of models |
| DeepSeek | `https://api.deepseek.com/v1` | Cheap bulk scoring |

**More hosted providers**

| Provider | Base URL | Gotcha |
|---|---|---|
| Mistral | `https://api.mistral.ai/v1` | |
| Together | `https://api.together.ai/v1` | `api.together.xyz` also works |
| xAI Grok | `https://api.x.ai/v1` | |
| Cerebras | `https://api.cerebras.ai/v1` | Very high throughput |
| Fireworks | `https://api.fireworks.ai/inference/v1` | Path is `/inference/v1`, not `/v1` |
| DeepInfra | `https://api.deepinfra.com/v1/openai` | Path is `/v1/openai`, in that order |
| Moonshot Kimi | `https://api.moonshot.ai/v1` | China accounts: `api.moonshot.cn` |
| Z.AI (GLM) | `https://api.z.ai/api/paas/v4` | Path is `/api/paas/v4` |
| Alibaba Qwen | `https://dashscope-intl.aliyuncs.com/compatible-mode/v1` | China: drop `-intl` |
| Hugging Face | `https://router.huggingface.co/v1` | `:fastest` / `:cheapest` suffix picks the backend |
| Nebius AI Studio | `https://api.studio.nebius.com/v1` | EU-hosted open weights |

**Run on your own machine** — no key, model ids come from the server

| Provider | Default base URL | Start it with |
|---|---|---|
| Ollama | `http://127.0.0.1:11434/v1` | `ollama serve` + `ollama pull …` |
| LM Studio | `http://127.0.0.1:1234/v1` | Developer tab → Start Server |
| vLLM | `http://127.0.0.1:8000/v1` | `vllm serve MODEL` |
| llama.cpp | `http://127.0.0.1:8080/v1` | `llama-server -m model.gguf` |
| Jan | `http://127.0.0.1:1337/v1` | Settings → Local API Server |
| Curiosity Spark | `http://127.0.0.1:8080/v1` | Spark console, key `sk-spark-…` |

**Gateways & proxies**

| Provider | Base URL | Notes |
|---|---|---|
| Curiosity Studio (LLM Router) | `https://YOUR-SERVER/llm-router/openai/v1` | Model = provider UID |
| Curiosity Studio (Anthropic) | `https://YOUR-SERVER/llm-router/anthropic/v1` | Same router, Messages protocol |
| Azure OpenAI | `https://RESOURCE.openai.azure.com/openai/deployments/DEPLOYMENT` | `api-key` header + `api-version` |
| LiteLLM proxy | `http://127.0.0.1:4000/v1` | Model names are your config aliases |
| Custom | anything | Any compatible endpoint |

### Fetch models

Presets tagged **fetch models** have no guessable model ids. In the provider dialog, fill the base
URL and key, then click **Fetch models**: Jober calls `GET {base}/models` and shows the real ids as
clickable chips. It works before the provider is saved, and reuses the stored key when editing.

```bash
curl -s -X POST localhost:3000/api/providers/probe \
  -H 'Content-Type: application/json' \
  -d '{"kind":"curiosity","baseUrl":"https://curiosity.example.com/llm-router/openai/v1","apiKey":"<token>"}'
```

Saving is validated: an unknown kind, a missing base URL, or an empty model is rejected with a
reason instead of silently falling back to `gpt-4o-mini`.

---

## Curiosity Studio

Curiosity is **not a hosted model API**. It is a workspace that talks to your own LLM providers and
exposes them through an **LLM Router**. Jober connects to that router.

1. In Curiosity, configure at least one provider under **Manage → AI → LLM Providers**.
2. Mint an endpoint token under **Manage → Access → Tokens** (`#/manage/access/tokens`). The token
   acts as the user you pick, so choose one with access to those providers.
3. In Jober add **Curiosity Studio (LLM Router)**:
   - Base URL: `https://YOUR-SERVER/llm-router/openai/v1`
   - API key: the endpoint token
4. Click **Fetch models**. Curiosity advertises **each configured provider as a "model" whose id is
   that provider's UID** (an unambiguous display name also works as an alias). Click the one you want.
5. **Test connection**, then **Make active**.

The Anthropic flavour is the same router with a different protocol: use
**Curiosity Studio (Anthropic protocol)** and a base URL ending in `/v1`
(`…/llm-router/anthropic/v1`) — Jober appends `/messages` itself and sends `x-api-key`.

Router errors, decoded:

| Status | Meaning | Fix |
|---|---|---|
| `401` | Token invalid, expired, or a session cookie instead of a token | Mint a fresh endpoint token |
| `404` + `model_not_found` | The model string matches no provider | Use **Fetch models** and copy a real UID |
| `404` without that code | Router path wrong | Must be `/llm-router/openai/v1` or `/llm-router/anthropic/v1` |
| `503` | Provider resolved but unusable | It is disabled, has no upstream key, or its upstream is down |

The router relays completions only — it does not expose Curiosity's retrieval or tools. Jober's own
agent tools are unaffected.

**Curiosity Spark** is the separate self-hosted inference server: OpenAI-compatible on port `8080`,
keys look like `sk-spark-…`, and it puts chain-of-thought in `message.reasoning_content`, which
Jober reads. Use the **Curiosity Spark** preset and **Fetch models** to see what it has loaded.

---

## Azure OpenAI

Azure is not a plain base URL — it is deployment-scoped and uses a different auth header.

- Base URL: `https://RESOURCE.openai.azure.com/openai/deployments/DEPLOYMENT`
- Model: **the deployment name**, not the underlying model name
- API key: KEY 1 from the Azure resource

Jober appends `/chat/completions?api-version=…` and sends `api-key: …` instead of a bearer token.
**Fetch models** rewrites the deployment path to the resource-scoped `/openai/models` list.
Override the API version with `JOBER_AZURE_API_VERSION` if your resource requires a newer one.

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
| `JOBER_AZURE_API_VERSION` | `2024-10-21` | `api-version` sent to Azure OpenAI |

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
npm run test:providers     # 51 assertions: dead/slow endpoints, missing and undecryptable keys
npm run test:catalog       # 73 assertions: catalog integrity, Curiosity router, Azure, local servers
```
