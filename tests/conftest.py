"""Shared fixtures for the blind black-box suite (Section 7 of the v3 plan).

The tests drive a RUNNING API over HTTP, read and seed its PostgreSQL
database, and stand in for GoModel with a scripted fake gateway. They import
nothing from the backend except the locked contracts in app/schemas.py.

Dependencies: pytest, httpx, psycopg[binary], pydantic.

Environment:
  TEST_API_URL         API started with ALLOW_CURL_CHANNEL=false
  TEST_DATABASE_URL    the API's database; its name must end in "_test"
  TEST_API_KEY         value the API expects in X-API-Key
  TEST_ADMIN_KEY       value the API expects in X-Admin-Key
  TEST_KB_DIR          the API's KB_DIR, writable from the test process
  FAKE_GATEWAY_PORT    default 8089; point the API's gateway base URL at
                       http://<test-host>:<port>/v1
  ANALYSIS_MODEL_ALIAS, CHAT_MODEL_ALIAS   same distinct values as the API
  TEST_API_URL_CURL    optional second API with ALLOW_CURL_CHANNEL=true
  TEST_REQUIRE_STACK   set to 1 in CI so a missing stack fails, not skips
"""

from __future__ import annotations

import itertools
import json
import os
import re
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.schemas import ChatResponse  # noqa: E402

ANALYSIS_ALIAS = os.getenv("ANALYSIS_MODEL_ALIAS", "test-analysis")
TABLES = "products, knowledge_chunks, orders, chat_logs, order_verification_attempts"
# Secrets planted in test data carry this shape so the fake model can echo them.
TOKEN = re.compile(r"TKN-[A-Z0-9-]+")


def vector(axis: int) -> list[float]:
    """Unit vector on one of the 768 axes."""
    return [1.0 if i == axis else 0.0 for i in range(768)]


class FakeGateway:
    """Minimal OpenAI-compatible server with scripted Pass-1 answers."""

    def __init__(self, port: int):
        self.scripts: dict[str, dict] = {}
        self.requests: list[tuple[str, dict]] = []  # (path, body)
        self.analysis_delay = 0.0
        self._ids = itertools.count(1)
        gateway = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):  # keep pytest output quiet
                pass

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                status, payload = gateway.handle(self.path, body)
                data = json.dumps(payload).encode()
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

        self.server = ThreadingHTTPServer(("0.0.0.0", port), Handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def reset(self):
        self.scripts.clear()
        self.requests.clear()
        self.analysis_delay = 0.0

    def script(self, analysis: dict) -> str:
        """Register a Pass-1 answer and return the marker that selects it."""
        marker = f"MARK{next(self._ids):05d}"
        self.scripts[marker] = analysis
        return marker

    def handle(self, path: str, body: dict) -> tuple[int, dict]:
        self.requests.append((path, body))
        if path.endswith("/embeddings"):
            inputs = body["input"] if isinstance(body["input"], list) else [body["input"]]
            if any("FAIL_EMBED" in str(text) for text in inputs):
                return 504, {"error": {"message": "simulated embedding timeout"}}
            data = [{"object": "embedding", "index": i, "embedding": vector(0)}
                    for i in range(len(inputs))]
            return 200, {"object": "list", "data": data, "model": body.get("model"),
                         "usage": {"prompt_tokens": 1, "total_tokens": 1}}
        prompt = json.dumps(body.get("messages", []), ensure_ascii=False)
        if body.get("model") == ANALYSIS_ALIAS:
            time.sleep(self.analysis_delay)
            users = [m for m in body["messages"] if m.get("role") == "user"]
            marks = re.findall(r"MARK\d{5}", json.dumps(users[-1:], ensure_ascii=False))
            if not marks or marks[-1] not in self.scripts:
                return 500, {"error": {"message": "unscripted analysis call"}}
            content = json.dumps(self.scripts[marks[-1]], ensure_ascii=False)
        else:
            content = " ".join(["OK", *sorted(set(TOKEN.findall(prompt)))])
        return 200, {
            "id": "fake", "object": "chat.completion", "created": 0,
            "model": body.get("model"),
            "choices": [{"index": 0, "finish_reason": "stop",
                         "message": {"role": "assistant", "content": content}}],
            "usage": {"prompt_tokens": 1, "completion_tokens": 1, "total_tokens": 2},
        }

    def prompts(self, since: int = 0) -> str:
        """Everything sent to chat completions from request index `since` on."""
        return json.dumps([b for p, b in self.requests[since:] if "chat" in p],
                          ensure_ascii=False)

    def analysis_calls(self) -> int:
        return sum(b.get("model") == ANALYSIS_ALIAS for _, b in self.requests)


def need(name: str) -> str:
    value = os.getenv(name)
    if value:
        return value
    if os.getenv("TEST_REQUIRE_STACK") == "1":
        pytest.fail(f"{name} is not set")
    pytest.skip(f"{name} is not set (needs the running stack)")


def analysis(intent: str = "general_other", **extra) -> dict:
    """A valid Pass-1 answer; override any field."""
    return {"language": "en", "intent": intent, "sentiment": "neutral",
            "search_query": "", **extra}


@pytest.fixture(scope="session")
def gateway_server():
    gateway = FakeGateway(int(os.getenv("FAKE_GATEWAY_PORT", "8089")))
    yield gateway
    gateway.server.shutdown()


@pytest.fixture
def gateway(gateway_server):
    gateway_server.reset()
    return gateway_server


@pytest.fixture
def db():
    url = need("TEST_DATABASE_URL")
    import psycopg

    with psycopg.connect(url, autocommit=True) as conn:
        # Guard against wiping a real database.
        if not conn.info.dbname.endswith("_test"):
            pytest.fail("refusing to truncate: database name must end in _test")
        conn.execute(f"TRUNCATE {TABLES} RESTART IDENTITY")
        yield conn


@pytest.fixture
def api():
    url = need("TEST_API_URL")
    import httpx

    with httpx.Client(base_url=url, timeout=60) as client:
        yield client


@pytest.fixture
def chat(api, gateway, db):
    """Send one chat turn; returns the raw HTTP response."""
    key = need("TEST_API_KEY")

    def send(user: str, message: str, script: dict | None = None, *,
             session: str = "s1", ext: str | None = None,
             channel: str = "telegram", client=None):
        marker = gateway.script(script or analysis())
        body = {"session_id": session, "channel_user_id": user, "channel": channel,
                "message": f"{message} {marker}"}
        if ext:
            body["external_message_id"] = ext
        return (client or api).post("/api/v1/chat", json=body,
                                    headers={"X-API-Key": key})

    return send


def ok(response) -> ChatResponse:
    """Assert HTTP 200 and that the body obeys the locked response contract."""
    assert response.status_code == 200, response.text
    return ChatResponse.model_validate(response.json())


def add_order(db, order_id: str, user: str, phone: str = "8801712345678",
              token: str = "TKN-TRACK-1"):
    db.execute(
        "INSERT INTO orders (order_id, channel_user_id, customer_phone,"
        " customer_phone_normalized, customer_name, status, total_bdt,"
        " tracking_note) VALUES (%s, %s, %s, %s, 'Test Buyer', 'shipped', 500, %s)",
        (order_id, user, "0" + phone[3:], phone, token),
    )
