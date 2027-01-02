"""Parameterized PostgreSQL 16 (pgvector) access layer using psycopg v3."""

from __future__ import annotations

import asyncio
import json
import os
import re
from dataclasses import dataclass
from datetime import datetime
from typing import Any

import psycopg
from psycopg.rows import dict_row

from app.schemas import (
    BANGLA_TO_ASCII_DIGITS,
    BD_PHONE_PATTERN,
    ChatResponse,
    OrderLookupInput,
    VerifiedOrderSummary,
)

# Matches international or local Bangladeshi mobile numbers (including spaces/hyphens) for log redaction.
PHONE_LOG_PATTERN = re.compile(r"(?:\+?88[\s\-()]*)?0?1[3-9](?:[\s\-()]*[0-9]){8}")
PHONE_SEPARATOR_PATTERN = re.compile(r"[\s\-()]")

DEFAULT_DB_TIMEOUT_S = 3.0
HISTORY_LIMIT = 6


@dataclass(frozen=True)
class ClaimResult:
    """Outcome of claim-first inbound user turn insertion."""

    status: str  # "claimed" | "in_progress" | "completed"
    user_log_id: int | None = None
    cached_response: ChatResponse | None = None


def get_database_url() -> str:
    """Read DATABASE_URL from environment and fail loudly if absent."""
    url = os.environ.get("DATABASE_URL", "").strip()
    if not url:
        raise RuntimeError("DATABASE_URL is not set")
    return url


def get_db_timeout_s() -> float:
    """Read DB_TIMEOUT_S from environment with a conservative default."""
    return float(os.environ.get("DB_TIMEOUT_S", str(DEFAULT_DB_TIMEOUT_S)))


def mask_phone_for_log(text: str) -> str:
    """Redact Bangladeshi mobile phone numbers before writing application logs."""
    translated = text.translate(BANGLA_TO_ASCII_DIGITS)
    return PHONE_LOG_PATTERN.sub(
        lambda m: f"{m.group(0)[:4]}***{m.group(0)[-2:]}",
        translated,
    )


def normalize_bd_phone(raw: str | None) -> str | None:
    """Normalize Bangla/ASCII Bangladeshi mobile numbers to ^8801[3-9][0-9]{8}$."""
    if not raw or not isinstance(raw, str):
        return None
    cleaned = PHONE_SEPARATOR_PATTERN.sub("", raw.strip().translate(BANGLA_TO_ASCII_DIGITS))
    if cleaned.startswith("+"):
        cleaned = cleaned[1:]
    if not re.fullmatch(r"[0-9]+", cleaned):
        return None
    if len(cleaned) == 11 and cleaned.startswith("01"):
        cleaned = f"88{cleaned}"
    return cleaned if BD_PHONE_PATTERN.match(cleaned) else None


async def _connect() -> psycopg.AsyncConnection[Any]:
    """Open a short-lived async PostgreSQL connection bounded by DB_TIMEOUT_S."""
    timeout = max(1, int(get_db_timeout_s()))
    return await psycopg.AsyncConnection.connect(
        get_database_url(),
        connect_timeout=timeout,
        autocommit=False,
    )


async def claim_user_turn(
    *,
    session_id: str,
    channel: str,
    channel_user_id: str,
    external_message_id: str | None,
    message_text: str,
) -> ClaimResult:
    """Atomically claim an inbound user turn before running LLM, RAG, or lockout."""
    async with asyncio.timeout(get_db_timeout_s()):
        async with await _connect() as conn:
            async with conn.transaction():
                async with conn.cursor(row_factory=dict_row) as cur:
                    await cur.execute(
                        """
                        INSERT INTO chat_logs (
                            session_id,
                            channel_user_id,
                            channel,
                            external_message_id,
                            role,
                            processing_status,
                            message_text
                        ) VALUES (%s, %s, %s, %s, 'user', 'processing', %s)
                        ON CONFLICT (channel, channel_user_id, external_message_id)
                            WHERE role = 'user' AND external_message_id IS NOT NULL
                        DO NOTHING
                        RETURNING id
                        """,
                        (
                            session_id,
                            channel_user_id,
                            channel,
                            external_message_id,
                            message_text,
                        ),
                    )
                    inserted = await cur.fetchone()
                    if inserted is not None:
                        return ClaimResult(
                            status="claimed",
                            user_log_id=int(inserted["id"]),
                        )

                    # Conflict on (channel, channel_user_id, external_message_id).
                    await cur.execute(
                        """
                        SELECT
                            id,
                            processing_status,
                            response_payload,
                            created_at < NOW() - INTERVAL '2 minutes' AS is_stale
                        FROM chat_logs
                        WHERE channel = %s
                          AND channel_user_id = %s
                          AND external_message_id = %s
                          AND role = 'user'
                        LIMIT 1
                        """,
                        (channel, channel_user_id, external_message_id),
                    )
                    existing = await cur.fetchone()
                    if existing is None:
                        return ClaimResult(status="in_progress")

                    status = existing["processing_status"]
                    if status == "processing":
                        if not existing["is_stale"]:
                            return ClaimResult(status="in_progress")
                        await cur.execute(
                            """
                            UPDATE chat_logs
                            SET processing_status = 'processing',
                                message_text = %s,
                                created_at = NOW()
                            WHERE id = %s
                              AND processing_status = 'processing'
                              AND created_at < NOW() - INTERVAL '2 minutes'
                            RETURNING id
                            """,
                            (message_text, existing["id"]),
                        )
                        reclaimed = await cur.fetchone()
                        if reclaimed is not None:
                            return ClaimResult(
                                status="claimed",
                                user_log_id=int(reclaimed["id"]),
                            )
                        return ClaimResult(status="in_progress")

                    if status == "completed":
                        if existing["response_payload"] is not None:
                            cached = ChatResponse.model_validate(existing["response_payload"])
                            return ClaimResult(
                                status="completed",
                                user_log_id=int(existing["id"]),
                                cached_response=cached.model_copy(
                                    update={"is_duplicate": True}
                                ),
                            )
                        # Completed row missing cached payload; reclaim instead of permanent 409.
                        await cur.execute(
                            """
                            UPDATE chat_logs
                            SET processing_status = 'processing',
                                message_text = %s,
                                created_at = NOW()
                            WHERE id = %s
                              AND processing_status = 'completed'
                              AND response_payload IS NULL
                            RETURNING id
                            """,
                            (message_text, existing["id"]),
                        )
                        reclaimed = await cur.fetchone()
                        if reclaimed is not None:
                            return ClaimResult(
                                status="claimed",
                                user_log_id=int(reclaimed["id"]),
                            )
                        return ClaimResult(status="in_progress")

                    # Previous turn failed; allow a single safe reclaim.
                    await cur.execute(
                        """
                        UPDATE chat_logs
                        SET processing_status = 'processing',
                            message_text = %s,
                            created_at = NOW()
                        WHERE id = %s
                          AND processing_status = 'failed'
                        RETURNING id
                        """,
                        (message_text, existing["id"]),
                    )
                    reclaimed = await cur.fetchone()
                    if reclaimed is not None:
                        return ClaimResult(
                            status="claimed",
                            user_log_id=int(reclaimed["id"]),
                        )
                    return ClaimResult(status="in_progress")


async def complete_turn(
    *,
    user_log_id: int,
    response: ChatResponse,
    sentiment: str | None,
    staff_alert_sent: bool,
    channel: str,
) -> None:
    """Persist the completed assistant row and update the claimed user row atomically."""
    payload_json = json.dumps(response.model_dump(mode="json"), ensure_ascii=False)
    cited_json = json.dumps(response.cited_sources, ensure_ascii=False)
    reason_val = response.escalation_reason.value if response.escalation_reason else None

    async with asyncio.timeout(get_db_timeout_s()):
        async with await _connect() as conn:
            async with conn.transaction():
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        INSERT INTO chat_logs (
                            session_id,
                            channel_user_id,
                            channel,
                            role,
                            processing_status,
                            message_text,
                            language,
                            intent,
                            sentiment,
                            injection_suspected,
                            escalated_to_human,
                            escalation_reason,
                            cited_sources,
                            response_payload,
                            staff_alert_sent,
                            latency_ms
                        ) VALUES (
                            %s, %s, %s, 'assistant', 'completed',
                            %s, %s, %s, %s, %s, %s, %s,
                            %s::jsonb, %s::jsonb, %s, %s
                        )
                        """,
                        (
                            response.session_id,
                            response.channel_user_id,
                            channel,
                            response.reply,
                            response.language.value,
                            response.intent.value,
                            sentiment,
                            response.injection_suspected,
                            response.escalated_to_human,
                            reason_val,
                            cited_json,
                            payload_json,
                            staff_alert_sent,
                            response.latency_ms,
                        ),
                    )
                    await cur.execute(
                        """
                        UPDATE chat_logs
                        SET processing_status = 'completed',
                            language = %s,
                            intent = %s,
                            sentiment = %s,
                            injection_suspected = %s,
                            escalated_to_human = %s,
                            escalation_reason = %s,
                            cited_sources = %s::jsonb,
                            response_payload = %s::jsonb,
                            staff_alert_sent = %s
                        WHERE id = %s
                        """,
                        (
                            response.language.value,
                            response.intent.value,
                            sentiment,
                            response.injection_suspected,
                            response.escalated_to_human,
                            reason_val,
                            cited_json,
                            payload_json,
                            staff_alert_sent,
                            user_log_id,
                        ),
                    )


async def mark_turn_failed(user_log_id: int) -> None:
    """Mark a claimed user row as failed so subsequent retries are not stuck in 409."""
    async with asyncio.timeout(get_db_timeout_s()):
        async with await _connect() as conn:
            async with conn.transaction():
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        UPDATE chat_logs
                        SET processing_status = 'failed'
                        WHERE id = %s AND processing_status = 'processing'
                        """,
                        (user_log_id,),
                    )


async def fetch_recent_history(
    *,
    channel: str,
    channel_user_id: str,
    session_id: str,
    exclude_id: int | None = None,
    limit: int = HISTORY_LIMIT,
) -> list[dict[str, str]]:
    """Fetch the last N completed turns scoped strictly to one tenant session."""
    async with asyncio.timeout(get_db_timeout_s()):
        async with await _connect() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                if exclude_id is not None:
                    await cur.execute(
                        """
                        SELECT role, message_text
                        FROM chat_logs
                        WHERE channel = %s
                          AND channel_user_id = %s
                          AND session_id = %s
                          AND processing_status = 'completed'
                          AND id <> %s
                        ORDER BY id DESC
                        LIMIT %s
                        """,
                        (channel, channel_user_id, session_id, exclude_id, limit),
                    )
                else:
                    await cur.execute(
                        """
                        SELECT role, message_text
                        FROM chat_logs
                        WHERE channel = %s
                          AND channel_user_id = %s
                          AND session_id = %s
                          AND processing_status = 'completed'
                        ORDER BY id DESC
                        LIMIT %s
                        """,
                        (channel, channel_user_id, session_id, limit),
                    )
                rows = await cur.fetchall()
    rows.reverse()
    return [{"role": row["role"], "content": row["message_text"]} for row in rows]


async def is_order_locked(*, channel: str, channel_user_id: str) -> bool:
    """Check per-user lockout BEFORE touching the orders table."""
    async with asyncio.timeout(get_db_timeout_s()):
        async with await _connect() as conn:
            async with conn.cursor() as cur:
                await cur.execute(
                    """
                    SELECT locked_until IS NOT NULL AND locked_until > NOW()
                    FROM order_verification_attempts
                    WHERE channel = %s AND channel_user_id = %s
                    """,
                    (channel, channel_user_id),
                )
                row = await cur.fetchone()
    return bool(row and row[0])


async def record_order_verification_failure(
    *,
    channel: str,
    channel_user_id: str,
) -> tuple[int, datetime | None]:
    """Atomically increment failed attempts in a 15m window; lock 30m at 2+ failures."""
    async with asyncio.timeout(get_db_timeout_s()):
        async with await _connect() as conn:
            async with conn.transaction():
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        INSERT INTO order_verification_attempts (
                            channel,
                            channel_user_id,
                            failed_attempts,
                            window_started_at,
                            locked_until,
                            last_attempt_at
                        ) VALUES (%s, %s, 1, NOW(), NULL, NOW())
                        ON CONFLICT (channel, channel_user_id) DO UPDATE SET
                            failed_attempts = CASE
                                WHEN order_verification_attempts.window_started_at
                                     < NOW() - INTERVAL '15 minutes'
                                     AND (
                                         order_verification_attempts.locked_until IS NULL
                                         OR order_verification_attempts.locked_until <= NOW()
                                     )
                                    THEN 1
                                ELSE order_verification_attempts.failed_attempts + 1
                            END,
                            window_started_at = CASE
                                WHEN order_verification_attempts.window_started_at
                                     < NOW() - INTERVAL '15 minutes'
                                     AND (
                                         order_verification_attempts.locked_until IS NULL
                                         OR order_verification_attempts.locked_until <= NOW()
                                     )
                                    THEN NOW()
                                ELSE order_verification_attempts.window_started_at
                            END,
                            locked_until = CASE
                                WHEN (
                                    CASE
                                        WHEN order_verification_attempts.window_started_at
                                             < NOW() - INTERVAL '15 minutes'
                                             AND (
                                                 order_verification_attempts.locked_until IS NULL
                                                 OR order_verification_attempts.locked_until <= NOW()
                                             )
                                            THEN 1
                                        ELSE order_verification_attempts.failed_attempts + 1
                                    END
                                ) >= 2 THEN NOW() + INTERVAL '30 minutes'
                                ELSE NULL
                            END,
                            last_attempt_at = NOW()
                        RETURNING failed_attempts, locked_until
                        """,
                        (channel, channel_user_id),
                    )
                    row = await cur.fetchone()
    assert row is not None
    return int(row[0]), row[1]


async def clear_order_verification_failures(
    *,
    channel: str,
    channel_user_id: str,
) -> None:
    """Clear prior failed attempts after a verified dual-factor order match."""
    async with asyncio.timeout(get_db_timeout_s()):
        async with await _connect() as conn:
            async with conn.transaction():
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        DELETE FROM order_verification_attempts
                        WHERE channel = %s AND channel_user_id = %s
                        """,
                        (channel, channel_user_id),
                    )


async def lookup_verified_order(
    lookup: OrderLookupInput,
) -> VerifiedOrderSummary | None:
    """Fetch an order only when order_id, full normalized phone, and sender all match."""
    async with asyncio.timeout(get_db_timeout_s()):
        async with await _connect() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    SELECT
                        order_id,
                        status,
                        total_bdt,
                        items_summary,
                        tracking_note,
                        expected_delivery_date
                    FROM orders
                    WHERE order_id = %s
                      AND customer_phone_normalized = %s
                      AND channel_user_id = %s
                    LIMIT 1
                    """,
                    (
                        lookup.order_id,
                        lookup.customer_phone_normalized,
                        lookup.channel_user_id,
                    ),
                )
                row = await cur.fetchone()
    if row is None:
        return None
    items = row["items_summary"] if isinstance(row["items_summary"], list) else []
    return VerifiedOrderSummary(
        order_id=row["order_id"],
        status=row["status"],
        total_bdt=row["total_bdt"],
        items_summary=items,
        tracking_note=row["tracking_note"],
        expected_delivery_date=row["expected_delivery_date"],
    )


async def search_knowledge_vector(
    *,
    vector_literal: str,
    min_similarity: float,
    limit: int = 12,
) -> list[dict[str, Any]]:
    """Retrieve knowledge chunks meeting cosine similarity threshold."""
    async with asyncio.timeout(get_db_timeout_s()):
        async with await _connect() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    SELECT
                        id,
                        source_filename,
                        content,
                        1 - (embedding <=> %s::vector) AS similarity
                    FROM knowledge_chunks
                    WHERE 1 - (embedding <=> %s::vector) >= %s
                    ORDER BY embedding <=> %s::vector ASC
                    LIMIT %s
                    """,
                    (
                        vector_literal,
                        vector_literal,
                        min_similarity,
                        vector_literal,
                        limit,
                    ),
                )
                return list(await cur.fetchall())


async def search_knowledge_keyword(
    *,
    tsquery: str,
    limit: int = 12,
) -> list[dict[str, Any]]:
    """Retrieve knowledge chunks matching a sanitized 'simple' Unicode tsquery."""
    if not tsquery:
        return []
    async with asyncio.timeout(get_db_timeout_s()):
        async with await _connect() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    SELECT
                        id,
                        source_filename,
                        content,
                        ts_rank_cd(search_tsv, to_tsquery('simple', %s)) AS rank
                    FROM knowledge_chunks
                    WHERE search_tsv @@ to_tsquery('simple', %s)
                    ORDER BY rank DESC, chunk_index ASC
                    LIMIT %s
                    """,
                    (tsquery, tsquery, limit),
                )
                return list(await cur.fetchall())


async def search_products_keyword(
    *,
    tsquery: str,
    limit: int = 5,
) -> list[dict[str, Any]]:
    """Retrieve active catalog products matching a sanitized 'simple' tsquery."""
    if not tsquery:
        return []
    async with asyncio.timeout(get_db_timeout_s()):
        async with await _connect() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    SELECT
                        sku,
                        name_en,
                        name_bn,
                        category,
                        description_en,
                        description_bn,
                        price_bdt,
                        stock_qty,
                        ts_rank_cd(search_tsv, to_tsquery('simple', %s)) AS rank
                    FROM products
                    WHERE is_active = TRUE
                      AND search_tsv @@ to_tsquery('simple', %s)
                    ORDER BY rank DESC, sku ASC
                    LIMIT %s
                    """,
                    (tsquery, tsquery, limit),
                )
                return list(await cur.fetchall())


async def replace_knowledge_file(
    *,
    source_filename: str,
    rows: list[tuple[object, ...]],
) -> int:
    """Replace all chunks for one KB file atomically inside a single transaction."""
    async with asyncio.timeout(get_db_timeout_s()):
        async with await _connect() as conn:
            async with conn.transaction():
                async with conn.cursor() as cur:
                    await cur.execute(
                        "DELETE FROM knowledge_chunks WHERE source_filename = %s",
                        (source_filename,),
                    )
                    if rows:
                        await cur.executemany(
                            """
                            INSERT INTO knowledge_chunks (
                                source_filename,
                                doc_language,
                                chunk_index,
                                content,
                                content_hash,
                                embedding,
                                metadata
                            ) VALUES (%s, %s, %s, %s, %s, %s::vector, %s::jsonb)
                            """,
                            rows,
                        )
    return len(rows)


async def upsert_products(rows: list[tuple[object, ...]]) -> int:
    """Upsert catalog products idempotently by SKU inside a single transaction."""
    if not rows:
        return 0
    async with asyncio.timeout(get_db_timeout_s()):
        async with await _connect() as conn:
            async with conn.transaction():
                async with conn.cursor() as cur:
                    await cur.executemany(
                        """
                        INSERT INTO products (
                            sku,
                            name_en,
                            name_bn,
                            category,
                            description_en,
                            description_bn,
                            price_bdt,
                            stock_qty,
                            is_active
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                        ON CONFLICT (sku) DO UPDATE SET
                            name_en = EXCLUDED.name_en,
                            name_bn = EXCLUDED.name_bn,
                            category = EXCLUDED.category,
                            description_en = EXCLUDED.description_en,
                            description_bn = EXCLUDED.description_bn,
                            price_bdt = EXCLUDED.price_bdt,
                            stock_qty = EXCLUDED.stock_qty,
                            is_active = EXCLUDED.is_active,
                            updated_at = NOW()
                        """,
                        rows,
                    )
    return len(rows)
