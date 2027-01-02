"""T3 claim-first idempotency and escalation invariants."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor

import pytest
from pydantic import ValidationError

from app.schemas import ChatResponse, EscalationReason
from conftest import analysis, ok


# --- T3 ---------------------------------------------------------------------

def test_t3_duplicate_delivery_runs_and_alerts_once(chat, db, gateway):
    gateway.analysis_delay = 2.0  # keep the first request "processing"
    script = analysis("complaint_refund", sentiment="frustrated",
                      search_query="refund")

    def send():
        return chat("u1", "I want a refund", script, ext="tg-9001")

    with ThreadPoolExecutor(2) as pool:
        first, second = [f.result() for f in (pool.submit(send), pool.submit(send))]
    assert sorted([first.status_code, second.status_code]) == [200, 409]

    original = ok(first if first.status_code == 200 else second)
    assert original.escalated_to_human and not original.is_duplicate

    replay = ok(send())
    assert replay.is_duplicate and replay.escalated_to_human
    # Same cached answer; only the duplicate flag may differ.
    skip = {"is_duplicate"}
    assert replay.model_dump(exclude=skip) == original.model_dump(exclude=skip)

    assert gateway.analysis_calls() == 1
    counts = dict(db.execute(
        "SELECT role, count(*) FROM chat_logs GROUP BY role").fetchall())
    assert counts == {"user": 1, "assistant": 1}


def test_t3_same_message_id_from_another_sender_is_not_a_duplicate(chat):
    ok(chat("u1", "hello", analysis("greeting"), ext="tg-1"))
    assert not ok(chat("u2", "hello", analysis("greeting"), ext="tg-1")).is_duplicate


# --- Escalation invariants --------------------------------------------------

REPLY = {"session_id": "s", "channel_user_id": "u", "reply": "r", "language": "en",
         "intent": "general_other", "latency_ms": 0}


@pytest.mark.parametrize("flag, reason", [(True, None), (False, "missing_rag_context"),
                                          (True, "banana")])
def test_response_rejects_inconsistent_escalation(flag, reason):
    with pytest.raises(ValidationError):
        ChatResponse(**REPLY, escalated_to_human=flag, escalation_reason=reason)


@pytest.mark.parametrize("flag, reason", [(True, None), (False, "missing_rag_context"),
                                          (True, "banana")])
def test_database_rejects_inconsistent_escalation(db, flag, reason):
    import psycopg

    with pytest.raises(psycopg.errors.CheckViolation):
        db.execute(
            "INSERT INTO chat_logs (session_id, channel_user_id, channel, role,"
            " message_text, escalated_to_human, escalation_reason)"
            " VALUES ('s', 'u', 'telegram', 'assistant', 'r', %s, %s)", (flag, reason))


def test_six_escalation_reasons_are_locked():
    assert {r.value for r in EscalationReason} == {
        "explicit_human_request", "frustrated_sentiment", "complaint_refund_intent",
        "missing_rag_context", "order_verification_failed", "system_timeout_fallback"}


@pytest.mark.parametrize("script, reason", [
    (analysis("human_handoff", wants_human=True), "explicit_human_request"),
    (analysis("general_other", sentiment="frustrated"), "frustrated_sentiment"),
    (analysis("complaint_refund"), "complaint_refund_intent"),
])
def test_api_escalates_from_analysis(chat, script, reason):
    reply = ok(chat("u1", "please help", script))
    assert reply.escalated_to_human
    assert reply.escalation_reason == reason
