"""Exercise the FastAPI lifecycle, /classify, /model-info, /match, and CORS without DB/network."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import main
from app.classifier import JobClassifier
from training.classifier_eval import (
    load_synthetic_as_labeled_records,
    save_classifier_artifacts,
    train_and_evaluate,
)


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    records = load_synthetic_as_labeled_records(samples_per_category=24, seed=42)
    outcome = train_and_evaluate(records, source="synthetic", version="1.0.0-test", seed=42)
    joblib_path, card_path = save_classifier_artifacts(outcome, tmp_path)
    monkeypatch.setattr(main, "JobClassifier", lambda: JobClassifier(joblib_path, card_path))
    with TestClient(main.app) as test_client:
        yield test_client


def test_classify_endpoint(client: TestClient) -> None:
    response = client.post(
        "/classify",
        json={"title": "Leaking pipe", "description": "Need a plumber for a bathroom water leak."},
    )
    assert response.status_code == 200
    result = response.json()
    assert set(result) == {"suggested_category", "confidence", "is_fallback"}
    assert result["suggested_category"] == "Plumbing"
    assert 0.35 <= result["confidence"] <= 1.0
    assert result["is_fallback"] is False


def test_model_info_returns_card(client: TestClient) -> None:
    response = client.get("/model-info")
    assert response.status_code == 200
    body = response.json()
    assert body["dataset"]["source"] == "synthetic"
    assert body["dataset"]["synthetic"] is True
    assert 0.0 <= body["metrics"]["macro_f1"] <= 1.0


def test_model_info_returns_404_when_missing(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        main,
        "JobClassifier",
        lambda: JobClassifier(tmp_path / "missing.joblib", tmp_path / "missing.json"),
    )
    with TestClient(main.app) as test_client:
        response = test_client.get("/model-info")
        assert response.status_code == 404
        assert response.json()["code"] == "model_card_not_found"


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"title": "missing description"},
        {"title": "   ", "description": "test"},
        {"title": "test", "description": ""},
        {"title": 123, "description": "test"},
        {"title": "x" * 201, "description": "test"},
        {"title": "test", "description": "x" * 10_001},
    ],
)
def test_invalid_requests(client: TestClient, payload: dict[str, object]) -> None:
    assert client.post("/classify", json=payload).status_code == 422


def test_fallback_endpoint(client: TestClient) -> None:
    result = client.post("/classify", json={"title": "qzxvbnm", "description": "asdfghjkl"}).json()
    assert result == {"suggested_category": "General / Uncategorized", "confidence": 0.0, "is_fallback": True}


def test_cors_preflight(client: TestClient) -> None:
    response = client.options(
        "/classify",
        headers={
            "Origin": main.origins[0],
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Content-Type",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == main.origins[0]


def test_unlisted_origin_is_rejected(client: TestClient) -> None:
    response = client.options(
        "/classify",
        headers={"Origin": "https://unlisted.example", "Access-Control-Request-Method": "POST"},
    )
    assert response.status_code == 400
    assert "access-control-allow-origin" not in response.headers


def test_existing_endpoints(client: TestClient) -> None:
    assert client.get("/health").json() == {"status": "ok", "service": "insight"}
    response = client.post(
        "/match",
        json={
            "category": "Plumbing",
            "professionals": [
                {"name": "Ali", "category": "Plumbing", "rating": 5, "distance_km": 1},
                {"name": "Sara", "category": "Electrical", "rating": 5, "distance_km": 0},
            ],
        },
    )
    assert response.status_code == 200
    assert response.json()["matches"][0]["name"] == "Ali"
    assert len(response.json()["matches"]) == 1
