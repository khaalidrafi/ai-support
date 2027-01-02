#!/usr/bin/env python3
"""Smoke-test the running GoModel gateway.

Checks the configured chat and analysis aliases, verifies the pinned
gemini-embedding-001 alias returns 768-dim vectors, and flags whether
config/gomodel.yaml still uses the placeholder gemini-2.5-flash model.

Standard library only. Reads GOMODEL_BASE_URL, GOMODEL_MASTER_KEY, and the
optional CHAT_MODEL_ALIAS, ANALYSIS_MODEL_ALIAS, EMBEDDING_MODEL_ALIAS.
"""

import json
import os
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

EMBEDDING_DIMENSIONS = 768
PLACEHOLDER_MODEL = "gemini-2.5-flash"
PINNED_EMBEDDING_TARGET = "gemini/gemini-embedding-001"
REQUEST_TIMEOUT_S = 30


class CheckError(Exception):
    """A single smoke check failed."""


def request_json(method, url, api_key, payload=None):
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    request = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT_S) as response:
            body = response.read().decode("utf-8", errors="replace")
            status = response.status
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")[:300]
        raise CheckError(f"HTTP {exc.code}: {detail}") from exc
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise CheckError(f"request failed: {exc}") from exc

    try:
        parsed = json.loads(body)
    except json.JSONDecodeError as exc:
        raise CheckError(f"non-JSON response (HTTP {status}): {body[:200]}") from exc
    if not isinstance(parsed, dict):
        raise CheckError("response is not a JSON object")
    if parsed.get("error"):
        raise CheckError(f"gateway error: {parsed['error']}")
    return parsed


def check_chat_model(base_url, api_key, alias):
    """Call one virtual alias and require a non-empty assistant reply."""
    payload = {
        "model": alias,
        "messages": [{"role": "user", "content": "Reply with OK."}],
        "max_tokens": 16,
        "temperature": 0,
    }
    response = request_json("POST", f"{base_url}/chat/completions", api_key, payload)
    choices = response.get("choices")
    if not isinstance(choices, list) or not choices:
        raise CheckError("response has no choices")
    first = choices[0]
    message = first.get("message") if isinstance(first, dict) else None
    content = message.get("content") if isinstance(message, dict) else None
    if not isinstance(content, str) or not content.strip():
        raise CheckError("assistant content is empty")
    return content.strip()


def check_embedding_model(base_url, api_key, alias):
    """Call the pinned embedding alias once; never fail over to another model."""
    payload = {"model": alias, "input": "smoke test"}
    response = request_json("POST", f"{base_url}/embeddings", api_key, payload)
    data = response.get("data")
    if not isinstance(data, list) or not data or not isinstance(data[0], dict):
        raise CheckError("response has no embedding data")
    embedding = data[0].get("embedding")
    if not isinstance(embedding, list):
        raise CheckError("embedding is not a list")
    if len(embedding) != EMBEDDING_DIMENSIONS:
        raise CheckError(
            f"expected {EMBEDDING_DIMENSIONS} dimensions, got {len(embedding)}"
        )
    return len(embedding)


def find_config():
    """Locate config/gomodel.yaml from env, cwd, or this script's repo root."""
    candidates = []
    if os.environ.get("GOMODEL_CONFIG"):
        candidates.append(Path(os.environ["GOMODEL_CONFIG"]))
    candidates.append(Path.cwd() / "config" / "gomodel.yaml")
    candidates.append(Path(__file__).resolve().parent.parent / "config" / "gomodel.yaml")
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    return None


def check_embedding_config(config_path):
    """Require support-embedding to pin gemini-embedding-001 with no failover."""
    text = config_path.read_text(encoding="utf-8")
    match = re.search(
        r"^\s*-\s*source:\s*support-embedding\s*$(.*?)(?=^\s*-\s*source:|\Z)",
        text,
        re.MULTILINE | re.DOTALL,
    )
    if not match:
        raise CheckError("support-embedding entry not found in config")
    block = match.group(1)
    if re.search(r"^\s*(targets|strategy):", block, re.MULTILINE):
        raise CheckError("support-embedding must use a single target, not failover")
    target = re.search(r"^\s*target:\s*(\S+)\s*$", block, re.MULTILINE)
    if not target or target.group(1) != PINNED_EMBEDDING_TARGET:
        raise CheckError(
            f"support-embedding target must be {PINNED_EMBEDDING_TARGET}"
        )


def check_placeholder(config_path):
    """Return line numbers where the placeholder model still appears."""
    lines = config_path.read_text(encoding="utf-8").splitlines()
    return [
        number
        for number, line in enumerate(lines, start=1)
        if PLACEHOLDER_MODEL in line
    ]


def main():
    base_url = os.environ.get("GOMODEL_BASE_URL", "").strip().rstrip("/")
    master_key = os.environ.get("GOMODEL_MASTER_KEY", "").strip()
    if not base_url:
        print("FAIL  GOMODEL_BASE_URL is not set")
        return 1
    if not master_key:
        print("FAIL  GOMODEL_MASTER_KEY is not set")
        return 1
    if not base_url.endswith("/v1"):
        base_url += "/v1"

    chat_alias = os.environ.get("CHAT_MODEL_ALIAS", "support-chat")
    analysis_alias = os.environ.get("ANALYSIS_MODEL_ALIAS", "support-analysis")
    embedding_alias = os.environ.get("EMBEDDING_MODEL_ALIAS", "support-embedding")

    failures = 0
    warnings = 0

    for label, alias in (("chat", chat_alias), ("analysis", analysis_alias)):
        try:
            reply = check_chat_model(base_url, master_key, alias)
            print(f"PASS  {label} model '{alias}' responded: {reply[:60]!r}")
        except CheckError as exc:
            failures += 1
            print(f"FAIL  {label} model '{alias}': {exc}")

    try:
        dimensions = check_embedding_model(base_url, master_key, embedding_alias)
        print(
            f"PASS  embedding model '{embedding_alias}' returned {dimensions} dimensions"
        )
    except CheckError as exc:
        failures += 1
        print(f"FAIL  embedding model '{embedding_alias}': {exc}")

    config_path = find_config()
    if config_path is None:
        warnings += 1
        print("WARN  config/gomodel.yaml not found; skipped config checks")
    else:
        try:
            check_embedding_config(config_path)
            print(
                f"PASS  {config_path} pins support-embedding to "
                f"{PINNED_EMBEDDING_TARGET} with no failover"
            )
        except CheckError as exc:
            failures += 1
            print(f"FAIL  {config_path}: {exc}")

        placeholder_lines = check_placeholder(config_path)
        if placeholder_lines:
            warnings += 1
            line_list = ", ".join(str(line) for line in placeholder_lines)
            print(
                f"WARN  {config_path} still uses placeholder {PLACEHOLDER_MODEL} "
                f"(lines {line_list})"
            )
        else:
            print(f"PASS  {config_path} does not use placeholder {PLACEHOLDER_MODEL}")

    print(f"SUMMARY  failures={failures} warnings={warnings}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
