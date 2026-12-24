-- Enable pgvector for 768-dim cosine similarity search across Bangla and English passages.
CREATE EXTENSION IF NOT EXISTS vector;
-- Enable pgcrypto so PostgreSQL generates UUID primary keys locally.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- TABLE 1: products
-- Stores the authoritative product catalog ingested from CSV so prices and stock are never invented by the LLM.
CREATE TABLE IF NOT EXISTS products (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),        -- Stable internal ID unaffected by SKU renames.
    sku             TEXT NOT NULL UNIQUE,                            -- Business stock-keeping code used for idempotent CSV upserts.
    name_en         TEXT NOT NULL,                                   -- English product title for keyword search and English replies.
    name_bn         TEXT,                                            -- Optional Bangla product title for natural Bangla matching.
    category        TEXT NOT NULL,                                   -- Category label for filtered browsing and context.
    description_en  TEXT NOT NULL DEFAULT '',                        -- Grounded English specification shown to the LLM.
    description_bn  TEXT NOT NULL DEFAULT '',                        -- Optional grounded Bangla specification.
    price_bdt       NUMERIC(12, 2) NOT NULL CHECK (price_bdt >= 0),  -- Fixed-precision Bangladeshi Taka price preventing float rounding bugs.
    stock_qty       INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0), -- Current sellable stock preventing promises of sold-out items.
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,                   -- Hides discontinued products from replies while preserving history.
    search_tsv      TSVECTOR GENERATED ALWAYS AS (                   -- Bangla-safe 'simple' keyword vector keeping Unicode tokens and SKUs intact.
        to_tsvector(
            'simple'::regconfig,
            coalesce(sku, '') || ' ' ||
            coalesce(name_en, '') || ' ' ||
            coalesce(name_bn, '') || ' ' ||
            coalesce(category, '') || ' ' ||
            coalesce(description_en, '') || ' ' ||
            coalesce(description_bn, '')
        )
    ) STORED,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),              -- Last catalog sync timestamp.
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()               -- Row creation timestamp.
);

CREATE INDEX IF NOT EXISTS idx_products_search_tsv ON products USING GIN (search_tsv);
CREATE INDEX IF NOT EXISTS idx_products_active_cat ON products (is_active, category);


-- TABLE 2: knowledge_chunks
-- Holds chunked policy/FAQ passages from Markdown and TXT files replaced transactionally per file for Hybrid RAG.
CREATE TABLE IF NOT EXISTS knowledge_chunks (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),        -- Unique chunk identifier.
    source_filename TEXT NOT NULL,                                   -- Exact basename emitted verbatim in "Source: <filename>" citations.
    doc_language    TEXT NOT NULL CHECK (doc_language IN ('en', 'bn', 'mixed')), -- Tracks passage language for bilingual audit coverage.
    chunk_index     INTEGER NOT NULL CHECK (chunk_index >= 0),       -- Sequential position inside the source file.
    content         TEXT NOT NULL,                                   -- Raw policy or FAQ passage text injected into Pass-2 context.
    content_hash    TEXT NOT NULL,                                   -- SHA-256 hash enabling change-detection audits.
    embedding       VECTOR(768) NOT NULL,                            -- 768-dim embedding from single pinned embedding model (no cross-model failover).
    search_tsv      TSVECTOR GENERATED ALWAYS AS (                   -- 'simple' keyword vector preserving Bangla Unicode terms and exact codes.
        to_tsvector('simple'::regconfig, coalesce(source_filename, '') || ' ' || coalesce(content, ''))
    ) STORED,
    metadata        JSONB NOT NULL DEFAULT '{}'::jsonb,              -- Heading path or section metadata without altering schema.
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),              -- Chunk insertion timestamp.
    CONSTRAINT uq_knowledge_source_chunk UNIQUE (source_filename, chunk_index) -- Prevents duplicate chunk indexes inside one file.
);

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_embedding_hnsw
    ON knowledge_chunks USING hnsw (embedding vector_cosine_ops)
    WITH (m = 16, ef_construction = 64);

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_search_tsv
    ON knowledge_chunks USING GIN (search_tsv);


-- TABLE 3: orders
-- Stores customer order records gated by strict dual-factor ownership checks (full normalized phone AND channel_user_id).
CREATE TABLE IF NOT EXISTS orders (
    order_id                  TEXT PRIMARY KEY CHECK (order_id ~ '^ORD-[0-9]{3,10}$'), -- Enforced ORD-digits format blocking malformed IDs at DB layer.
    channel_user_id           TEXT NOT NULL,                         -- Channel identity (e.g., Telegram numeric user ID) required to match requester.
    customer_phone            TEXT NOT NULL,                         -- Original phone string kept for human support agents.
    customer_phone_normalized TEXT NOT NULL CHECK (customer_phone_normalized ~ '^8801[3-9][0-9]{8}$'), -- Canonical BD mobile digits enforced by DB CHECK.
    customer_name             TEXT NOT NULL,                         -- Recipient name shown only after ownership verification succeeds.
    status                    TEXT NOT NULL CHECK (status IN (       -- Controlled order state vocabulary.
        'pending', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled', 'refunded'
    )),
    total_bdt                 NUMERIC(12, 2) NOT NULL CHECK (total_bdt >= 0), -- Authoritative order total in BDT.
    items_summary             JSONB NOT NULL DEFAULT '[]'::jsonb,    -- Immutable snapshot of ordered SKUs, names, quantities, and unit prices.
    tracking_note             TEXT,                                  -- Optional courier/ETA note returned only to verified owners.
    expected_delivery_date    DATE,                                  -- Estimated delivery date for status queries.
    updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),    -- Last order status update timestamp.
    created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()     -- Order placement timestamp.
);

CREATE INDEX IF NOT EXISTS idx_orders_owner_lookup
    ON orders (order_id, customer_phone_normalized, channel_user_id);


-- TABLE 4: chat_logs
-- Persists conversation turns, claim-first idempotency state, prompt-injection flags, latency, and audit history.
CREATE TABLE IF NOT EXISTS chat_logs (
    id                  BIGSERIAL PRIMARY KEY,                       -- Monotonic ID supporting deterministic last-6 ordering within the same millisecond.
    session_id          TEXT NOT NULL,                               -- Logical conversation thread key (always paired with channel + channel_user_id).
    channel_user_id     TEXT NOT NULL,                               -- Channel sender ID enforcing tenant isolation on history reads.
    channel             TEXT NOT NULL CHECK (channel IN ('telegram', 'curl')), -- Ingress channel (curl gated to dev/local only in API).
    external_message_id TEXT,                                        -- Upstream delivery ID claimed before processing to block duplicate executions.
    role                TEXT NOT NULL CHECK (role IN ('user', 'assistant')), -- Separates customer input from assistant response.
    processing_status   TEXT NOT NULL DEFAULT 'completed'            -- Supports claim-first idempotency state machine on user rows.
        CHECK (processing_status IN ('processing', 'completed', 'failed')),
    message_text        TEXT NOT NULL,                               -- Raw customer query or final reply text.
    language            TEXT CHECK (language IN ('bn', 'en', 'mixed')), -- Detected/reply language for bilingual quality tracking.
    intent              TEXT,                                        -- Classified customer intent.
    sentiment           TEXT CHECK (sentiment IN ('positive', 'neutral', 'frustrated')), -- Classified tone feeding escalation rules.
    injection_suspected BOOLEAN NOT NULL DEFAULT FALSE,              -- Logs suspected prompt-injection attempts refused without Pass-2 generation.
    escalated_to_human  BOOLEAN NOT NULL DEFAULT FALSE,              -- True when deterministic escalation fired.
    escalation_reason   TEXT CHECK (escalation_reason IS NULL OR escalation_reason IN ( -- Restricted to the exact 6 EscalationReason enum values.
        'explicit_human_request',
        'frustrated_sentiment',
        'complaint_refund_intent',
        'missing_rag_context',
        'order_verification_failed',
        'system_timeout_fallback'
    )),
    cited_sources       JSONB NOT NULL DEFAULT '[]'::jsonb,          -- Exact knowledge_chunks.source_filename citations used in the reply.
    response_payload    JSONB,                                       -- Cached serialized ChatResponse returned on duplicate webhook retries.
    staff_alert_sent    BOOLEAN NOT NULL DEFAULT FALSE,              -- Records whether the initial turn already emitted a staff escalation alert.
    latency_ms          INTEGER CHECK (latency_ms IS NULL OR latency_ms >= 0), -- End-to-end processing time in milliseconds (populated on assistant turn).
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),          -- Turn persistence timestamp.
    CONSTRAINT chk_chat_logs_escalation_pair CHECK (                 -- DB-level mirror of Pydantic invariant: flag and reason can never disagree.
        (escalated_to_human = TRUE  AND escalation_reason IS NOT NULL) OR
        (escalated_to_human = FALSE AND escalation_reason IS NULL)
    )
);

-- Tenant-scoped index serving the last-6 history query safely without cross-user leakage.
CREATE INDEX IF NOT EXISTS idx_chat_logs_owner_session_recent
    ON chat_logs (channel, channel_user_id, session_id, id DESC);

-- Claim-first idempotency constraint scoped strictly to inbound user messages.
CREATE UNIQUE INDEX IF NOT EXISTS uq_chat_logs_user_ext_msg
    ON chat_logs (channel, channel_user_id, external_message_id)
    WHERE role = 'user' AND external_message_id IS NOT NULL;


-- TABLE 5: order_verification_attempts
-- Tracks failed order ownership attempts per user across a sliding window so rotating session_id or spraying order IDs cannot bypass lockout.
CREATE TABLE IF NOT EXISTS order_verification_attempts (
    channel           TEXT NOT NULL CHECK (channel IN ('telegram', 'curl')), -- Channel namespace matching chat_logs.
    channel_user_id   TEXT NOT NULL,                                 -- Sender identity locked across all sessions and order IDs.
    failed_attempts   INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0), -- Failure count inside the current 15-minute window.
    window_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),            -- Start timestamp of the active failure counting window.
    locked_until      TIMESTAMPTZ,                                   -- Non-null future timestamp blocks all order lookups until cooldown expires.
    last_attempt_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),            -- Timestamp of the latest verification attempt for audit visibility.
    PRIMARY KEY (channel, channel_user_id)
);
