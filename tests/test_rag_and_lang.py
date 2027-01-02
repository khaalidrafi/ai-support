"""T8 keyword search, T11 QueryAnalysis, Bangla-digit phone, T9 re-ingestion."""

from __future__ import annotations

from pathlib import Path

import pytest
from pydantic import ValidationError

from app.schemas import IngestResponse, OrderLookupInput, QueryAnalysis
from conftest import add_order, analysis, need, ok, vector

# --- T8 ---------------------------------------------------------------------

EN_DOC = "7-day refund policy for unopened items TKN-DOC-EN"
BN_DOC = "ঢাকার ভিতরে ডেলিভারি চার্জ ৬০ টাকা এবং সময় ২৪ ঘণ্টা TKN-DOC-BN"


def add_chunk(db, filename, index, language, content, axis):
    db.execute(
        "INSERT INTO knowledge_chunks (source_filename, doc_language, chunk_index,"
        " content, content_hash, embedding) VALUES (%s, %s, %s, %s, 'x', %s::vector)",
        (filename, language, index, content, str(vector(axis))))


@pytest.fixture
def knowledge(db):
    """Targets are far from the query vector and decoys are identical to it,
    so only the keyword half of hybrid search can surface a target."""
    add_chunk(db, "refund_policy.md", 0, "en", EN_DOC, axis=1)
    add_chunk(db, "delivery_bn.txt", 0, "bn", BN_DOC, axis=2)
    for i in range(30):
        add_chunk(db, "decoy.md", i, "en", f"unrelated filler {i}", axis=0)


@pytest.mark.parametrize("language, query, filename, token", [
    ("en", "What is the refund window for broken box?", "refund_policy.md", "TKN-DOC-EN"),
    ("bn", "আমার অর্ডারের ডেলিভারি চার্জ কত টাকা?", "delivery_bn.txt", "TKN-DOC-BN"),
])
def test_t8_partial_word_overlap_still_retrieves(
        chat, gateway, knowledge, language, query, filename, token):
    reply = ok(chat("u1", query, analysis(
        "policy_faq", language=language, search_query=query,
        needs_policy_or_price_rag=True)))
    assert token in gateway.prompts()
    assert filename in reply.cited_sources
    assert f"Source: {filename}" in reply.reply


def test_t8_tsquery_punctuation_is_harmless(chat, knowledge):
    query = "refund & policy' (test) | ! :*"
    reply = ok(chat("u1", query, analysis(
        "policy_faq", search_query=query, needs_policy_or_price_rag=True)))
    assert reply.escalation_reason != "system_timeout_fallback"
    assert "refund_policy.md" in reply.cited_sources


def test_t8_simple_config_keeps_bangla_words_whole(db):
    lexemes = db.execute(
        "SELECT tsvector_to_array(to_tsvector('simple', %s))",
        ("ডেলিভারি চার্জ ঘণ্টা",)).fetchone()[0]
    assert {"ডেলিভারি", "চার্জ", "ঘণ্টা"} <= set(lexemes)


# --- T9 ---------------------------------------------------------------------

@pytest.fixture
def ingest(api, gateway, db):
    key = need("TEST_ADMIN_KEY")

    def run(filenames, headers=None):
        return api.post("/api/v1/admin/ingest",
                        json={"target": "kb", "filenames": filenames},
                        headers={"X-Admin-Key": key} if headers is None else headers)

    return run


@pytest.fixture
def policy_file():
    path = Path(need("TEST_KB_DIR")) / "zz_test_policy.md"
    yield path
    path.unlink(missing_ok=True)


def sections(*tokens):
    # Long, separately headed sections so any reasonable chunker splits them.
    return "\n\n".join(f"## Section {t}\n\n" + f"{t} warranty terms apply here. " * 60
                       for t in tokens)


def rows(db):
    return db.execute(
        "SELECT chunk_index, content FROM knowledge_chunks"
        " WHERE source_filename = 'zz_test_policy.md' ORDER BY chunk_index").fetchall()


def test_t9_reingest_replaces_and_failure_rolls_back(ingest, db, policy_file):
    def run(*tokens):
        policy_file.write_text(sections(*tokens), encoding="utf-8")
        response = ingest([policy_file.name])
        assert response.status_code == 200, response.text
        return IngestResponse.model_validate(response.json())

    assert run("TKN-ONE", "TKN-TWO", "TKN-THREE").status == "ok"
    before = len(rows(db))
    assert before >= 3

    result = run("TKN-ONE", "TKN-TWO")
    kept = rows(db)
    assert result.status == "ok"
    assert len(kept) < before
    assert result.files[0].chunks_written == len(kept)
    assert [i for i, _ in kept] == list(range(kept[0][0], kept[0][0] + len(kept)))
    assert not any("TKN-THREE" in content for _, content in kept)

    # Embedding fails on the last section: old rows must stay untouched.
    failed = run("TKN-NEW", "FAIL_EMBED")
    assert failed.status in ("failed", "partial_failure")
    assert rows(db) == kept


# --- T11 --------------------------------------------------------------------

BASE = {"language": "bn", "intent": "greeting", "sentiment": "neutral"}


def test_t11_extra_keys_ignored_and_empty_query_kept():
    result = QueryAnalysis.model_validate({
        **BASE, "search_query": "", "extracted_order_id": "ORD-not-real",
        "extra_model_note": "ignored"})
    assert result.search_query == ""
    assert result.extracted_order_id is None
    assert not hasattr(result, "extra_model_note")


@pytest.mark.parametrize("raw, expected", [
    ("ord-1042", "ORD-1042"),
    (" ORD-1042 ", "ORD-1042"),
    ("ORD-১০৪২", "ORD-1042"),
    ("ORD-12", None),
    ("ORD-12345678901", None),
    ("ORD-١٠٤٢", None),       # Arabic-Indic digits are not accepted
    ("' OR 1=1 --", None),
    (1042, None),
])
def test_t11_order_id_is_normalized_or_cleared(raw, expected):
    assert QueryAnalysis.model_validate(
        {**BASE, "extracted_order_id": raw}).extracted_order_id == expected


# --- Bangla-digit phone -----------------------------------------------------


def ask(chat, user, order_id, phone):
    return chat(user, f"Where is {order_id}? Phone {phone}.", analysis(
        "order_status", extracted_order_id=order_id, extracted_phone=phone,
        search_query="order status"))


def attempts(db, user):
    return db.execute(
        "SELECT failed_attempts FROM order_verification_attempts"
        " WHERE channel = 'telegram' AND channel_user_id = %s", (user,)).fetchone()


@pytest.mark.parametrize("phone", [
    "০১৭১২৩৪৫৬৭৮",      # local form
    "৮৮০১৭১২৩৪৫৬৭৮",    # country code
    "+৮৮০ ১৭১২-৩৪৫৬৭৮",  # plus sign and separators
])
def test_bangla_digit_phone_normalizes_before_matching(chat, db, gateway, phone):
    add_order(db, "ORD-1001", "u1")
    reply = ok(ask(chat, "u1", "ORD-1001", phone))
    assert not reply.escalated_to_human
    assert "TKN-TRACK-1" in reply.reply + gateway.prompts()
    row = attempts(db, "u1")
    assert row is None or row[0] == 0


def test_lookup_contract_rejects_unnormalized_bangla_phone():
    with pytest.raises(ValidationError):
        OrderLookupInput(order_id="ORD-1001", channel="telegram", channel_user_id="u1",
                         customer_phone_normalized="৮৮০১৭১২৩৪৫৬৭৮")
