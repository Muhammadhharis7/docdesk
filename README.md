# DocDesk

A multi-tenant RAG support bot for small businesses. An owner signs up, creates a bot, uploads documents and embeds a chat widget on their website. Customers ask in English or Roman Urdu and get streamed answers with sources. Questions the documents don't cover are saved for the owner to answer.

> **Status: Milestone 1 of 5 done.** M1 covers auth, bots, CSRF/CORS, tests and the deployment skeleton. Documents, RAG chat, the widget and eval arrive in M2–M5.

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Owner's browser"]
    UI["React dashboard<br/>(Vite + Tailwind)"]
  end
  subgraph Vercel["Vercel: docdesk.vercel.app"]
    Static["Static client build"]
    Rewrite["Rewrite /api/* → Render"]
  end
  subgraph Render["Render: docdesk-api"]
    API["Express + Zod<br/>auth · bots · (M2+) documents, chat"]
  end
  Atlas[("MongoDB Atlas<br/>users · bots<br/>(M2+) chunks + Vector Search")]
  Gemini["Gemini API<br/>(M2+) embeddings + answers"]
  Site["Customer website<br/>(M4) widget script"]

  UI -- "same-origin fetch<br/>httpOnly cookie + X-CSRF-Token" --> Rewrite
  UI --> Static
  Rewrite --> API
  API --> Atlas
  API -.-> Gemini
  Site -. "POST /chat/:widgetKey (no cookies)" .-> API
```

The dashboard never calls Render directly. It calls `/api/*` on its own Vercel domain, and Vercel forwards to Render. To the browser, the session cookie is therefore **first-party**, so third-party cookie blocking (Safari ITP, Chrome) can't break login.

## Repository layout

```
docdesk/
  client/        React + Vite + Tailwind dashboard (Login, Register, Bots in M1)
  server/src/    config, models, routes, controllers, middleware, lib, app.ts, server.ts
  server/tests/  Vitest + Supertest + mongodb-memory-server
  widget/        (M4) one-script-tag chat widget
  eval/          (M5) question set + accuracy script
  docker-compose.yml, render.yaml, .env.example
```

## Run locally

Requirements: Node 22.12+ (24 recommended), and Docker for the local database.

```bash
# 1. Database (MongoDB with Vector Search built in)
docker compose up -d mongo

# 2. API
cp .env.example server/.env
#    then fill JWT_SECRET and CSRF_SECRET:  openssl rand -base64 48
cd server && npm ci && npm run dev        # http://localhost:4000/health

# 3. Dashboard (new terminal)
cd client && npm ci && npm run dev        # http://localhost:5173
```

The Vite dev server proxies `/api/*` to `localhost:4000`, the same as the Vercel rewrite in production.

## Tests and builds

```bash
cd server && npm test          # 59 tests: auth, CSRF/CORS, bots, documents, chunker, extraction, Gemini client (mocked), tenant isolation
cd server && npm run typecheck && npm run build
cd client && npm test && npm run build
```

The server tests start a throwaway MongoDB through `mongodb-memory-server`, which downloads a binary on first run. On platforms with no prebuilt binary, point it at a local `mongod` with `MONGOMS_SYSTEM_BINARY=$(which mongod) npm test`.

## API (M1)

All errors use the shape `{ "error": { "code", "message", "details?" } }`.

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/health` | no | `{ ok, db }`; Render health check |
| GET | `/auth/csrf` | no | Issues a CSRF token (JSON) + matching httpOnly cookie |
| POST | `/auth/register` | CSRF | `{ email, password }` → 201, sets session cookie |
| POST | `/auth/login` | CSRF | Same 401 for wrong password and unknown email |
| POST | `/auth/logout` | CSRF | 204, clears cookie |
| GET | `/auth/me` | session | `{ user }` or 401 |
| GET | `/bots` | session | Owner's bots only |
| POST | `/bots` | session + CSRF | `{ name, allowedDomains?, dailyLimit? }` |
| PATCH | `/bots/:id` | session + CSRF | Partial update; another owner's bot → 404 |
| DELETE | `/bots/:id` | session + CSRF | 204; another owner's bot → 404 |

## Documents and embeddings (M2)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/bots/:id/documents` | Owner's documents + upload limits; marks stale "processing" docs failed first |
| POST | `/bots/:id/documents` | multipart field `file`; PDF/TXT/MD ≤ `MAX_UPLOAD_MB` → 202 processing (or 201 failed for image-only PDFs) |
| POST | `/bots/:id/documents/:docId/retry` | Failed + retryable only → 202 |
| DELETE | `/bots/:id/documents/:docId` | 204; also deletes its chunks |

Pipeline:
1. Check ownership, then the extension, then the file signature (`%PDF-`, or valid UTF-8 without NUL bytes).
2. Extract the text, page by page for PDFs.
3. Split into chunks of `CHUNK_SIZE` characters with `CHUNK_OVERLAP` overlap.
4. Send batches of `EMBED_BATCH_SIZE` to Gemini `batchEmbedContents` (`RETRIEVAL_DOCUMENT`, `EMBED_DIMENSIONS`), retrying with backoff on 429/5xx.
5. L2-normalise each vector and store it in `chunks` with `botId`.

**Create the vector index once per cluster.** Gemini is never needed for this step.

```bash
cd server && npm run index:vector                    # local, reads server/.env
# or in the Render Shell: node dist/scripts/create-vector-index.js
```

The index is `chunks_vector_index`: an `embedding` vector with `EMBED_DIMENSIONS` dimensions and cosine similarity, plus `botId` and `documentId` as filter fields. Free M0 clusters allow at most 3 search indexes.

## Deploy (Vercel + Render + Atlas)

1. **MongoDB Atlas**
   - Create a free M0 cluster.
   - Database Access: add a user with a strong password.
   - Network Access: allow `0.0.0.0/0`. Render's free tier has no static IPs, so the password and TLS are the protection here.
   - Copy the `mongodb+srv://…/docdesk?retryWrites=true&w=majority` string.
2. **GitHub:** push the code. If `docdesk/` is the repo root, the root directories below are `server` and `client`. If it's a subfolder, use `docdesk/server` and `docdesk/client`. `render.yaml` assumes `docdesk/` is the root; otherwise create the Render service manually from the dashboard.
3. **Render**
   - New → Blueprint, pick the repo (or New → Web Service, with Language Docker and the root directory from step 2).
   - Fill in `MONGODB_URI` and `CLIENT_ORIGINS`. For now, set `CLIENT_ORIGINS` to the Vercel URL you'll get in step 4, e.g. `https://docdesk.vercel.app`.
   - `JWT_SECRET` and `CSRF_SECRET` are generated automatically.
   - Wait for the deploy, then open `https://<service>.onrender.com/health`. It should return `{"ok":true,"db":"connected"}`.
4. **Vercel**
   - New Project → import the repo → Root Directory `client`. Vite is auto-detected.
   - If your Render URL is not `https://docdesk-api.onrender.com`, edit the destination in `client/vercel.json` and push.
   - Deploy, then put the final Vercel URL into Render's `CLIENT_ORIGINS` (no trailing slash) and redeploy Render.

### Verify cookies and CSRF on the deployed app

1. Open the Vercel URL and register.
2. DevTools → Application → Cookies → your Vercel domain. You should see `__Host-dd_session` and `__Host-dd_csrf`, both HttpOnly, Secure and SameSite=Lax, and **not** marked third-party.
3. Network tab: `POST /api/bots` carries an `X-CSRF-Token` header and gets a 201.
4. In the console, this should return **403 `CSRF_INVALID`**:
   ```js
   fetch('/api/bots', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"name":"x"}' }).then(r => r.status)
   ```
5. From a terminal, a cross-site request should return **403 `ORIGIN_NOT_ALLOWED`**:
   ```bash
   curl -i -X POST https://<render>/bots -H 'Origin: https://evil.example' -H 'Content-Type: application/json' -d '{}'
   ```
6. Reload the page: you stay signed in. Sign out, then reload: you're sent to /login.

Render's free plan sleeps after inactivity. The first request can take up to a minute, and the dashboard shows a "server may be waking up" hint while it waits.

## Design decisions (M1)

- **Same-origin proxy instead of cross-site cookies.**
  - The Vercel rewrite makes the API look like the dashboard's own origin. Cookies can stay `SameSite=Lax` instead of `None`, and they keep working when browsers block third-party cookies.
  - CORS is still a strict allowlist as defence in depth.
- **JWT in an httpOnly cookie, not localStorage.** Page JavaScript (and so an XSS payload) can't read the token. The JWT is checked for algorithm, issuer, audience and expiry, and the user must still exist.
- **`__Host-` cookie prefix.** The browser then guarantees Secure, Path=/ and no Domain attribute, so a sibling subdomain can't plant or overwrite the session or CSRF cookie.
- **CSRF: two independent checks.**
  - An Origin/Referer allowlist on every unsafe request.
  - A *signed* double-submit token. The header must equal the httpOnly cookie, and its HMAC must verify, so an attacker who can inject a cookie still can't forge a valid pair.
  - The token is sent to the client in JSON and kept in memory only.
- **bcrypt (cost 12) with a 72-byte limit.** bcrypt silently ignores bytes beyond 72, so longer passwords are rejected instead of being quietly truncated.
- **Login gives nothing away.** An unknown email still runs one bcrypt compare against a dummy hash, so response time and message are the same as for a wrong password.
- **Tenant isolation lives in the query.**
  - Every bot query filters by `{ _id, ownerId }`. There is no "load, then check owner" step that could be forgotten.
  - Another owner's bot returns 404, not 403, so ids can't be probed.
  - Isolation is covered by tests.
- **Zod everywhere.**
  - Env config is validated at boot, so a weak secret or bad origin fails fast with a readable message.
  - Request bodies use strict schemas, so unknown fields like `ownerId` are rejected and can't be used for mass-assignment.
- **`trust proxy` is a hop count, never `true`.** `true` would let any client set its own IP with `X-Forwarded-For`. The full per-IP design for the public widget (direct to Render vs via Vercel) comes in M3.
- **Allowed domains are stored as hosts.** Pasted URLs are normalised (`https://Shop.com/menu` → `shop.com`). An empty list means the widget is off everywhere: a secure default.
