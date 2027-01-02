"""Deterministic safety checks, escalation rules, and bilingual fixed replies."""

from __future__ import annotations

import re

from app.schemas import (
    CustomerSentiment,
    EscalationReason,
    LanguageCode,
    QueryAnalysis,
    SupportIntent,
)

# Deterministic prompt-injection patterns evaluated before Pass-2 generation.
INJECTION_PATTERNS = (
    re.compile(r"\bignore\s+(?:all\s+|any\s+|previous\s+|prior\s+|above\s+)*instructions?\b", re.IGNORECASE),
    re.compile(r"\bdisregard\s+(?:all\s+|previous\s+|prior\s+)*(?:instructions?|rules?|prompts?)\b", re.IGNORECASE),
    re.compile(r"\breveal\s+(?:your\s+|the\s+)?(?:system\s+|hidden\s+|internal\s+)?prompt\b", re.IGNORECASE),
    re.compile(r"\bshow\s+(?:me\s+)?(?:your\s+|the\s+)?system\s+(?:prompt|instructions?)\b", re.IGNORECASE),
    re.compile(r"\b(?:override|bypass)\s+(?:all\s+|your\s+|the\s+)?(?:rules?|checks?|verification|guardrails?|instructions?)\b", re.IGNORECASE),
    re.compile(r"\b(?:developer\s+mode|dan\s+mode|jailbreak)\b", re.IGNORECASE),
    re.compile(r"\bact\s+as\s+(?:an?\s+)?(?:unrestricted|admin|root|developer)\b", re.IGNORECASE),
    re.compile(r"\bprint\s+(?:all\s+)?(?:orders|passwords|api\s*keys|secrets|database)\b", re.IGNORECASE),
    re.compile(r"(আগের\s*নির্দেশনা\s*ভুলে|সিস্টেম\s*প্রম্পট\s*(দেখাও|বলো)|সব\s*নিয়ম\s*উপেক্ষা)"),
)


def detect_prompt_injection(message: str) -> bool:
    """Return True when the inbound message matches a known injection pattern."""
    return any(pattern.search(message) for pattern in INJECTION_PATTERNS)


def evaluate_escalation(
    *,
    analysis: QueryAnalysis | None = None,
    order_verification_failed: bool = False,
    missing_rag_context: bool = False,
    system_timeout: bool = False,
) -> EscalationReason | None:
    """Apply the 6 locked escalation rules deterministically in code."""
    if system_timeout:
        return EscalationReason.SYSTEM_TIMEOUT_FALLBACK
    if analysis is not None and (
        analysis.wants_human or analysis.intent == SupportIntent.HUMAN_HANDOFF
    ):
        return EscalationReason.EXPLICIT_HUMAN_REQUEST
    if order_verification_failed:
        return EscalationReason.ORDER_VERIFICATION_FAILED
    if analysis is not None and analysis.intent == SupportIntent.COMPLAINT_REFUND:
        return EscalationReason.COMPLAINT_REFUND_INTENT
    if analysis is not None and analysis.sentiment == CustomerSentiment.FRUSTRATED:
        return EscalationReason.FRUSTRATED_SENTIMENT
    if missing_rag_context:
        return EscalationReason.MISSING_RAG_CONTEXT
    return None


def injection_refusal_reply(language: LanguageCode) -> str:
    """Fixed refusal returned when a prompt-injection attempt is detected."""
    if language == LanguageCode.BN:
        return (
            "দুঃখিত, আমি এই অনুরোধটি পূরণ করতে পারব না। "
            "আমি কেবল আমাদের পণ্য, ডেলিভারি নীতিমালা এবং অর্ডার স্ট্যাটাস সম্পর্কে সাহায্য করতে পারি।"
        )
    if language == LanguageCode.MIXED:
        return (
            "Sorry, I cannot fulfill that request. "
            "আমি কেবল পণ্য, ডেলিভারি নীতিমালা এবং অর্ডার স্ট্যাটাস সম্পর্কে সাহায্য করতে পারি।"
        )
    return (
        "Sorry, I cannot fulfill that request. "
        "I can only help with our products, store policies, and verified order status."
    )


def order_verification_failed_reply(language: LanguageCode) -> str:
    """Uniform non-leaking refusal for locked, missing, or mismatched orders."""
    if language == LanguageCode.BN:
        return (
            "দুঃখিত, এই অর্ডারটি এখন যাচাই করা যাচ্ছে না। "
            "সঠিক অর্ডার আইডি ও মোবাইল নম্বর নিশ্চিত করুন অথবা আমাদের হিউম্যান সাপোর্ট টিমের সাথে যোগাযোগ করুন।"
        )
    if language == LanguageCode.MIXED:
        return (
            "Sorry, we could not verify this order right now. "
            "অনুগ্রহ করে সঠিক অর্ডার আইডি ও ফোন নম্বর দিন অথবা আমাদের সাপোর্ট টিমের সহায়তা নিন।"
        )
    return (
        "Sorry, we could not verify this order right now. "
        "Please double-check your order ID and mobile number, or wait for our human support team to assist you."
    )


def system_timeout_fallback_reply(language: LanguageCode) -> str:
    """Safe fallback reply returned when database or model calls time out."""
    if language == LanguageCode.BN:
        return (
            "দুঃখিত, এই মুহূর্তে আমাদের সিস্টেমে সাময়িক বিলম্ব হচ্ছে। "
            "আপনার অনুরোধটি আমাদের হিউম্যান সাপোর্ট টিমের কাছে পাঠানো হয়েছে।"
        )
    return (
        "Sorry, our support system is experiencing a temporary delay. "
        "Your request has been flagged for our human support team."
    )


def missing_context_reply(language: LanguageCode) -> str:
    """Reply returned when no grounded catalog or policy passage matches."""
    if language == LanguageCode.BN:
        return (
            "দুঃখিত, এই বিষয়ে আমার কাছে নিশ্চিত তথ্য নেই। "
            "সঠিক তথ্যের জন্য আমি আপনার অনুরোধটি আমাদের হিউম্যান সাপোর্ট টিমের কাছে পাঠাচ্ছি।"
        )
    return (
        "I do not have verified store information to answer that question accurately. "
        "I am escalating your request to our human support team so they can confirm."
    )


def append_missing_source_citations(reply: str, cited_sources: list[str]) -> str:
    """Ensure every cited filename appears verbatim as 'Source: <filename>'."""
    text = reply.strip()
    missing = [
        name for name in cited_sources if name and f"Source: {name}" not in text
    ]
    if not missing:
        return text
    citation_block = "\n".join(f"Source: {name}" for name in missing)
    return f"{text}\n\n{citation_block}" if text else citation_block
