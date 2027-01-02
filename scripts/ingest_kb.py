#!/usr/bin/env python3
"""Ingest kb/*.md and data/catalog/products.csv into PostgreSQL.

Embeddings are computed through GoModel using EMBEDDING_MODEL_ALIAS before
any database transaction starts. Each KB file is replaced transactionally
(DELETE then INSERT) and products are upserted idempotently by SKU.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import os
import re
import sys
from decimal import Decimal
from pathlib import Path

import psycopg
from openai import OpenAI

EMBEDDING_DIMENSIONS = 768
MAX_CHUNK_CHARS = 1200
HEADING_RE = re.compile(r"^(#{1,6})\s+(.*)$", re.MULTILINE)

DELETE_KNOWLEDGE_SQL = """
DELETE FROM knowledge_chunks
WHERE source_filename = %s
"""

INSERT_KNOWLEDGE_SQL = """
INSERT INTO knowledge_chunks (
    source_filename,
    doc_language,
    chunk_index,
    content,
    content_hash,
    embedding,
    metadata
) VALUES (%s, %s, %s, %s, %s, %s::vector, %s::jsonb)
"""

UPSERT_PRODUCT_SQL = """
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
"""

PRODUCT_COLUMNS = (
    "sku",
    "name_en",
    "name_bn",
    "category",
    "description_en",
    "description_bn",
    "price_bdt",
    "stock_qty",
    "is_active",
)


def repo_root() -> Path:
    """Return the repository root from this script's location."""
    return Path(__file__).resolve().parent.parent


def resolve_kb_file(kb_dir: Path, filename: str) -> Path:
    """Resolve one bare KB basename and reject any path traversal."""
    name = filename.strip()
    if not name or "/" in name or "\\" in name or ".." in name:
        raise ValueError(f"invalid KB filename: {filename!r}")
    root = kb_dir.resolve()
    candidate = (root / name).resolve()
    if candidate.parent != root:
        raise ValueError(f"path traversal rejected: {filename!r}")
    if not candidate.is_file():
        raise FileNotFoundError(f"KB file not found: {name}")
    return candidate


def list_kb_files(kb_dir: Path, filenames: list[str] | None) -> list[Path]:
    """Return requested files or all kb/*.md files in sorted order."""
    root = kb_dir.resolve()
    if not root.is_dir():
        raise FileNotFoundError(f"KB_DIR is not a directory: {kb_dir}")
    if filenames:
        return [resolve_kb_file(root, name) for name in filenames]
    return [resolve_kb_file(root, path.name) for path in sorted(root.glob("*.md"))]


def split_long_text(text: str) -> list[str]:
    """Split text into paragraph-aware chunks capped at MAX_CHUNK_CHARS."""
    paragraphs = [part.strip() for part in re.split(r"\n\s*\n", text) if part.strip()]
    chunks: list[str] = []
    current = ""
    for paragraph in paragraphs:
        if len(paragraph) > MAX_CHUNK_CHARS:
            if current:
                chunks.append(current)
                current = ""
            for start in range(0, len(paragraph), MAX_CHUNK_CHARS):
                piece = paragraph[start:start + MAX_CHUNK_CHARS].strip()
                if piece:
                    chunks.append(piece)
        elif current and len(current) + len(paragraph) + 2 > MAX_CHUNK_CHARS:
            chunks.append(current)
            current = paragraph
        else:
            current = f"{current}\n\n{paragraph}" if current else paragraph
    if current:
        chunks.append(current)
    return chunks


def chunk_markdown(text: str) -> list[tuple[str, str]]:
    """Split Markdown by headings and return (content, heading) chunks."""
    text = text.strip()
    if not text:
        return []
    matches = list(HEADING_RE.finditer(text))
    sections: list[tuple[str, str]] = []
    if not matches:
        sections.append(("", text))
    else:
        preamble = text[:matches[0].start()].strip()
        if preamble:
            sections.append(("", preamble))
        for index, match in enumerate(matches):
            end = matches[index + 1].start() if index + 1 < len(matches) else len(text)
            heading = match.group(2).strip()
            body = text[match.end():end].strip()
            heading_line = match.group(0).strip()
            section = f"{heading_line}\n\n{body}".strip() if body else heading_line
            sections.append((heading, section))
    chunks: list[tuple[str, str]] = []
    for heading, section in sections:
        for content in split_long_text(section):
            chunks.append((content, heading))
    return chunks


def detect_language(text: str) -> str:
    """Classify a chunk as en, bn, or mixed using Bangla Unicode range."""
    has_bangla = any("\u0980" <= char <= "\u09ff" for char in text)
    has_latin = any("a" <= char.lower() <= "z" for char in text)
    if has_bangla and has_latin:
        return "mixed"
    if has_bangla:
        return "bn"
    return "en"


def content_hash(content: str) -> str:
    """Return the SHA-256 hex digest of chunk content."""
    return hashlib.sha256(content.encode("utf-8")).hexdigest()


def format_vector(vector: list[float]) -> str:
    """Format a 768-dim vector for a pgvector %s::vector parameter."""
    if len(vector) != EMBEDDING_DIMENSIONS:
        raise RuntimeError(
            f"expected {EMBEDDING_DIMENSIONS} dimensions, got {len(vector)}"
        )
    cleaned: list[float] = []
    for value in vector:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise RuntimeError("embedding contains a non-numeric value")
        number = float(value)
        if not math.isfinite(number):
            raise RuntimeError("embedding contains a non-finite value")
        cleaned.append(number)
    return json.dumps(cleaned, separators=(",", ":"))


def build_gateway_client() -> tuple[OpenAI, str]:
    """Create a no-retry GoModel client and return it with the embedding alias."""
    base_url = os.environ.get("GOMODEL_BASE_URL", "").strip().rstrip("/")
    master_key = os.environ.get("GOMODEL_MASTER_KEY", "").strip()
    if not base_url:
        raise RuntimeError("GOMODEL_BASE_URL is not set")
    if not master_key:
        raise RuntimeError("GOMODEL_MASTER_KEY is not set")
    if not base_url.endswith("/v1"):
        base_url += "/v1"
    alias = os.environ.get("EMBEDDING_MODEL_ALIAS", "support-embedding").strip()
    if not alias:
        alias = "support-embedding"
    timeout = float(os.environ.get("EMBED_TIMEOUT_S", "15"))
    client = OpenAI(
        base_url=base_url,
        api_key=master_key,
        max_retries=0,
        timeout=timeout,
    )
    return client, alias


def embed_texts(client: OpenAI, alias: str, texts: list[str]) -> list[list[float]]:
    """Request embeddings for a batch of texts from the single pinned alias."""
    if not texts:
        return []
    response = client.embeddings.create(model=alias, input=texts)
    items = list(getattr(response, "data", []) or [])
    if len(items) != len(texts):
        raise RuntimeError(
            f"expected {len(texts)} embeddings, got {len(items)}"
        )
    items.sort(key=lambda item: getattr(item, "index", 0))
    vectors: list[list[float]] = []
    for item in items:
        embedding = getattr(item, "embedding", None)
        if not isinstance(embedding, list):
            raise RuntimeError("embedding response item has no vector")
        if len(embedding) != EMBEDDING_DIMENSIONS:
            raise RuntimeError(
                f"expected {EMBEDDING_DIMENSIONS} dimensions, got {len(embedding)}"
            )
        vectors.append([float(value) for value in embedding])
    return vectors


def prepare_kb_rows(
    path: Path, client: OpenAI, alias: str
) -> list[tuple[object, ...]]:
    """Chunk one KB file and compute its embeddings outside any transaction."""
    text = path.read_text(encoding="utf-8")
    chunks = chunk_markdown(text)
    if not chunks:
        return []
    vectors = embed_texts(client, alias, [content for content, _ in chunks])
    rows: list[tuple[object, ...]] = []
    for index, ((content, heading), vector) in enumerate(zip(chunks, vectors)):
        metadata = {"heading": heading} if heading else {}
        rows.append(
            (
                path.name,
                detect_language(content),
                index,
                content,
                content_hash(content),
                format_vector(vector),
                json.dumps(metadata, ensure_ascii=False),
            )
        )
    return rows


def parse_bool(value: str, sku: str) -> bool:
    """Parse CSV boolean text and reject ambiguous values."""
    normalized = value.strip().lower()
    if normalized in ("true", "1", "yes"):
        return True
    if normalized in ("false", "0", "no"):
        return False
    raise ValueError(f"invalid is_active value for SKU {sku!r}: {value!r}")


def load_products(csv_path: Path) -> list[tuple[object, ...]]:
    """Read and validate products.csv rows for idempotent SKU upserts."""
    if not csv_path.is_file():
        raise FileNotFoundError(f"catalog CSV not found: {csv_path}")
    with csv_path.open("r", encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        fieldnames = reader.fieldnames or []
        missing = [column for column in PRODUCT_COLUMNS if column not in fieldnames]
        if missing:
            raise ValueError(f"products.csv missing columns: {', '.join(missing)}")
        rows: list[tuple[object, ...]] = []
        for line_number, row in enumerate(reader, start=2):
            sku = (row.get("sku") or "").strip()
            if not sku:
                raise ValueError(f"products.csv line {line_number}: empty sku")
            name_en = (row.get("name_en") or "").strip()
            category = (row.get("category") or "").strip()
            if not name_en or not category:
                raise ValueError(
                    f"products.csv line {line_number}: missing name_en or category"
                )
            price_text = (row.get("price_bdt") or "").strip()
            stock_text = (row.get("stock_qty") or "").strip()
            price = Decimal(price_text)
            stock = int(stock_text)
            if price < 0 or stock < 0:
                raise ValueError(
                    f"products.csv line {line_number}: negative price or stock"
                )
            name_bn = (row.get("name_bn") or "").strip() or None
            description_en = (row.get("description_en") or "").strip()
            description_bn = (row.get("description_bn") or "").strip()
            is_active = parse_bool(row.get("is_active") or "", sku)
            rows.append(
                (
                    sku,
                    name_en,
                    name_bn,
                    category,
                    description_en,
                    description_bn,
                    price,
                    stock,
                    is_active,
                )
            )
    return rows


def upsert_products(conn: psycopg.Connection, rows: list[tuple[object, ...]]) -> int:
    """Upsert all catalog rows by SKU in one transaction."""
    if not rows:
        return 0
    with conn.transaction():
        with conn.cursor() as cursor:
            cursor.executemany(UPSERT_PRODUCT_SQL, rows)
    return len(rows)


def replace_knowledge_file(
    conn: psycopg.Connection, filename: str, rows: list[tuple[object, ...]]
) -> int:
    """Delete old chunks and insert new chunks for one file transactionally."""
    with conn.transaction():
        with conn.cursor() as cursor:
            cursor.execute(DELETE_KNOWLEDGE_SQL, (filename,))
            if rows:
                cursor.executemany(INSERT_KNOWLEDGE_SQL, rows)
    return len(rows)


def parse_args(argv: list[str] | None) -> argparse.Namespace:
    """Parse optional paths and KB basenames."""
    parser = argparse.ArgumentParser(description="Ingest KB docs and product catalog.")
    parser.add_argument(
        "--kb-dir",
        default=os.environ.get("KB_DIR") or str(repo_root() / "kb"),
        help="Directory containing KB markdown files.",
    )
    parser.add_argument(
        "--catalog-csv",
        default=os.environ.get("CATALOG_CSV_PATH")
        or str(repo_root() / "data" / "catalog" / "products.csv"),
        help="Path to products.csv.",
    )
    parser.add_argument(
        "--filenames",
        nargs="*",
        default=None,
        help="Optional KB basenames to ingest instead of all kb/*.md files.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    """Run embeddings first, then transactional DB writes, and report results."""
    args = parse_args(argv)
    database_url = os.environ.get("DATABASE_URL", "").strip()
    if not database_url:
        print("ERROR: DATABASE_URL is not set", file=sys.stderr)
        return 1
    try:
        kb_files = list_kb_files(Path(args.kb_dir), args.filenames)
        product_rows = load_products(Path(args.catalog_csv))
        client, alias = build_gateway_client()
    except (OSError, ValueError, RuntimeError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1

    prepared: list[tuple[str, list[tuple[object, ...]]]] = []
    failed_files: list[str] = []
    for path in kb_files:
        try:
            rows = prepare_kb_rows(path, client, alias)
            prepared.append((path.name, rows))
        except Exception as exc:
            failed_files.append(path.name)
            print(f"FAIL {path.name}: {exc}", file=sys.stderr)

    try:
        with psycopg.connect(database_url) as conn:
            upserted = upsert_products(conn, product_rows)
            print(f"UPSERTED products={upserted}")
            for filename, rows in prepared:
                replaced = replace_knowledge_file(conn, filename, rows)
                print(f"REPLACED {filename} chunks={replaced}")
    except Exception as exc:
        print(f"ERROR database: {exc}", file=sys.stderr)
        return 1

    print(
        f"SUMMARY files_replaced={len(prepared)} "
        f"files_failed={len(failed_files)} products={len(product_rows)}"
    )
    return 1 if failed_files else 0


if __name__ == "__main__":
    sys.exit(main())
