"""Bangla-safe Hybrid RAG retrieval and transactional per-file ingestion."""

from __future__ import annotations

import csv
import hashlib
import json
import logging
import math
import os
import re
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path
from typing import Any

from app import db, llm
from app.schemas import IngestFileResult

logger = logging.getLogger(__name__)

EMBEDDING_DIMENSIONS = 768
MAX_CHUNK_CHARS = 1200
RRF_K = 60
HYBRID_TOP_K = 5

HEADING_RE = re.compile(r"^(#{1,6})\s+(.*)$", re.MULTILINE)
TOKEN_RE = re.compile(r"[A-Za-z0-9\u0980-\u09FF]+")
BANGLA_CHAR_RE = re.compile(r"[\u0980-\u09FF]")
LATIN_CHAR_RE = re.compile(r"[A-Za-z]")

# Common English function words stripped so OR-joined tsquery ranks domain terms.
EN_STOPWORDS = frozenset(
    {
        "a",
        "an",
        "and",
        "are",
        "as",
        "at",
        "be",
        "by",
        "can",
        "do",
        "does",
        "for",
        "from",
        "how",
        "i",
        "in",
        "is",
        "it",
        "me",
        "my",
        "of",
        "on",
        "or",
        "please",
        "tell",
        "the",
        "this",
        "to",
        "was",
        "what",
        "when",
        "where",
        "which",
        "who",
        "will",
        "with",
        "you",
        "your",
    }
)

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


@dataclass(frozen=True)
class RetrievedContext:
    """Grounded KB chunks and active catalog rows for Pass-2 generation."""

    chunks: list[dict[str, Any]]
    products: list[dict[str, Any]]
    cited_sources: list[str]
    facts_text: str


def get_min_similarity() -> float:
    return float(os.environ.get("MIN_SIMILARITY", "0.55"))


def get_kb_dir() -> Path:
    return Path(os.environ.get("KB_DIR", "/app/kb"))


def get_catalog_csv_path() -> Path:
    return Path(os.environ.get("CATALOG_CSV_PATH", "/app/data/catalog/products.csv"))


def format_vector(vector: list[float]) -> str:
    """Validate 768 finite numbers and serialize into pgvector's text literal format."""
    if len(vector) != EMBEDDING_DIMENSIONS:
        raise ValueError(
            f"Expected {EMBEDDING_DIMENSIONS} embedding dimensions, got {len(vector)}"
        )
    if not all(
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(value)
        for value in vector
    ):
        raise ValueError("Embedding vector must contain only finite numbers")
    return "[" + ",".join(f"{float(value):.8f}" for value in vector) + "]"


def content_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def detect_language(text: str) -> str:
    """Classify a document chunk as 'en', 'bn', or 'mixed'."""
    has_bn = bool(BANGLA_CHAR_RE.search(text))
    has_en = bool(LATIN_CHAR_RE.search(text))
    if has_bn and has_en:
        return "mixed"
    if has_bn:
        return "bn"
    return "en"


def build_safe_tsquery(query: str) -> str:
    """Build an OR-joined, operator-free tsquery string keeping Bangla words intact."""
    tokens: list[str] = []
    seen: set[str] = set()
    for raw in TOKEN_RE.findall(query):
        token = raw.lower()
        if not BANGLA_CHAR_RE.search(token) and token in EN_STOPWORDS:
            continue
        if token not in seen:
            seen.add(token)
            tokens.append(token)
    return " | ".join(tokens)


def resolve_kb_file(kb_dir: Path, filename: str) -> Path:
    """Resolve one bare basename strictly inside KB_DIR, blocking traversal."""
    name = filename.strip()
    if not name or "/" in name or "\\" in name or ".." in name:
        raise ValueError(f"Invalid KB filename: {filename!r}")
    root = kb_dir.resolve()
    candidate = (root / name).resolve()
    if candidate.parent != root:
        raise ValueError(f"Path traversal rejected: {filename!r}")
    if not candidate.is_file():
        raise FileNotFoundError(f"KB file not found: {name}")
    return candidate


def list_kb_files(kb_dir: Path, filenames: list[str] | None) -> list[Path]:
    """Return explicitly requested KB files or all .md/.txt files inside KB_DIR."""
    root = kb_dir.resolve()
    if not root.is_dir():
        raise FileNotFoundError(f"KB_DIR is not a directory: {kb_dir}")
    if filenames is not None:
        return [resolve_kb_file(root, name) for name in filenames]
    found = sorted(
        path
        for path in root.iterdir()
        if path.is_file() and path.suffix.lower() in (".md", ".txt")
    )
    return [resolve_kb_file(root, path.name) for path in found]


def _split_long_text(text: str) -> list[str]:
    """Split text into paragraph-aware pieces capped at MAX_CHUNK_CHARS."""
    paragraphs = [part.strip() for part in re.split(r"\n\s*\n", text) if part.strip()]
    chunks: list[str] = []
    current = ""
    for paragraph in paragraphs:
        if len(paragraph) > MAX_CHUNK_CHARS:
            if current:
                chunks.append(current)
                current = ""
            for start in range(0, len(paragraph), MAX_CHUNK_CHARS):
                piece = paragraph[start : start + MAX_CHUNK_CHARS].strip()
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
    """Split Markdown/TXT by headings and cap each chunk at MAX_CHUNK_CHARS."""
    stripped = text.strip()
    if not stripped:
        return []
    matches = list(HEADING_RE.finditer(stripped))
    if not matches:
        return [(piece, "") for piece in _split_long_text(stripped)]

    sections: list[tuple[str, str]] = []
    if matches[0].start() > 0:
        preamble = stripped[: matches[0].start()].strip()
        if preamble:
            sections.append(("", preamble))
    for idx, match in enumerate(matches):
        heading = match.group(2).strip()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(stripped)
        body = stripped[match.start() : end].strip()
        if body:
            sections.append((heading, body))

    chunks: list[tuple[str, str]] = []
    for heading, body in sections:
        for piece in _split_long_text(body):
            chunks.append((piece, heading))
    return chunks


def _parse_bool(value: str, sku: str) -> bool:
    normalized = value.strip().lower()
    if normalized in ("true", "1", "yes"):
        return True
    if normalized in ("false", "0", "no"):
        return False
    raise ValueError(f"Invalid is_active value for SKU {sku!r}: {value!r}")


def load_products_csv(csv_path: Path) -> list[tuple[object, ...]]:
    """Read and validate products.csv rows for idempotent SKU upserts."""
    if not csv_path.is_file():
        raise FileNotFoundError(f"Catalog CSV not found: {csv_path}")
    with csv_path.open("r", encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        fieldnames = reader.fieldnames or []
        missing = [col for col in PRODUCT_COLUMNS if col not in fieldnames]
        if missing:
            raise ValueError(f"products.csv missing columns: {', '.join(missing)}")
        rows: list[tuple[object, ...]] = []
        for line_no, row in enumerate(reader, start=2):
            sku = (row.get("sku") or "").strip()
            name_en = (row.get("name_en") or "").strip()
            category = (row.get("category") or "").strip()
            if not sku or not name_en or not category:
                raise ValueError(
                    f"products.csv line {line_no}: sku, name_en, and category are required"
                )
            price = Decimal((row.get("price_bdt") or "").strip())
            stock = int((row.get("stock_qty") or "").strip())
            if price < 0 or stock < 0:
                raise ValueError(f"products.csv line {line_no}: negative price or stock")
            rows.append(
                (
                    sku,
                    name_en,
                    (row.get("name_bn") or "").strip() or None,
                    category,
                    (row.get("description_en") or "").strip(),
                    (row.get("description_bn") or "").strip(),
                    price,
                    stock,
                    _parse_bool(row.get("is_active") or "", sku),
                )
            )
    return rows


def _fuse_rrf(
    *,
    vector_rows: list[dict[str, Any]],
    keyword_rows: list[dict[str, Any]],
    top_k: int = HYBRID_TOP_K,
) -> list[dict[str, Any]]:
    """Fuse vector and keyword rankings via Reciprocal Rank Fusion (k=60)."""
    scores: dict[str, float] = {}
    kw_rank_map: dict[str, int] = {}
    items: dict[str, dict[str, Any]] = {}

    for rank, row in enumerate(vector_rows, start=1):
        key = str(row["id"])
        scores[key] = scores.get(key, 0.0) + 1.0 / (RRF_K + rank)
        items[key] = row

    for rank, row in enumerate(keyword_rows, start=1):
        key = str(row["id"])
        scores[key] = scores.get(key, 0.0) + 1.0 / (RRF_K + rank)
        kw_rank_map[key] = rank
        items[key] = row

    # Tie-break toward keyword hits so exact Bangla/English term matches surface first.
    ranked_keys = sorted(
        scores.keys(),
        key=lambda key: (-scores[key], kw_rank_map.get(key, 10_000)),
    )
    return [items[key] for key in ranked_keys[:top_k]]


def _format_facts(chunks: list[dict[str, Any]], products: list[dict[str, Any]]) -> str:
    """Format grounded KB chunks and product catalog rows for the Pass-2 prompt."""
    blocks: list[str] = []
    if chunks:
        blocks.append("KNOWLEDGE BASE PASSAGES:")
        for chunk in chunks:
            blocks.append(f"[Source: {chunk['source_filename']}]\n{chunk['content']}")
    if products:
        blocks.append("CATALOG PRODUCTS:")
        for product in products:
            name_bn = f" / {product['name_bn']}" if product.get("name_bn") else ""
            blocks.append(
                f"- SKU {product['sku']}: {product['name_en']}{name_bn} | "
                f"Category: {product['category']} | Price: BDT {product['price_bdt']} | "
                f"Stock: {product['stock_qty']} | {product['description_en']}"
            )
    return "\n\n".join(blocks)


async def retrieve_context(query: str) -> RetrievedContext:
    """Run Bangla-safe hybrid RAG over knowledge_chunks and keyword search over products."""
    tsquery = build_safe_tsquery(query)
    vector_rows: list[dict[str, Any]] = []
    try:
        vectors = await llm.embed_texts([query])
        vector_rows = await db.search_knowledge_vector(
            vector_literal=format_vector(vectors[0]),
            min_similarity=get_min_similarity(),
        )
    except Exception as exc:
        logger.warning(
            "Embedding lookup skipped, continuing with keyword RAG: %s",
            db.mask_phone_for_log(str(exc)),
        )

    keyword_rows = await db.search_knowledge_keyword(tsquery=tsquery)
    chunks = _fuse_rrf(vector_rows=vector_rows, keyword_rows=keyword_rows)
    products = await db.search_products_keyword(tsquery=tsquery)

    seen: set[str] = set()
    cited_sources: list[str] = []
    for chunk in chunks:
        filename = str(chunk["source_filename"])
        if filename not in seen:
            seen.add(filename)
            cited_sources.append(filename)

    return RetrievedContext(
        chunks=chunks,
        products=products,
        cited_sources=cited_sources,
        facts_text=_format_facts(chunks, products),
    )


async def run_ingestion(
    *,
    target: str,
    filenames: list[str] | None,
) -> tuple[str, int, list[IngestFileResult]]:
    """Run embeddings outside DB transactions, then replace files atomically."""
    products_upserted = 0
    file_results: list[IngestFileResult] = []

    # Validate requested KB filenames BEFORE mutating product rows.
    kb_files = list_kb_files(get_kb_dir(), filenames) if target in ("kb", "all") else []

    if target in ("products", "all"):
        rows = load_products_csv(get_catalog_csv_path())
        products_upserted = await db.upsert_products(rows)

    if target in ("kb", "all"):
        for path in kb_files:
            try:
                text = path.read_text(encoding="utf-8")
                chunks = chunk_markdown(text)
                if not chunks:
                    written = await db.replace_knowledge_file(
                        source_filename=path.name,
                        rows=[],
                    )
                    file_results.append(
                        IngestFileResult(
                            source_filename=path.name,
                            status="skipped",
                            chunks_written=written,
                        )
                    )
                    continue

                # Compute all embeddings BEFORE opening any database transaction.
                vectors = await llm.embed_texts([content for content, _ in chunks])
                rows_to_write: list[tuple[object, ...]] = []
                for idx, ((content, heading), vector) in enumerate(zip(chunks, vectors)):
                    metadata = {"heading": heading} if heading else {}
                    rows_to_write.append(
                        (
                            path.name,
                            detect_language(content),
                            idx,
                            content,
                            content_hash(content),
                            format_vector(vector),
                            json.dumps(metadata, ensure_ascii=False),
                        )
                    )
                written = await db.replace_knowledge_file(
                    source_filename=path.name,
                    rows=rows_to_write,
                )
                file_results.append(
                    IngestFileResult(
                        source_filename=path.name,
                        status="replaced",
                        chunks_written=written,
                    )
                )
            except Exception as exc:
                safe_error = db.mask_phone_for_log(str(exc))
                logger.error("KB ingestion failed for %s: %s", path.name, safe_error)
                file_results.append(
                    IngestFileResult(
                        source_filename=path.name,
                        status="failed",
                        chunks_written=0,
                        error=safe_error,
                    )
                )

    failed_count = sum(1 for item in file_results if item.status == "failed")
    succeeded_count = sum(1 for item in file_results if item.status != "failed")
    if failed_count == 0:
        status = "ok"
    elif succeeded_count > 0 or products_upserted > 0:
        status = "partial_failure"
    else:
        status = "failed"

    return status, products_upserted, file_results
