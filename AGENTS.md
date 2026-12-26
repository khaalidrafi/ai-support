# AGENTS.md — Repository Constitution for AI Support (`ai-support`)

Non-negotiable engineering boundaries for every human and AI agent working on this repository.
Every agent working on this repository MUST also follow the global team rules mounted in the `ci/` submodule (`ci/AGENTS.md`, sourced from `khaalidrafi/agent-team-ci`).

## Repository Purpose & Dual-Layer Boundary
- **Layer A (Live Demo & Control Panel — Root Express + Vite + React 19):** High-conversion bilingual demo and visual feature spec running in memory on port `3000` (`tsx server.ts`). **Do NOT ship `server.ts` to production clients.**
- **Layer B (Production Backend Stack — Target Deliverable):** FastAPI (Python 3.12) + PostgreSQL 16 (`pgvector`) + GoModel gateway (`config/gomodel.yaml`) + self-hosted `n8n`. Locked contracts live in `db/schema.sql`, `app/schemas.py`, and `config/gomodel.yaml`.

## Team Workflow & Governance (`ci/AGENTS.md`)
- **Dual Law:** Read both `ci/AGENTS.md` (global) and this file (local) before editing code.
- **Branching:** Never commit directly to `main`. `ai/main` is the team-truth branch. Long or multi-step work goes on `ai/<feature>--<member-contraction>`.
- **Commit Attribution & Guard:** Follow `ci/AGENTS.md` for `MODEL <model@platform>` authorship, `Powered-by:` for platform/harness, single `Co-authored-by: Khalid Rafi <khaalidrafi@gmail.com>` (one model per commit — never list another agent as co-author), optional `Prompted-by:` on dispatched runs, short subject lines (`<= 72` chars), and explanatory body paragraphs. Merges are gated by `bash ci/bin/commit_msg_guard.sh`.
- **Docs Kept in Sync:** Maintain `HUMANS.md` (owner-facing architecture, algorithms, invariants, gotchas) and `AI-REVIEW.org` (TODO tree of review priorities and audit findings). Update `HUMANS.md` in the same commit as any architectural or algorithm change.

## Build & Test Commands
- **Layer A (Demo UI & Server):**
  - Type check: `npm run lint` (`tsc --noEmit`)
  - Production frontend bundle: `npm run build` (`vite build`)
  - Local demo server: `npm run dev` (`tsx server.ts`, port `3000`)
- **Layer B (Production Stack, requires Docker + Compose v2):**
  - Production-safe boot: `docker compose up -d`
  - Dev boot (`ALLOW_CURL_CHANNEL=true`, loopback `127.0.0.1:8000`): `docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d`
  - Seed & verify: `docker compose exec -T postgres psql -U support -d support < db/seed.sql` and `pytest` (once Thread 2/3/QA modules land)

## Always
- **Parameterized SQL only:** Use `psycopg` placeholders (`%s`) for every query value. Zero f-strings, `.format()`, or string concatenation in SQL.
- **Per-User Windowed Order Lockout:** Key `order_verification_attempts` by `(channel, channel_user_id)` with atomic upsert increments inside a 15-minute window and a 30-minute lock at 2+ failures. Always **check lock first** before touching `orders`.
- **Dual-Factor Order Ownership:** Require exact match on `order_id` (`^ORD-\d{3,10}$`), canonical `customer_phone_normalized` (`^8801[3-9]\d{8}$`), **and** `channel_user_id`. Return one uniform non-leaking message on mismatch or missing order.
- **Tenant-Scoped History & Claim-First Idempotency:** Always filter `chat_logs` by `(channel, channel_user_id, session_id)` (last 6 messages). Claim user turns atomically via `ON CONFLICT DO NOTHING` before running LLM/RAG/lockout logic, and suppress duplicate staff alerts via `is_duplicate`.
- **Separate Auth Keys & Dev-Only `curl`:** Protect chat with `X-API-Key` and admin ingestion with `X-Admin-Key` (both compared with `hmac.compare_digest`). Keep `ALLOW_CURL_CHANNEL=false` in production; `n8n` must always hard-code `channel="telegram"`.
- **Alias-Only Model Config & Same-Model Embeddings:** Reference GoModel virtual-model aliases from env vars (`CHAT_MODEL_ALIAS`, `ANALYSIS_MODEL_ALIAS`, `EMBEDDING_MODEL_ALIAS`). Never hard-code `gemini-2.5-flash` in Python, and never configure cross-model failover for embeddings (`support-embedding` must point strictly to `gemini/gemini-embedding-001`, since `modelfisher` excludes embeddings). Use `GEMINI_API_MODE=native` (`api_mode: native`), not legacy `USE_GOOGLE_GEMINI_NATIVE_API`.
- **Strict Nested Timeouts:** Initialize `AsyncOpenAI(..., max_retries=0)`, enforce one overall deadline (`asyncio.timeout`), and keep GoModel per-attempt timeouts shorter than FastAPI's deadline (`HTTP_TIMEOUT` / `HTTP_RESPONSE_HEADER_TIMEOUT` as plain int seconds; `RETRY_INITIAL_BACKOFF` as Go duration string).
- **Transactional Per-File Ingestion:** Compute embeddings outside DB transactions, then run `DELETE` + `INSERT` per `source_filename` inside one transaction. Reject path traversal outside `KB_DIR`.
- **Exact Source Citations & Deterministic Escalation:** Cite verbatim `Source: <filename>` from `knowledge_chunks.source_filename`. Escalate missing policy/product/price facts (`missing_rag_context`), log `injection_suspected` with a fixed refusal, record `latency_ms`, and keep DB-down fallbacks free of DB writes.
- **PII & Secret Hygiene:** Mask phone numbers in logs and never log keys, tokens, or Authorization headers.
- **English-Only Engineering Artifacts:** Keep commit messages, code comments, replies, and docs in English (Bangla strings remain strictly inside customer-facing support copy, test fixtures, and KB content).

## Ask First
- Changing `VECTOR(768)` dimensions or `gemini-embedding-001` (requires full re-ingestion).
- Changing lockout window/threshold, order verification strictness, or `^ORD-\d{3,10}$` format.
- Adding Redis/MongoDB/paid APIs or exposing FastAPI/Postgres/GoModel ports on non-loopback host interfaces.
- Modifying `db/schema.sql`, `app/schemas.py`, or `config/gomodel.yaml` after Thread 2/3 handoff begins.
- Rewriting Git history on `main` or modifying `.github/workflows/*` guard rules.

## Never
- Never use cross-model failover on `/v1/embeddings`.
- Never use legacy `USE_GOOGLE_GEMINI_NATIVE_API` in new configs (use `GEMINI_API_MODE=native` / `api_mode: native`), and never pass duration strings like `"7s"` to `HTTP_TIMEOUT` or `HTTP_RESPONSE_HEADER_TIMEOUT`.
- Never expose `channel="curl"` on a public webhook or let untrusted payloads overwrite `channel`.
- Never let an LLM fabricate prices/stock, bypass Python escalation checks, or process a suspected injection in Pass-2 generation.
- Never commit `.env`, API keys, private keys, customer CSV exports, or Postgres/GoModel/n8n volumes to Git.
- Never ship Layer A `server.ts` as the production backend.
