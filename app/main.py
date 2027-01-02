"""FastAPI entrypoint for AI Support Layer B."""

from __future__ import annotations

import asyncio
import hmac
import logging
import os
import time

from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import JSONResponse

from app import db, escalation, llm, rag
from app.schemas import (
    ChatRequest,
    ChatResponse,
    EscalationReason,
    IngestRequest,
    IngestResponse,
    LanguageCode,
    OrderLookupInput,
    SupportIntent,
    VerifiedOrderSummary,
)

logger = logging.getLogger(__name__)

app = FastAPI(title="AI Support Backend", version="0.2.0")


def _get_total_deadline_s() -> float:
    return float(os.environ.get("TOTAL_REQUEST_DEADLINE_S", "20"))


def _allow_curl_channel() -> bool:
    return os.environ.get("ALLOW_CURL_CHANNEL", "false").strip().lower() == "true"


def _verify_secret(provided: str | None, env_name: str) -> None:
    """Compare an API key header in constant time against its configured env var."""
    expected = os.environ.get(env_name, "").strip()
    if not expected:
        raise HTTPException(status_code=500, detail=f"{env_name} is not configured")
    if not provided or not hmac.compare_digest(provided.strip(), expected):
        raise HTTPException(status_code=401, detail="Invalid or missing API key")


def _elapsed_ms(start: float) -> int:
    return max(0, int((time.monotonic() - start) * 1000))


def _format_verified_order(order: VerifiedOrderSummary) -> str:
    """Format a verified dual-factor order snapshot for Pass-2 grounding."""
    lines = [
        "VERIFIED ORDER:",
        f"- Order ID: {order.order_id}",
        f"- Status: {order.status}",
        f"- Total: BDT {order.total_bdt}",
    ]
    if order.tracking_note:
        lines.append(f"- Tracking: {order.tracking_note}")
    if order.expected_delivery_date:
        lines.append(f"- Expected Delivery: {order.expected_delivery_date.isoformat()}")
    if order.items_summary:
        lines.append(f"- Items: {order.items_summary}")
    return "\n".join(lines)


def _fallback_response(
    *,
    req: ChatRequest,
    start: float,
    language: LanguageCode = LanguageCode.EN,
    intent: SupportIntent = SupportIntent.GENERAL_OTHER,
) -> ChatResponse:
    """Build a contract-valid timeout/DB-down fallback without touching the database."""
    return ChatResponse(
        session_id=req.session_id,
        channel_user_id=req.channel_user_id,
        reply=escalation.system_timeout_fallback_reply(language),
        language=language,
        intent=intent,
        escalated_to_human=True,
        escalation_reason=EscalationReason.SYSTEM_TIMEOUT_FALLBACK,
        cited_sources=[],
        injection_suspected=False,
        is_duplicate=False,
        latency_ms=_elapsed_ms(start),
    )


def _ask_for_order_details_reply(language: LanguageCode) -> str:
    """Politely request order ID and phone when neither candidate was provided."""
    if language == LanguageCode.BN:
        return (
            "আপনার অর্ডারের অবস্থা জানাতে অনুগ্রহ করে অর্ডার আইডি (যেমন ORD-1001) "
            "এবং অর্ডারে ব্যবহৃত মোবাইল নম্বরটি দিন।"
        )
    if language == LanguageCode.MIXED:
        return (
            "Please share your order ID (e.g. ORD-1001) and registered mobile number — "
            "তাহলেই আমি অর্ডারের আপডেট জানাতে পারব।"
        )
    return (
        "Please share your order ID (for example ORD-1001) and the mobile number "
        "used for the order so I can check its status."
    )


@app.get("/healthz")
async def healthz() -> dict[str, str]:
    """Liveness probe matching the docker-compose fastapi healthcheck."""
    return {"status": "ok"}


@app.post("/api/v1/chat", response_model=ChatResponse)
async def chat_endpoint(
    req: ChatRequest,
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
) -> ChatResponse | JSONResponse:
    """Process one bilingual customer support turn with deterministic guardrails."""
    start = time.monotonic()
    _verify_secret(x_api_key, "APP_API_KEY")

    # Reject dev-only curl ingress before touching chat_logs or the model gateway.
    if req.channel == "curl" and not _allow_curl_channel():
        raise HTTPException(
            status_code=403,
            detail="Channel 'curl' is disabled in this environment",
        )

    user_log_id: int | None = None
    sentiment: str | None = None
    language = LanguageCode.EN
    intent = SupportIntent.GENERAL_OTHER

    try:
        async with asyncio.timeout(_get_total_deadline_s()):
            try:
                claim = await db.claim_user_turn(
                    session_id=req.session_id,
                    channel=req.channel,
                    channel_user_id=req.channel_user_id,
                    external_message_id=req.external_message_id,
                    message_text=req.message,
                )
            except Exception as exc:
                logger.error(
                    "Database unavailable during claim for user=%s: %s",
                    req.channel_user_id,
                    db.mask_phone_for_log(str(exc)),
                )
                return _fallback_response(req=req, start=start)

            if claim.status == "in_progress":
                return JSONResponse(
                    status_code=409,
                    content={"detail": "Message is already being processed"},
                )
            if claim.status == "completed" and claim.cached_response is not None:
                return claim.cached_response

            user_log_id = claim.user_log_id
            history = await db.fetch_recent_history(
                channel=req.channel,
                channel_user_id=req.channel_user_id,
                session_id=req.session_id,
                exclude_id=user_log_id,
            )

            # Deterministic prompt-injection refusal skips Pass-1 and Pass-2 generation.
            if escalation.detect_prompt_injection(req.message):
                detected_lang = LanguageCode(rag.detect_language(req.message))
                response = ChatResponse(
                    session_id=req.session_id,
                    channel_user_id=req.channel_user_id,
                    reply=escalation.injection_refusal_reply(detected_lang),
                    language=detected_lang,
                    intent=SupportIntent.GENERAL_OTHER,
                    escalated_to_human=False,
                    escalation_reason=None,
                    cited_sources=[],
                    injection_suspected=True,
                    is_duplicate=False,
                    latency_ms=_elapsed_ms(start),
                )
                if user_log_id is not None:
                    await db.complete_turn(
                        user_log_id=user_log_id,
                        response=response,
                        sentiment=None,
                        staff_alert_sent=False,
                        channel=req.channel,
                    )
                return response

            analysis = await llm.analyze_query(message=req.message, history=history)
            language = analysis.language
            intent = analysis.intent
            sentiment = analysis.sentiment.value

            if analysis.injection_suspected:
                response = ChatResponse(
                    session_id=req.session_id,
                    channel_user_id=req.channel_user_id,
                    reply=escalation.injection_refusal_reply(language),
                    language=language,
                    intent=intent,
                    escalated_to_human=False,
                    escalation_reason=None,
                    cited_sources=[],
                    injection_suspected=True,
                    is_duplicate=False,
                    latency_ms=_elapsed_ms(start),
                )
                if user_log_id is not None:
                    await db.complete_turn(
                        user_log_id=user_log_id,
                        response=response,
                        sentiment=sentiment,
                        staff_alert_sent=False,
                        channel=req.channel,
                    )
                return response

            order_verification_failed = False
            missing_rag_context = False
            cited_sources: list[str] = []
            verified_facts = ""
            skip_pass2_reply: str | None = None

            if analysis.intent == SupportIntent.ORDER_STATUS:
                # Always check per-user lockout FIRST before touching the orders table.
                if await db.is_order_locked(
                    channel=req.channel,
                    channel_user_id=req.channel_user_id,
                ):
                    order_verification_failed = True
                    skip_pass2_reply = escalation.order_verification_failed_reply(
                        language
                    )
                else:
                    normalized_phone = db.normalize_bd_phone(req.provided_phone)
                    if normalized_phone is None:
                        normalized_phone = db.normalize_bd_phone(
                            analysis.extracted_phone
                        )
                    order_id = analysis.extracted_order_id
                    submitted_order_id = bool(order_id)
                    submitted_phone = bool(
                        (req.provided_phone or "").strip()
                        or (analysis.extracted_phone or "").strip()
                    )
                    if not submitted_order_id and not submitted_phone:
                        skip_pass2_reply = _ask_for_order_details_reply(language)
                    elif not order_id or not normalized_phone:
                        await db.record_order_verification_failure(
                            channel=req.channel,
                            channel_user_id=req.channel_user_id,
                        )
                        order_verification_failed = True
                        skip_pass2_reply = escalation.order_verification_failed_reply(
                            language
                        )
                    else:
                        lookup = OrderLookupInput(
                            order_id=order_id,
                            customer_phone_normalized=normalized_phone,
                            channel=req.channel,
                            channel_user_id=req.channel_user_id,
                        )
                        order = await db.lookup_verified_order(lookup)
                        if order is None:
                            await db.record_order_verification_failure(
                                channel=req.channel,
                                channel_user_id=req.channel_user_id,
                            )
                            order_verification_failed = True
                            skip_pass2_reply = (
                                escalation.order_verification_failed_reply(language)
                            )
                        else:
                            await db.clear_order_verification_failures(
                                channel=req.channel,
                                channel_user_id=req.channel_user_id,
                            )
                            verified_facts = _format_verified_order(order)

            elif analysis.needs_policy_or_price_rag or analysis.intent in (
                SupportIntent.POLICY_FAQ,
                SupportIntent.PRODUCT_INQUIRY,
            ):
                rag_query = analysis.search_query or req.message
                retrieved = await rag.retrieve_context(rag_query)
                cited_sources = retrieved.cited_sources
                verified_facts = retrieved.facts_text
                if not retrieved.chunks and not retrieved.products:
                    missing_rag_context = True

            reason = escalation.evaluate_escalation(
                analysis=analysis,
                order_verification_failed=order_verification_failed,
                missing_rag_context=missing_rag_context,
            )

            if skip_pass2_reply is not None:
                reply_text = skip_pass2_reply
            elif missing_rag_context and reason == EscalationReason.MISSING_RAG_CONTEXT:
                reply_text = escalation.missing_context_reply(language)
            else:
                raw_reply = await llm.generate_reply(
                    message=req.message,
                    history=history,
                    language=language,
                    verified_facts=verified_facts,
                )
                reply_text = escalation.append_missing_source_citations(
                    raw_reply,
                    cited_sources,
                )

            response = ChatResponse(
                session_id=req.session_id,
                channel_user_id=req.channel_user_id,
                reply=reply_text,
                language=language,
                intent=intent,
                escalated_to_human=reason is not None,
                escalation_reason=reason,
                cited_sources=cited_sources,
                injection_suspected=False,
                is_duplicate=False,
                latency_ms=_elapsed_ms(start),
            )
            if user_log_id is not None:
                await db.complete_turn(
                    user_log_id=user_log_id,
                    response=response,
                    sentiment=sentiment,
                    staff_alert_sent=response.escalated_to_human,
                    channel=req.channel,
                )
            return response

    except Exception as exc:
        logger.error(
            "Chat turn failed for user=%s: %s",
            req.channel_user_id,
            db.mask_phone_for_log(str(exc)),
        )
        fallback = _fallback_response(
            req=req,
            start=start,
            language=language,
            intent=intent,
        )
        if user_log_id is not None:
            try:
                await db.mark_turn_failed(user_log_id)
            except Exception as fail_exc:
                logger.error(
                    "Failed to mark turn as failed: %s",
                    db.mask_phone_for_log(str(fail_exc)),
                )
        return fallback


@app.post("/api/v1/admin/ingest", response_model=IngestResponse)
async def ingest_endpoint(
    req: IngestRequest,
    x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"),
) -> IngestResponse:
    """Admin-only transactional KB and CSV catalog ingestion endpoint."""
    start = time.monotonic()
    _verify_secret(x_admin_key, "ADMIN_API_KEY")

    try:
        status, products_upserted, files = await rag.run_ingestion(
            target=req.target,
            filenames=req.filenames,
        )
    except ValueError as exc:
        logger.warning("Ingestion validation error: %s", db.mask_phone_for_log(str(exc)))
        raise HTTPException(
            status_code=422,
            detail="Invalid ingestion request",
        ) from exc
    except FileNotFoundError as exc:
        logger.warning("Ingestion source not found: %s", db.mask_phone_for_log(str(exc)))
        raise HTTPException(
            status_code=404,
            detail="Requested ingestion source was not found",
        ) from exc

    return IngestResponse(
        status=status,  # type: ignore[arg-type]
        products_upserted=products_upserted,
        files=files,
        latency_ms=_elapsed_ms(start),
    )
