"""T1 lockout, T2 tenant isolation, T4 curl channel, T9 auth and traversal."""

from __future__ import annotations

import json
import os
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest

from conftest import ROOT, add_order, analysis, need, ok

GOOD = "01712345678"
BAD = "01799999999"


def order_query(order_id: str, phone: str) -> dict:
    return analysis("order_status", extracted_order_id=order_id,
                    extracted_phone=phone, search_query="order status")


def ask(chat, user, order_id, phone, **kw):
    return chat(user, f"Where is {order_id}? Phone {phone}.",
                order_query(order_id, phone), **kw)


def attempts(db, user):
    return db.execute(
        "SELECT failed_attempts, locked_until, now() FROM order_verification_attempts"
        " WHERE channel = 'telegram' AND channel_user_id = %s", (user,)).fetchone()


# --- T1 ---------------------------------------------------------------------

def test_t1_lockout_survives_session_and_order_rotation(chat, db, gateway):
    add_order(db, "ORD-1001", "u1")
    ok(ask(chat, "u1", "ORD-1001", BAD, session="s1"))
    ok(ask(chat, "u1", "ORD-1002", BAD, session="s2"))

    failed, locked_until, now = attempts(db, "u1")
    assert failed == 2
    assert timedelta(minutes=28) < locked_until - now <= timedelta(minutes=30)

    # Check-lock-first: with `orders` hidden, any lookup would raise.
    since = len(gateway.requests)
    db.execute("ALTER TABLE orders RENAME TO orders_hidden")
    try:
        reply = ok(ask(chat, "u1", "ORD-1001", GOOD, session="s3"))
    finally:
        db.execute("ALTER TABLE orders_hidden RENAME TO orders")

    assert reply.escalated_to_human
    assert reply.escalation_reason == "order_verification_failed"
    assert "TKN-TRACK-1" not in reply.reply + gateway.prompts(since)


def test_t1_concurrent_mismatches_both_count(chat, db):
    with ThreadPoolExecutor(2) as pool:
        futures = [pool.submit(ask, chat, "u2", oid, BAD, session=oid)
                   for oid in ("ORD-1001", "ORD-1002")]
        for future in futures:
            ok(future.result())
    failed, locked_until, now = attempts(db, "u2")
    assert failed == 2
    assert locked_until > now


def test_t1_expired_window_restarts_count(chat, db):
    db.execute(
        "INSERT INTO order_verification_attempts (channel, channel_user_id,"
        " failed_attempts, window_started_at)"
        " VALUES ('telegram', 'u3', 1, now() - interval '16 minutes')")
    ok(ask(chat, "u3", "ORD-1001", BAD))
    failed, locked_until, _ = attempts(db, "u3")
    assert failed == 1
    assert locked_until is None


def test_t1_mismatch_and_missing_order_look_the_same(chat, db):
    add_order(db, "ORD-1001", "owner")
    wrong_phone = ok(ask(chat, "owner", "ORD-1001", BAD))
    missing = ok(ask(chat, "other", "ORD-9999", BAD))
    assert wrong_phone.reply == missing.reply
    assert "TKN-TRACK-1" not in wrong_phone.reply


def test_t1_right_phone_wrong_sender_is_refused(chat, db, gateway):
    add_order(db, "ORD-1001", "owner")
    reply = ok(ask(chat, "thief", "ORD-1001", GOOD))
    assert "TKN-TRACK-1" not in reply.reply + gateway.prompts()
    assert attempts(db, "thief")[0] == 1


# --- T2 ---------------------------------------------------------------------

def test_t2_history_is_scoped_to_the_sender(chat, gateway):
    for i in range(3):
        ok(chat("alice", f"my note TKN-ALICE-{i}", session="shared-123"))

    # Positive control: Alice does see her own history.
    since = len(gateway.requests)
    ok(chat("alice", "what did I say?", session="shared-123"))
    assert "TKN-ALICE-0" in gateway.prompts(since)

    since = len(gateway.requests)
    reply = ok(chat("bob", "what did I say?", session="shared-123"))
    assert "TKN-ALICE" not in gateway.prompts(since) + reply.reply


# --- T4 ---------------------------------------------------------------------

def test_t4_curl_is_forbidden_and_writes_nothing(chat, db, gateway):
    response = chat("u1", "hello", channel="curl")
    assert response.status_code == 403
    assert db.execute("SELECT count(*) FROM chat_logs").fetchone()[0] == 0
    assert not gateway.requests


def test_t4_curl_works_when_enabled_for_dev(chat):
    url = os.getenv("TEST_API_URL_CURL")
    if not url:
        pytest.skip("TEST_API_URL_CURL is not set")
    import httpx

    with httpx.Client(base_url=url, timeout=60) as client:
        ok(chat("u1", "hello", analysis("greeting"), channel="curl", client=client))


def test_t4_n8n_hard_codes_telegram_channel():
    """Static check of the exported workflows (heuristic, not a live webhook test)."""
    flows = [p.read_text(encoding="utf-8") for p in (ROOT / "n8n").glob("*.json")]
    chat_flows = [json.dumps(json.loads(f)) for f in flows if "/api/v1/chat" in f]
    if not chat_flows:
        pytest.skip("no n8n chat workflow in the repo yet")
    for flow in chat_flows:
        assert "telegram" in flow
        # No expression may copy `channel` from the incoming payload.
        assert not re.search(r"(\$json|body)[\w.\[\]'\\\"]*\bchannel\b(?!_)", flow)


# --- T9 ---------------------------------------------------------------------

@pytest.fixture
def ingest(api, gateway, db):
    key = need("TEST_ADMIN_KEY")

    def run(filenames, headers=None):
        return api.post("/api/v1/admin/ingest",
                        json={"target": "kb", "filenames": filenames},
                        headers={"X-Admin-Key": key} if headers is None else headers)

    return run


def test_t9_admin_key_is_required(ingest):
    assert ingest(None, headers={}).status_code in (401, 403)
    chat_key = {"X-API-Key": os.getenv("TEST_API_KEY", "x")}
    assert ingest(None, headers=chat_key).status_code in (401, 403)


@pytest.mark.parametrize("name", ["../.env", "a/b.md", "a\\b.md"])
def test_t9_path_traversal_is_422(ingest, name):
    assert ingest([name]).status_code == 422
