"""ProLink Insight API. Run from insight/ with uvicorn main:app --port 8000."""

import asyncio
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from pydantic import BaseModel

from app.classifier import JobClassifier
from app.db import load_environment
from app.ranking.professional_search import rank_professionals
from app.schemas import (
    ClassifyRequest,
    ClassifyResponse,
    ProfessionalSearchRequest,
    ProfessionalSearchResponse,
)


async def _ensure_classifier_ready(application: FastAPI) -> JobClassifier:
    """Wait once for the startup warmup task if inference arrives before it finishes."""
    ready_task: asyncio.Task[None] | None = getattr(application.state, "classifier_ready_task", None)
    if ready_task is not None and not ready_task.done():
        await ready_task
    return application.state.classifier


@asynccontextmanager
async def lifespan(application: FastAPI) -> AsyncIterator[None]:
    """Start model loading once in the background so /health answers immediately on cold start."""
    classifier = JobClassifier()
    application.state.classifier = classifier
    ready_task = asyncio.create_task(asyncio.to_thread(classifier.load_or_train))
    application.state.classifier_ready_task = ready_task
    try:
        yield
    finally:
        if not ready_task.done():
            ready_task.cancel()
            try:
                await ready_task
            except asyncio.CancelledError:
                pass
        del application.state.classifier
        del application.state.classifier_ready_task


load_environment()
app = FastAPI(title="ProLink Insight Service", version="0.1.0", lifespan=lifespan)

origins = [
    origin.strip()
    for origin in (os.getenv("ALLOWED_ORIGINS") or "http://localhost:3000").split(",")
    if origin.strip()
] or ["http://localhost:3000"]

app.add_middleware(GZipMiddleware, minimum_size=500)
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_methods=["GET", "POST"],
    allow_headers=["Authorization", "Content-Type"],
)


class Professional(BaseModel):
    """An existing candidate supplied to the matching endpoint."""

    name: str
    category: str
    rating: float
    distance_km: float


class Job(BaseModel):
    """The existing matching request contract."""

    category: str
    professionals: list[Professional]


@app.get("/health")
async def health() -> dict[str, str]:
    """Answer immediately on the event loop even while startup model warmup is running."""
    return {"status": "ok", "service": "insight"}


@app.post("/classify", response_model=ClassifyResponse)
async def classify_job(job: ClassifyRequest, request: Request) -> ClassifyResponse:
    """Suggest a job category, abstaining when the confidence is below 0.35."""
    classifier = await _ensure_classifier_ready(request.app)
    return await asyncio.to_thread(classifier.classify, job.title, job.description)


@app.post("/search-professionals", response_model=ProfessionalSearchResponse)
async def search_professionals(
    payload: ProfessionalSearchRequest,
    request: Request,
) -> ProfessionalSearchResponse:
    """Rank professionals using TF-IDF similarity, domain synonyms, and job intent."""
    classifier = await _ensure_classifier_ready(request.app)
    return await asyncio.to_thread(rank_professionals, payload.query, payload.candidates, classifier)


@app.post("/match")
async def match_professionals(job: Job) -> dict[str, Any]:
    """Preserve the existing category, rating, and distance matching behavior."""
    results = []

    for professional in job.professionals:
        # Ignore professionals from unrelated categories.
        if professional.category.lower() != job.category.lower():
            continue

        # Give higher ratings and shorter distances better scores.
        rating_score = (professional.rating / 5) * 70
        distance_score = max(0, 30 - professional.distance_km * 3)

        score = round(rating_score + distance_score, 2)

        results.append({
            "name": professional.name,
            "rating": professional.rating,
            "distance_km": professional.distance_km,
            "match_score": score,
        })

    results.sort(
        key=lambda professional: professional["match_score"],
        reverse=True,
    )

    return {
        "job_category": job.category,
        "matches": results,
    }
