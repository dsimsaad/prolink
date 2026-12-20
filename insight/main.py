"""ProLink Insight API. Run from insight/ with uvicorn main:app --port 8000."""

import asyncio
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app.anomaly.scanner import scan_anomalies
from app.classifier import JobClassifier
from app.config import load_environment
from app.ranking.professional_search import rank_professionals
from app.schemas import (
    AnomalyScanRequest,
    AnomalyScanResponse,
    AreaSegmentsResponse,
    ClassifyRequest,
    ClassifyResponse,
    ModelCard,
    ProfessionalSearchRequest,
    ProfessionalSearchResponse,
    SegmentsRecomputeRequest,
)
from app.security import InsightHttpError, enforce_body_limit, verify_insight_key
from app.segments.clustering import compute_area_segments, load_segments_snapshot

MAX_ANOMALY_SCAN_ROWS = 5_000
MAX_SEGMENTS_AREA_ROWS = 200
DEFAULT_SEGMENTS_PATH = Path(__file__).resolve().parent / "models" / "area_segments.json"


async def _ensure_classifier_ready(application: FastAPI) -> JobClassifier:
    """Wait once for the startup artifact load if inference arrives before it finishes."""
    ready_task: asyncio.Task[None] | None = getattr(application.state, "classifier_ready_task", None)
    if ready_task is not None and not ready_task.done():
        await ready_task
    return application.state.classifier


@asynccontextmanager
async def lifespan(application: FastAPI) -> AsyncIterator[None]:
    """Load model artifacts once in the background so /health answers immediately."""
    classifier = JobClassifier()
    application.state.classifier = classifier
    application.state.latest_segments = None
    ready_task = asyncio.create_task(asyncio.to_thread(classifier.load))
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
        del application.state.latest_segments


load_environment()
app = FastAPI(title="ProLink Insight Service", version="0.2.0", lifespan=lifespan)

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


@app.exception_handler(InsightHttpError)
async def _insight_error_handler(_request: Request, exc: InsightHttpError) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content=exc.detail)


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
    """Answer immediately on the event loop even while startup artifact load runs."""
    return {"status": "ok", "service": "insight"}


@app.get("/model-info", response_model=ModelCard)
async def get_model_info(request: Request) -> ModelCard | JSONResponse:
    """Return the validated model card JSON, or 404 when not generated yet."""
    classifier = await _ensure_classifier_ready(request.app)
    if classifier.model_card is None:
        return JSONResponse(
            status_code=404,
            content={
                "code": "model_card_not_found",
                "message": "Model card has not been generated yet.",
            },
        )
    return classifier.model_card


@app.post("/classify", response_model=ClassifyResponse)
async def classify_job(job: ClassifyRequest, request: Request) -> ClassifyResponse:
    """Suggest a job category, abstaining when confidence is below 0.35."""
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


@app.post(
    "/anomaly/scan",
    response_model=AnomalyScanResponse,
    dependencies=[Depends(verify_insight_key), Depends(enforce_body_limit)],
)
async def anomaly_scan(payload: AnomalyScanRequest) -> AnomalyScanResponse:
    """Detect unusual-activity signals over non-PII jobs and offers without logging payloads."""
    if len(payload.jobs) + len(payload.offers) > MAX_ANOMALY_SCAN_ROWS:
        raise InsightHttpError(
            413,
            "payload_too_large",
            f"Anomaly scan exceeds {MAX_ANOMALY_SCAN_ROWS} combined job and offer rows.",
        )
    return await asyncio.to_thread(scan_anomalies, payload)


@app.post(
    "/segments/recompute",
    response_model=AreaSegmentsResponse,
    dependencies=[Depends(verify_insight_key), Depends(enforce_body_limit)],
)
async def recompute_segments(payload: SegmentsRecomputeRequest, request: Request) -> AreaSegmentsResponse:
    """Cluster non-PII area features using K-Means and hold the latest result in memory."""
    if len(payload.areas) > MAX_SEGMENTS_AREA_ROWS:
        raise InsightHttpError(
            413,
            "payload_too_large",
            f"Segments recompute exceeds {MAX_SEGMENTS_AREA_ROWS} area rows.",
        )
    try:
        result = await asyncio.to_thread(
            compute_area_segments,
            payload.areas,
            source=payload.source,
            window_days=payload.window_days,
        )
    except ValueError as exc:
        raise InsightHttpError(422, "insufficient_areas", str(exc)) from exc
    request.app.state.latest_segments = result
    return result


@app.get("/segments", response_model=AreaSegmentsResponse)
async def get_segments(request: Request) -> AreaSegmentsResponse | JSONResponse:
    """Return the latest area segmentation snapshot from memory or disk, or 404 if missing."""
    cached: AreaSegmentsResponse | None = getattr(request.app.state, "latest_segments", None)
    if cached is not None:
        return cached
    loaded = await asyncio.to_thread(load_segments_snapshot, DEFAULT_SEGMENTS_PATH)
    if loaded is None:
        return JSONResponse(
            status_code=404,
            content={
                "code": "segments_not_found",
                "message": "Area segments have not been computed yet.",
            },
        )
    request.app.state.latest_segments = loaded
    return loaded


@app.post("/match")
def match_professionals(job: Job) -> dict[str, Any]:
    """Preserve the existing category, rating, and distance matching behavior."""
    target_category = job.category.lower()
    results = []

    for professional in job.professionals:
        if professional.category.lower() != target_category:
            continue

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
