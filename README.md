# Assortiment Platform (Cloudflare Pages + Workers + D1 + KV) — MVP

This repo contains:
- `api/` Cloudflare Worker providing REST API + auth (cookie sessions) + D1 database + KV sessions
- `web/` React (Vite) frontend deployed to Cloudflare Pages

## What’s included (MVP)
- Username + password auth (register allowed only when DB has 0 users)
- Board view: columns (Nieuwe aanvraag / Informatie / Vrijgegeven) + swimlanes per request type
- Ticket detail: parallel substeps + audit log
- New request form: dynamic per request type (based on your spec)

## Prereqs
- Node 18+
- Cloudflare account + Wrangler CLI

## Quick start (local dev)
1) Install deps:
```bash
cd api && npm i
cd ../web && npm i
```

2) Create Cloudflare resources (once):
```bash
# Create D1 DB
wrangler d1 create assortiment_platform

# Create KV for sessions
wrangler kv namespace create AP_SESSIONS
```

3) Update `api/wrangler.toml` with the generated IDs:
- `database_id` under `[[d1_databases]]`
- KV namespace id under `kv_namespaces`

4) Apply schema to D1:
```bash
cd api
wrangler d1 execute assortiment_platform --file=./migrations/schema.sql
```

5) Run locally:
```bash
# API
cd api
npm run dev

# Web
cd ../web
npm run dev
```

Open the web dev server URL (shown in terminal). It will call the API at `/api` in production.
For local dev you can set `VITE_API_BASE_URL` (see `web/.env.example`).

## Deploy
### API Worker
```bash
cd api
npm run deploy
```

### Web (Pages)
- Create a Pages project pointing to `web/`
- Build command: `npm run build`
- Output dir: `dist`

Set environment variable in Pages:
- `VITE_API_BASE_URL` = your worker URL (e.g. https://assortiment-api.<sub>.workers.dev)

## Notes
- Cookies are HttpOnly; CORS is restricted by allowed origins (set in `api/wrangler.toml` as `ALLOWED_ORIGINS`).
- Registration endpoint is only enabled while users table is empty.
