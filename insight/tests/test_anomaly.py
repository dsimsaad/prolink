"""Offline tests for anomaly detectors, robust statistics, security, limits, and zero payload logging."""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

import main
from app.anomaly.config import AnomalyThresholds
from app.anomaly.detectors import (
    detect_cancel_dispute_rate,
    detect_duplicates,
    detect_isolation_forest,
    detect_job_budget_outliers,
    detect_offer_price_outliers,
    detect_velocity,
)
from app.schemas import AnomalyJobInput, AnomalyOfferInput
from training.anomaly_eval import evaluate_anomaly_detectors

BASE_TIME = datetime(2026, 12, 10, 10, 0, tzinfo=timezone.utc)


def _make_job(
    job_id: str,
    *,
    customer_id: str = "cust-1",
    assigned_professional_id: str | None = None,
    category_id: int = 1,
    category_name: str = "Plumbing",
    budget_min: float = 4_000.0,
    budget_max: float = 5_000.0,
    status: str = "Open",
    created_at: datetime = BASE_TIME,
    dup_count_24h: int = 1,
) -> AnomalyJobInput:
    return AnomalyJobInput(
        id=job_id,
        customer_id=customer_id,
        assigned_professional_id=assigned_professional_id,
        category_id=category_id,
        category_name=category_name,
        area_id=1,
        budget_min=budget_min,
        budget_max=budget_max,
        urgency="normal",
        status=status,
        created_at=created_at,
        dup_count_24h=dup_count_24h,
    )


def _make_offer(
    offer_id: str,
    *,
    job_id: str = "job-1",
    professional_id: str = "pro-1",
    category_id: int = 1,
    category_name: str = "Plumbing",
    price: float = 4_500.0,
    created_at: datetime = BASE_TIME,
) -> AnomalyOfferInput:
    return AnomalyOfferInput(
        id=offer_id,
        job_id=job_id,
        professional_id=professional_id,
        category_id=category_id,
        category_name=category_name,
        price=price,
        inspection_fee=0.0,
        eta_minutes=45,
        status="pending",
        created_at=created_at,
    )


def test_job_budget_outlier_hand_computed_and_category_fallback() -> None:
    thresholds = AnomalyThresholds()
    # 8 jobs in category 1 around 4,000-5,000 plus 1 extreme outlier at 90,000
    budgets = [3_800, 4_000, 4_200, 4_400, 4_600, 4_800, 5_000, 5_200, 90_000]
    jobs = [
        _make_job(f"j-{i}", category_id=1, budget_min=b, budget_max=b)
        for i, b in enumerate(budgets)
    ]
    # Add 2 jobs in category 2 (< 8 min_category_jobs), one normal and one extreme
    jobs.append(_make_job("j-cat2-ok", category_id=2, category_name="Electrical", budget_min=4_500, budget_max=4_500))
    jobs.append(_make_job("j-cat2-high", category_id=2, category_name="Electrical", budget_min=150_000, budget_max=150_000))

    flags = detect_job_budget_outliers(jobs, thresholds)
    flagged_ids = {f.entity_id: f for f in flags}
    assert "j-8" in flagged_ids
    assert flagged_ids["j-8"].evidence["used_category_scope"] == 1
    assert flagged_ids["j-8"].evidence["modified_z"] > 3.5

    assert "j-cat2-high" in flagged_ids
    assert flagged_ids["j-cat2-high"].evidence["used_category_scope"] == 0
    assert "j-cat2-ok" not in flagged_ids


def test_offer_price_outlier_min_siblings_and_category() -> None:
    thresholds = AnomalyThresholds()
    # Job-A has only 2 offers (< 3 siblings), so job-sibling check must not trigger.
    # Category has 8 offers around 4,500 plus one 50,000 outlier on Job-B (with 3 siblings).
    offers = [
        _make_offer("o-a1", job_id="job-a", price=4_400),
        _make_offer("o-a2", job_id="job-a", price=4_800),
        _make_offer("o-b1", job_id="job-b", price=4_300),
        _make_offer("o-b2", job_id="job-b", price=4_600),
        _make_offer("o-b3", job_id="job-b", price=4_700),
        _make_offer("o-b4", job_id="job-b", price=4_500),
        _make_offer("o-c1", job_id="job-c", price=4_400),
        _make_offer("o-c2", job_id="job-c", price=4_500),
        _make_offer("o-b-high", job_id="job-b", price=55_000),
    ]
    flags = detect_offer_price_outliers(offers, thresholds)
    by_id = {f.entity_id: f for f in flags}
    assert "o-b-high" in by_id
    assert "job_median_price" in by_id["o-b-high"].evidence
    assert "category_median_price" in by_id["o-b-high"].evidence
    assert "o-a1" not in by_id


def test_velocity_duplicates_and_cancel_dispute_detectors() -> None:
    thresholds = AnomalyThresholds()
    burst_jobs = [
        _make_job(
            f"jb-{i}",
            customer_id="cust-burst",
            created_at=BASE_TIME + timedelta(minutes=i),
            dup_count_24h=3 if i == 0 else 1,
        )
        for i in range(6)
    ]
    burst_offers = [
        _make_offer(
            f"ob-{i}",
            professional_id="pro-burst",
            created_at=BASE_TIME + timedelta(minutes=i // 2),
        )
        for i in range(11)
    ]
    cancel_jobs = [
        _make_job(
            f"jc-{i}",
            customer_id="cust-cancel",
            status="Cancelled" if i < 3 else ("Disputed" if i == 3 else "Completed"),
            created_at=BASE_TIME + timedelta(hours=i),
        )
        for i in range(6)
    ]

    vel_flags = detect_velocity(burst_jobs, burst_offers, thresholds)
    assert {(f.entity_type, f.entity_id, f.rule) for f in vel_flags} == {
        ("user", "cust-burst", "job_velocity"),
        ("user", "pro-burst", "offer_velocity"),
    }

    dup_flags = detect_duplicates(burst_jobs, thresholds)
    assert [f.entity_id for f in dup_flags] == ["jb-0"]

    cancel_flags = detect_cancel_dispute_rate(cancel_jobs, thresholds)
    assert len(cancel_flags) == 1
    assert cancel_flags[0].entity_id == "cust-cancel"
    assert cancel_flags[0].evidence["adverse_rate"] == pytest.approx(4 / 6, abs=0.001)


def test_isolation_forest_skips_below_200_rows_and_runs_above() -> None:
    thresholds = AnomalyThresholds()
    small_jobs = [_make_job(f"js-{i}") for i in range(199)]
    flags_small, ran_small = detect_isolation_forest(small_jobs, [], thresholds, enable_iforest=True)
    assert ran_small is False
    assert flags_small == []

    large_jobs = [_make_job(f"jl-{i}", budget_min=4_000 + i, budget_max=4_500 + i) for i in range(205)]
    large_jobs.append(_make_job("jl-out", budget_min=500_000, budget_max=900_000))
    flags_large, ran_large = detect_isolation_forest(large_jobs, [], thresholds, enable_iforest=True)
    assert ran_large is True
    assert any(f.rule == "isolation_forest" and "Statistical hint" in f.reasons[0] for f in flags_large)


def test_injected_anomaly_recall_regression() -> None:
    result = evaluate_anomaly_detectors(seed=42, alert_budget_pct=0.05)
    combined = next(r for r in result.rows if r.detector_set == "rules_plus_robust")
    assert combined.recall >= 0.70
    assert combined.precision >= 0.50


def test_anomaly_endpoint_security_limits_and_no_payload_logging(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    sample_body = {
        "source": "synthetic",
        "jobs": [
            {
                "id": "job-secret-sentinel-999",
                "customer_id": "cust-secret-sentinel-111",
                "category_id": 1,
                "category_name": "Plumbing",
                "area_id": 1,
                "budget_min": 4000,
                "budget_max": 5000,
                "urgency": "normal",
                "status": "Open",
                "created_at": "2026-12-10T10:00:00Z",
                "dup_count_24h": 4,
            }
        ],
        "offers": [],
    }

    with TestClient(main.app) as client:
        monkeypatch.delenv("INSIGHT_API_KEY", raising=False)
        res_unconfigured = client.post("/anomaly/scan", json=sample_body)
        assert res_unconfigured.status_code == 503
        assert res_unconfigured.json()["code"] == "not_configured"

        monkeypatch.setenv("INSIGHT_API_KEY", "test-shared-key")
        assert client.post("/anomaly/scan", json=sample_body).status_code == 401
        assert client.post("/anomaly/scan", json=sample_body, headers={"X-Insight-Key": "wrong"}).status_code == 401

        with caplog.at_level(logging.DEBUG):
            ok_res = client.post(
                "/anomaly/scan",
                json=sample_body,
                headers={"X-Insight-Key": "test-shared-key"},
            )
        assert ok_res.status_code == 200
        data = ok_res.json()
        assert data["provenance"]["source"] == "synthetic"
        assert data["summary"]["counts_by_rule"]["duplicate_jobs"] == 1
        assert "job-secret-sentinel-999" not in caplog.text
        assert "cust-secret-sentinel-111" not in caplog.text

        # Extra PII fields must be rejected with 422
        pii_body = {
            **sample_body,
            "jobs": [{**sample_body["jobs"][0], "title": "Leaking pipe"}],
        }
        assert (
            client.post("/anomaly/scan", json=pii_body, headers={"X-Insight-Key": "test-shared-key"}).status_code
            == 422
        )

        # > 5,000 rows rejected with 413
        too_many = {
            "source": "synthetic",
            "jobs": [{**sample_body["jobs"][0], "id": f"j-{i}"} for i in range(5_001)],
            "offers": [],
        }
        over_res = client.post(
            "/anomaly/scan",
            json=too_many,
            headers={"X-Insight-Key": "test-shared-key"},
        )
        assert over_res.status_code == 413
        assert over_res.json()["code"] == "payload_too_large"

        # Raw body > 2 MB rejected with 413
        oversized_raw = b'{"source":"synthetic","jobs":[],"offers":[],"pad":"' + (b"x" * (2 * 1024 * 1024 + 32)) + b'"}'
        byte_over_res = client.post(
            "/anomaly/scan",
            content=oversized_raw,
            headers={"X-Insight-Key": "test-shared-key", "Content-Type": "application/json"},
        )
        assert byte_over_res.status_code == 413
        assert byte_over_res.json()["code"] == "payload_too_large"
