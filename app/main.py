"""Minimal FastAPI entrypoint for AI Support Layer B (Slice 1)."""

from fastapi import FastAPI

app = FastAPI(title="AI Support Backend", version="0.1.0")


@app.get("/healthz")
async def healthz() -> dict[str, str]:
    """Liveness probe matching the docker-compose fastapi healthcheck."""
    return {"status": "ok"}
