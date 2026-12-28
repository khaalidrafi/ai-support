# AI Support (`ai-support`)

Bilingual (Bangla / English) customer support backend powered by FastAPI, PostgreSQL 16 + `pgvector`, `khaalidrafi/modelfisher` model testing + GoModel gateway, and self-hosted `n8n`.

## Prerequisites (Linux)
- Docker Engine + Docker Compose v2 (`docker compose version`)
- `openssl`, `curl`, `git`, and optionally `python3` for local tests

## Setup & Boot

```bash
git clone https://github.com/<your-org-or-user>/ai-support.git
cd ai-support
cp .env.example .env

# Generate strong distinct secrets and paste them into .env
openssl rand -hex 32   # GOMODEL_MASTER_KEY
openssl rand -hex 32   # APP_API_KEY
openssl rand -hex 32   # ADMIN_API_KEY
openssl rand -hex 32   # N8N_ENCRYPTION_KEY
openssl rand -hex 24   # POSTGRES_PASSWORD
# Also add your GEMINI_API_KEY (and optional GROQ_API_KEY) into .env

# Production-safe boot (ALLOW_CURL_CHANNEL=false, FastAPI internal-only)
docker compose up -d

# OR local dev boot (exposes FastAPI on 127.0.0.1:8000 with ALLOW_CURL_CHANNEL=true)
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d
```

## Day-2 Verification & Initial Seed

```bash
# 1. Confirm all containers report healthy
docker compose ps

# 2. Verify modelfisher-selected aliases, JSON extraction, Bangla/English reply & 768-dim embeddings
docker compose exec fastapi python scripts/smoke_keys.py

# 3. Seed sample products and dev-only test orders
docker compose exec -T postgres psql -U support -d support < db/seed.sql

# 4. Ingest KB markdown/txt + CSV catalog via X-Admin-Key
curl -sS -X POST http://127.0.0.1:8000/api/v1/admin/ingest \
  -H "Content-Type: application/json" \
  -H "X-Admin-Key: $(grep '^ADMIN_API_KEY=' .env | cut -d= -f2-)" \
  -d '{"target":"all"}'

# 5. Run smoke test script (dev mode)
bash scripts/smoke_test.sh
```

## n8n Setup
1. Open `http://127.0.0.1:5678`.
2. Create **Header Auth** credentials for `X-API-Key` (`APP_API_KEY`) and `X-Admin-Key` (`ADMIN_API_KEY`), plus your **Telegram API** credential.
3. Import `n8n/support_workflow.json` and `n8n/ingest_workflow.json`, attach credentials, set `TELEGRAM_SUPPORT_CHAT_ID`, and activate.
