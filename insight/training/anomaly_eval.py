"""Synthetic anomaly injection benchmark for evaluating detectors at a fixed alert budget."""

from __future__ import annotations

import math
import random
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path

from app.anomaly.config import AnomalyThresholds
from app.anomaly.detectors import (
    detect_cancel_dispute_rate,
    detect_duplicates,
    detect_isolation_forest,
    detect_job_budget_outliers,
    detect_offer_price_outliers,
    detect_velocity,
)
from app.schemas import AnomalyFlagItem, AnomalyJobInput, AnomalyOfferInput

CATEGORY_BASE_BUDGET = {
    1: ("Plumbing", 4_500.0),
    2: ("Electrical", 4_000.0),
    3: ("Painting", 15_000.0),
    4: ("Carpentry", 6_500.0),
    5: ("AC repair and installation", 5_500.0),
    6: ("Masonry", 12_000.0),
    7: ("Home cleaning", 5_000.0),
    8: ("Appliance repair", 4_500.0),
}


@dataclass(frozen=True)
class DetectorBenchmarkRow:
    """Precision, recall, and F1 at a fixed top-k% alert budget."""

    detector_set: str
    alert_budget_k: int
    flagged_entities: int
    true_positives: int
    precision: float
    recall: float
    f1: float


@dataclass
class AnomalyEvaluationResult:
    """Synthetic anomaly benchmark output (clearly labeled as injected synthetic data)."""

    source: str
    n_jobs: int
    n_offers: int
    n_injected_anomalous_entities: int
    alert_budget_pct: float
    rows: list[DetectorBenchmarkRow]


def build_synthetic_anomaly_dataset(
    n_normal_jobs: int = 240,
    seed: int = 42,
) -> tuple[list[AnomalyJobInput], list[AnomalyOfferInput], set[tuple[str, str]]]:
    """Generate synthetic jobs/offers and inject labeled anomalies at a known rate."""
    rng = random.Random(seed)
    base_time = datetime(2026, 12, 1, 9, 0, tzinfo=timezone.utc)
    jobs: list[AnomalyJobInput] = []
    offers: list[AnomalyOfferInput] = []
    injected_entities: set[tuple[str, str]] = set()

    for idx in range(n_normal_jobs):
        cat_id = (idx % 8) + 1
        cat_name, base_budget = CATEGORY_BASE_BUDGET[cat_id]
        factor = math.exp(rng.gauss(0.0, 0.22))
        bmin = round(base_budget * factor * 0.9, 2)
        bmax = round(base_budget * factor * 1.15, 2)
        cust_id = f"cust-{(idx % 80):03d}"
        pro_id = f"pro-{(idx % 40):03d}"
        created = base_time + timedelta(hours=idx // 3, minutes=(idx % 3) * 18)
        status = "Completed" if idx % 5 != 0 else "Open"
        job_id = f"job-{idx:04d}"
        jobs.append(
            AnomalyJobInput(
                id=job_id,
                customer_id=cust_id,
                assigned_professional_id=pro_id if status == "Completed" else None,
                category_id=cat_id,
                category_name=cat_name,
                area_id=(idx % 12) + 1,
                budget_min=bmin,
                budget_max=bmax,
                urgency="urgent" if idx % 7 == 0 else "normal",
                status=status,
                created_at=created,
                dup_count_24h=1,
            )
        )
        # 2 normal offers per job
        for off_idx in range(2):
            off_factor = math.exp(rng.gauss(0.0, 0.16))
            offers.append(
                AnomalyOfferInput(
                    id=f"off-{idx:04d}-{off_idx}",
                    job_id=job_id,
                    professional_id=f"pro-{((idx + off_idx) % 40):03d}",
                    category_id=cat_id,
                    category_name=cat_name,
                    price=round(base_budget * off_factor, 2),
                    inspection_fee=0.0,
                    eta_minutes=30 + off_idx * 25,
                    status="pending",
                    created_at=created + timedelta(minutes=15 + off_idx * 10),
                )
            )

    # Inject 8 extreme budget outlier jobs
    for j in range(8):
        cat_id = (j % 8) + 1
        cat_name, base_budget = CATEGORY_BASE_BUDGET[cat_id]
        job_id = f"anom-budget-{j:02d}"
        mult = 14.0 if j % 2 == 0 else 0.08
        jobs.append(
            AnomalyJobInput(
                id=job_id,
                customer_id=f"cust-anom-b-{j}",
                assigned_professional_id=None,
                category_id=cat_id,
                category_name=cat_name,
                area_id=1,
                budget_min=round(base_budget * mult * 0.9, 2),
                budget_max=round(base_budget * mult * 1.1, 2),
                urgency="urgent",
                status="Open",
                created_at=base_time + timedelta(hours=j + 1),
                dup_count_24h=1,
            )
        )
        injected_entities.add(("job", job_id))

    # Inject 6 extreme offer price outliers (with 3 sibling offers on target jobs)
    for k in range(6):
        target_job = jobs[k]
        cat_name, base_budget = CATEGORY_BASE_BUDGET[target_job.category_id]
        for sib in range(2):
            offers.append(
                AnomalyOfferInput(
                    id=f"sib-off-{k:02d}-{sib}",
                    job_id=target_job.id,
                    professional_id=f"pro-sib-{k}-{sib}",
                    category_id=target_job.category_id,
                    category_name=cat_name,
                    price=round(base_budget * (0.95 + 0.1 * sib), 2),
                    eta_minutes=45,
                    status="pending",
                    created_at=target_job.created_at + timedelta(minutes=20 + sib * 5),
                )
            )
        anom_off_id = f"anom-offer-{k:02d}"
        mult = 8.0 if k % 2 == 0 else 0.09
        offers.append(
            AnomalyOfferInput(
                id=anom_off_id,
                job_id=target_job.id,
                professional_id=f"pro-anom-o-{k}",
                category_id=target_job.category_id,
                category_name=cat_name,
                price=round(base_budget * mult, 2),
                eta_minutes=20,
                status="pending",
                created_at=target_job.created_at + timedelta(minutes=30),
            )
        )
        injected_entities.add(("offer", anom_off_id))

    # Inject 2 velocity burst customers (7 jobs in 6 minutes)
    for b in range(2):
        burst_cust = f"cust-burst-{b}"
        for m in range(7):
            jobs.append(
                AnomalyJobInput(
                    id=f"anom-burst-job-{b}-{m}",
                    customer_id=burst_cust,
                    category_id=1,
                    category_name="Plumbing",
                    area_id=2,
                    budget_min=4_000.0,
                    budget_max=5_000.0,
                    urgency="normal",
                    status="Open",
                    created_at=base_time + timedelta(days=2, minutes=m),
                    dup_count_24h=1,
                )
            )
        injected_entities.add(("user", burst_cust))

    # Inject 4 duplicate job postings (dup_count_24h = 4)
    for d in range(4):
        job_id = f"anom-dup-{d:02d}"
        jobs.append(
            AnomalyJobInput(
                id=job_id,
                customer_id=f"cust-dup-{d}",
                category_id=2,
                category_name="Electrical",
                area_id=3,
                budget_min=3_800.0,
                budget_max=4_200.0,
                urgency="normal",
                status="Open",
                created_at=base_time + timedelta(days=3, hours=d),
                dup_count_24h=4,
            )
        )
        injected_entities.add(("job", job_id))

    # Inject 2 high cancel/dispute rate users (6 adverse out of 7 jobs)
    for u in range(2):
        user_id = f"cust-cancel-{u}"
        for s in range(7):
            jobs.append(
                AnomalyJobInput(
                    id=f"anom-cancel-{u}-{s}",
                    customer_id=user_id,
                    category_id=3,
                    category_name="Painting",
                    area_id=4,
                    budget_min=14_000.0,
                    budget_max=16_000.0,
                    urgency="normal",
                    status="Cancelled" if s < 5 else ("Disputed" if s == 5 else "Completed"),
                    created_at=base_time + timedelta(days=4, hours=s * 2),
                    dup_count_24h=1,
                )
            )
        injected_entities.add(("user", user_id))

    return jobs, offers, injected_entities


def _score_at_budget(
    name: str,
    flags: list[AnomalyFlagItem],
    injected: set[tuple[str, str]],
    budget_k: int,
) -> DetectorBenchmarkRow:
    max_by_entity: dict[tuple[str, str], float] = {}
    for flag in flags:
        key = (flag.entity_type, flag.entity_id)
        if key not in max_by_entity or flag.score > max_by_entity[key]:
            max_by_entity[key] = flag.score

    ranked = sorted(max_by_entity.items(), key=lambda kv: (-kv[1], kv[0]))[:budget_k]
    selected = {entity for entity, _ in ranked}
    tp = len(selected & injected)
    precision = tp / len(selected) if selected else 0.0
    recall = tp / len(injected) if injected else 0.0
    f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) > 0 else 0.0

    return DetectorBenchmarkRow(
        detector_set=name,
        alert_budget_k=budget_k,
        flagged_entities=len(selected),
        true_positives=tp,
        precision=round(precision, 4),
        recall=round(recall, 4),
        f1=round(f1, 4),
    )


def evaluate_anomaly_detectors(
    seed: int = 42,
    alert_budget_pct: float = 0.05,
) -> AnomalyEvaluationResult:
    """Benchmark rules, robust statistics, Isolation Forest, and combinations at top 5%."""
    thresholds = AnomalyThresholds()
    jobs, offers, injected = build_synthetic_anomaly_dataset(seed=seed)

    rule_flags = [
        *detect_velocity(jobs, offers, thresholds),
        *detect_duplicates(jobs, thresholds),
        *detect_cancel_dispute_rate(jobs, thresholds),
    ]
    robust_flags = [
        *detect_job_budget_outliers(jobs, thresholds),
        *detect_offer_price_outliers(offers, thresholds),
    ]
    iforest_flags, _ = detect_isolation_forest(jobs, offers, thresholds, enable_iforest=True)

    total_scored_entities = len(jobs) + len(offers)
    budget_k = max(1, round(total_scored_entities * alert_budget_pct))

    rows = [
        _score_at_budget("rules_only", rule_flags, injected, budget_k),
        _score_at_budget("robust_stats_only", robust_flags, injected, budget_k),
        _score_at_budget("isolation_forest_only", iforest_flags, injected, budget_k),
        _score_at_budget("rules_plus_robust", [*rule_flags, *robust_flags], injected, budget_k),
        _score_at_budget(
            "rules_robust_plus_iforest",
            [*rule_flags, *robust_flags, *iforest_flags],
            injected,
            budget_k,
        ),
    ]

    return AnomalyEvaluationResult(
        source="synthetic_injected",
        n_jobs=len(jobs),
        n_offers=len(offers),
        n_injected_anomalous_entities=len(injected),
        alert_budget_pct=alert_budget_pct,
        rows=rows,
    )


def plot_anomaly_benchmark(result: AnomalyEvaluationResult, figures_dir: Path) -> Path:
    """Save precision/recall/F1 comparison chart at fixed top-5% alert budget."""
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    import numpy as np

    figures_dir.mkdir(parents=True, exist_ok=True)
    labels = [r.detector_set.replace("_", " ").title() for r in result.rows]
    precision = [r.precision for r in result.rows]
    recall = [r.recall for r in result.rows]
    f1 = [r.f1 for r in result.rows]

    x = np.arange(len(labels))
    w = 0.26
    fig, ax = plt.subplots(figsize=(9.2, 4.6))
    b1 = ax.bar(x - w, precision, w, label="Precision@5%", color="#2043c4")
    b2 = ax.bar(x, recall, w, label="Recall@5%", color="#ff6a55")
    b3 = ax.bar(x + w, f1, w, label="F1@5%", color="#e39a12")
    ax.set_xticks(x)
    ax.set_xticklabels(labels, rotation=16, ha="right", fontsize=8.5)
    ax.set_ylim(0, 1.12)
    ax.set_ylabel("Score")
    ax.set_title(
        f"Injected Synthetic Anomaly Detection at Top {result.alert_budget_pct:.0%} Alert Budget "
        f"(k={result.rows[0].alert_budget_k}, injected={result.n_injected_anomalous_entities})"
    )
    ax.legend()
    ax.grid(axis="y", linestyle="--", alpha=0.35)
    for bar in [*b1, *b2, *b3]:
        h = bar.get_height()
        ax.text(bar.get_x() + bar.get_width() / 2, h + 0.015, f"{h:.2f}", ha="center", va="bottom", fontsize=7.5)
    fig.tight_layout()
    out_path = figures_dir / "anomaly_detector_comparison.png"
    fig.savefig(out_path, dpi=160)
    plt.close(fig)
    return out_path
