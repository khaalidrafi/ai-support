# HUMANS.md — Architecture & Navigation Guide for AI Support

Written for the Owner (Md. Khaled Hossain Rafi) and future human maintainers so you can navigate, audit, and extend the codebase without reading every line.

## 1. What This Repository Is

**AI Support** (`khaalidrafi/ai-support`) is a bilingual (Bangla / English) e-commerce customer support agent designed for Dhaka SMEs and freelance client demos. It pairs two coexisting layers at the repository root:

- **Layer A — Live Demo & Reusable Control Panel** (`server.ts`, `server/data.ts`, `src/`): An Express + Vite + React 19 app serving on port `3000`. All state lives in memory using synthetic products, policies, and orders so prospects can test safety guardrails interactively. **Do not ship `server.ts` to clients.**
- **Layer B — Production Backend Stack** (`db/schema.sql`, `app/schemas.py`, `config/gomodel.yaml`, `docker-compose*.yml`): The target client deliverable built on FastAPI (Python 3.12), PostgreSQL 16 with `pgvector`, `khaalidrafi/modelfisher` model testing & selection + GoModel gateway, and self-hosted `n8n`. Currently locked at the contract/schema level; Python service modules, seed/KB scripts, and tests are queued for Threads 2, 3, and independent QA.

## 2. Mental Model (One Inbound Turn)

```
Telegram / n8n (channel="telegram")
  │
  ▼
1. Auth & Ingress Guard (X-API-Key via hmac.compare_digest; reject curl in prod)
2. Claim-First Idempotency (INSERT user turn ON CONFLICT DO NOTHING)
     └─ duplicate? return cached ChatResponse with is_duplicate=True (no repeat alert)
3. Deterministic Prompt-Injection Screen (regex)
     └─ suspected? return fixed bilingual refusal, log injection_suspected=True, skip Pass-2
4. Pass-1 Query Analysis (structured JSON: language, intent, sentiment, order_id, phone, search_query)
5. Deterministic Route:
     ├─ order_status  -> Check lockout FIRST -> Dual-factor match (ORD-id + normalized BD phone + channel_user_id)
     ├─ policy/price  -> Hybrid RAG (768-dim cosine + Bangla-safe keyword RRF) -> require Source: <filename>
     ├─ greeting/other -> Store template reply
     └─ escalation evaluator (6 rules in code, never delegated to the LLM)
6. Pass-2 Grounded Reply (strictly from VERIFIED FACTS block; never invent price/stock)
7. Persist assistant turn + latency_ms, return ChatResponse to n8n
```

## 3. Code Map

### Layer B — Locked Production Contracts
- `db/schema.sql`: PostgreSQL 16 + `pgvector` schema with 5 tables:
  - `products` (CSV-grounded BDT prices/stock, `'simple'` Unicode `tsvector`)
  - `knowledge_chunks` (768-dim HNSW cosine index + `'simple'` `tsvector`, unique `(source_filename, chunk_index)`)
  - `orders` (`CHECK` regexes for `^ORD-[0-9]{3,10}$` and `^8801[3-9][0-9]{8}$`)
  - `chat_logs` (tenant-scoped history index, partial unique index for claim-first idempotency, DB-level `chk_chat_logs_escalation_pair`)
  - `order_verification_attempts` (per-user sliding lockout keyed by `(channel, channel_user_id)`)
- `app/schemas.py`: Locked Pydantic v2 contracts (`ChatRequest`, `QueryAnalysis`, `OrderLookupInput`, `VerifiedOrderSummary`, `ChatResponse`, `IngestRequest`, `IngestFileResult`, `IngestResponse`).
- `config/gomodel.yaml`: Allowlist gateway config using `api_mode: native`, virtual failover aliases (`support-chat`, `support-analysis`), and pinned single-model `support-embedding` (`gemini/gemini-embedding-001`).
- `docker-compose.yml` & `docker-compose.dev.yml`: Service topology (`postgres`, `gomodel`, `fastapi`, `n8n`), loopback-only exposure, nested timeouts, and dev-only `ALLOW_CURL_CHANNEL=true` override.

### Layer A — Interactive Demo & Control Panel
- `server.ts`: Express server implementing the Layer A mirror of claim-first idempotency, injection screen, `ALLOW_CURL_CHANNEL` guard, nested Pass-1/Pass-2 timeouts (`8s`/`10s`), live config endpoints, and phone-masked error logging.
- `server/data.ts`: Synthetic catalog (6 BDT products), 3 policy chunks, and 3 test orders.
- `src/App.tsx`: Top-level shell and view routing (`demo`, `control`, `proof`, `products`, `policies`, `orders`).
- `src/types.ts`: Shared TypeScript contracts mirroring `app/schemas.py` and demo config/proof types.
- `src/components/ChatWorkspace.tsx`: Bilingual chat UI with quick-test scenarios.
- `src/components/AuditInspector.tsx`: Business vs. Technical inspector and Telegram staff alert preview.
- `src/components/ControlPanelView.tsx`: Live agent tone/length/template controls, product/policy CRUD, and locked safety spec readout.
- `src/components/ProofSuiteView.tsx`: 7 live automated guardrail checks.
- `src/components/ClientBriefSection.tsx` & `src/components/ReportModal.tsx`: Session metrics, comparison table, ROI estimator, and Markdown export.
- `src/components/CatalogView.tsx`, `PoliciesView.tsx`, `OrdersView.tsx`: Grounding data browsers.

## 4. Core Algorithms & Invariants

1. **Dual-Factor Order Verification & Lockout**
   - Always query `order_verification_attempts` **before** reading `orders`.
   - Two failed attempts inside 15 minutes trigger a 30-minute lock per `(channel, channel_user_id)` across all sessions and order IDs.
   - Ownership succeeds only when `order_id`, canonical BD mobile (`8801[3-9]\d{8}`), and `channel_user_id` all match. Any failure returns one uniform message so attackers cannot enumerate valid order IDs.
2. **Claim-First Idempotency**
   - Inbound webhooks insert the user row first with `ON CONFLICT DO NOTHING` on `(channel, channel_user_id, external_message_id)`.
   - Replays return the cached `ChatResponse` with `is_duplicate=True`, telling `n8n` to suppress duplicate Telegram staff alerts.
3. **Bangla-Safe Hybrid RAG**
   - Tokenization uses Unicode-aware word extraction (`[\w\u0980-\u09FF]+`) paired with Postgres `'simple'` `tsvector` so Bangla tokens are never mangled by an English stemmer.
   - Production Layer B fuses 768-dim cosine similarity (`MIN_SIMILARITY=0.55`) with keyword matches via Reciprocal Rank Fusion (`k=60`).
   - Every policy answer must cite verbatim `Source: <filename>`.
4. **Deterministic Escalation (6 Rules)**
   - Enforced in code, never left to model discretion: `system_timeout_fallback`, `explicit_human_request`, `order_verification_failed`, `complaint_refund_intent`, `frustrated_sentiment`, `missing_rag_context`.
   - Both Pydantic (`enforce_escalation_invariant`) and Postgres (`chk_chat_logs_escalation_pair`) forbid `escalated_to_human=True` without a reason (or vice versa).
5. **Strict Nested Timeouts**
   - Layer B uses `AsyncOpenAI(..., max_retries=0)` inside one `20s` FastAPI `asyncio.timeout`, keeping GoModel's `HTTP_TIMEOUT=7` and `HTTP_RESPONSE_HEADER_TIMEOUT=5` strictly shorter (and as plain integer seconds, never `"7s"`).

## 5. Build, Test, and Run

- **Demo (Layer A):**
  - `npm run lint` — TypeScript check (`tsc --noEmit`).
  - `npm run build` — Vite production bundle into `dist/`.
  - `npm run dev` — Run Express + Vite middleware on `http://localhost:3000`.
- **Production Stack (Layer B, Docker + Compose v2 via GitHub Actions / cloud runner — no local Linux host):**
  - Copy `.env.example` to `.env` and fill strong secrets.
  - `docker compose up -d` (production-safe) or `docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d` (local dev with `ALLOW_CURL_CHANNEL=true`).
  - See `README.md` for Day-2 smoke checks, seeding, and `n8n` setup.
- **Compliance Checks:**
  - `bash ci/bin/commit_msg_guard.sh <base>..HEAD`
  - `python3 ci/scripts/repo_audit.py .`

## 6. Gotchas

- **GoModel timeout types:** Passing `"7s"` instead of `"7"` to `HTTP_TIMEOUT` or `HTTP_RESPONSE_HEADER_TIMEOUT` makes GoModel crash-loop. Only `RETRY_INITIAL_BACKOFF` and `CIRCUIT_BREAKER_TIMEOUT` take Go duration strings.
- **No cross-model embedding failover:** Never point `support-embedding` at a failover pool with different embedding models or mix embedding models inside `knowledge_chunks` without a full re-ingestion, because vector spaces and dimensions differ across model families.
- **Demo vs. Prod separation:** `server.ts` stores data in memory and resets on restart. It is strictly for demos; Layer B FastAPI + Postgres owns real client traffic.
- **Local lockfile:** `package.json` ships with `bun.lock` in the demo environment; keep one reproducible lockfile in sync when updating Node dependencies.
- **GitHub App keys:** Never place private keys inside `public/` (Vite serves `public/` statically) or commit them to Git.
