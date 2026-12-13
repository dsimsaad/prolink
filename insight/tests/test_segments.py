"""Offline tests for area segmentation, planted-group recovery, naming rules, security, and limits."""

from __future__ import annotations

import logging
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sklearn.metrics import adjusted_rand_score

import main
from app.schemas import AreaFeatureInput
from app.segments.clustering import compute_area_segments, name_centroid_zscores, save_segments_snapshot
from training.segment_areas import generate_synthetic_area_features


def test_planted_three_groups_recovered_deterministically() -> None:
    areas = generate_synthetic_area_features(seed=42)
    res1 = compute_area_segments(areas, source="synthetic", window_days=90, seed=42)
    res2 = compute_area_segments(areas, source="synthetic", window_days=90, seed=42)

    assert res1.model_dump(exclude={"provenance": {"computed_at"}}) == res2.model_dump(
        exclude={"provenance": {"computed_at"}}
    )
    assert res1.k == 3
    assert res1.silhouette_score >= 0.45
    assert res1.stability_ari >= 0.75
    assert res1.agglomerative_ari >= 0.75

    # Compare clustered area assignments against the 3 planted groups (4 + 4 + 4)
    planted = {
        "DHA Phase 5": 0, "Bahria Town": 0, "Johar Town": 0, "Gulberg III": 0,
        "Model Town": 1, "Wapda Town": 1, "Garden Town": 1, "Faisal Town": 1,
        "Shahdara": 2, "Raiwind Road": 2, "Harbanspura": 2, "Kahna": 2,
    }
    clustered = [a for a in res1.areas if not a.insufficient_data]
    insufficient = [a for a in res1.areas if a.insufficient_data]

    assert len(clustered) == 12
    assert {a.area_name for a in insufficient} == {"Manga Mandi", "Chuhng"}
    assert all(a.segment_label == "Insufficient data" and a.cluster_id is None for a in insufficient)

    y_true = [planted[a.area_name] for a in clustered]
    y_pred = [a.cluster_id for a in clustered]
    assert adjusted_rand_score(y_true, y_pred) > 0.8


def test_centroid_naming_rules_on_handmade_zscores() -> None:
    assert name_centroid_zscores([0.9, 0.0, 0.0, 0.0, 0.0, -0.6, 0.0]) == (
        "High demand and low supply",
        "Recruit more professionals",
    )
    assert name_centroid_zscores([0.9, 0.0, 0.0, 0.0, 0.0, 0.5, 0.0]) == (
        "High demand and balanced supply",
        "Maintain coverage",
    )
    assert name_centroid_zscores([-0.8, 0.0, 0.0, 0.0, 0.0, 0.1, 0.0]) == (
        "Low activity",
        "Promote the service",
    )
    assert name_centroid_zscores([0.0, 0.0, 0.0, 0.0, 0.0, 0.1, 0.0]) == (
        "Steady",
        "Maintain coverage",
    )


def test_segments_endpoints_security_limits_and_no_payload_logging(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    monkeypatch.setattr(main, "DEFAULT_SEGMENTS_PATH", tmp_path / "missing_segments.json")
    areas_payload = [a.model_dump() for a in generate_synthetic_area_features(seed=42)]
    body = {"source": "synthetic", "window_days": 90, "areas": areas_payload}

    with TestClient(main.app) as client:
        # 404 when no snapshot exists yet
        assert client.get("/segments").status_code == 404

        # 503 when key unset, 401 when wrong/missing
        monkeypatch.delenv("INSIGHT_API_KEY", raising=False)
        assert client.post("/segments/recompute", json=body).status_code == 503

        monkeypatch.setenv("INSIGHT_API_KEY", "seg-secret-key")
        assert client.post("/segments/recompute", json=body).status_code == 401
        assert (
            client.post("/segments/recompute", json=body, headers={"X-Insight-Key": "wrong"}).status_code
            == 401
        )

        # Valid recompute populates GET /segments and logs no payload details
        with caplog.at_level(logging.DEBUG):
            ok = client.post(
                "/segments/recompute",
                json=body,
                headers={"X-Insight-Key": "seg-secret-key"},
            )
        assert ok.status_code == 200
        assert ok.json()["k"] == 3
        assert "DHA Phase 5" not in caplog.text

        fetched = client.get("/segments")
        assert fetched.status_code == 200
        assert fetched.json()["k"] == 3

        # > 200 area rows rejected with 413
        too_many = {
            "source": "synthetic",
            "window_days": 90,
            "areas": [
                AreaFeatureInput(
                    area_id=i + 1,
                    area_name=f"Area {i + 1}",
                    job_count=10,
                    jobs_per_week=1.0,
                    offers_per_job=1.5,
                    completion_rate=0.7,
                    median_hours_to_first_offer=2.0,
                    active_pros=3,
                    supply_to_demand_ratio=3.0,
                    median_budget=4000.0,
                ).model_dump()
                for i in range(201)
            ],
        }
        over = client.post(
            "/segments/recompute",
            json=too_many,
            headers={"X-Insight-Key": "seg-secret-key"},
        )
        assert over.status_code == 413
        assert over.json()["code"] == "payload_too_large"


def test_get_segments_loads_saved_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    snap_path = tmp_path / "area_segments.json"
    snap = compute_area_segments(generate_synthetic_area_features(seed=42), source="synthetic")
    save_segments_snapshot(snap, snap_path)
    monkeypatch.setattr(main, "DEFAULT_SEGMENTS_PATH", snap_path)

    with TestClient(main.app) as client:
        res = client.get("/segments")
        assert res.status_code == 200
        assert res.json()["provenance"]["source"] == "synthetic"
