"""K-Means area segmentation with log1p transforms, silhouette k selection, and ARI stability."""

from __future__ import annotations

import json
import os
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Sequence

import numpy as np
import sklearn
from sklearn.cluster import AgglomerativeClustering, KMeans
from sklearn.metrics import adjusted_rand_score, silhouette_score
from sklearn.preprocessing import StandardScaler

from app.schemas import (
    AreaFeatureInput,
    AreaSegmentAssignment,
    AreaSegmentsResponse,
    ElbowPoint,
    SegmentClusterSummary,
    SegmentsProvenance,
)

MIN_JOBS_PER_AREA = 5
FEATURE_NAMES = (
    "log_jobs_per_week",
    "log_offers_per_job",
    "completion_rate",
    "log_median_hours_to_first_offer",
    "log_active_pros",
    "log_supply_to_demand_ratio",
    "log_median_budget",
)


def name_centroid_zscores(z_row: Sequence[float]) -> tuple[str, str]:
    """Deterministically map a cluster centroid's z-scores to a plain segment label and suggested focus.

    Feature order matches FEATURE_NAMES:
    0: log_jobs_per_week (demand)
    1: log_offers_per_job (competition)
    2: completion_rate
    3: log_median_hours_to_first_offer
    4: log_active_pros
    5: log_supply_to_demand_ratio (supply vs demand)
    6: log_median_budget
    """
    z_demand = float(z_row[0])
    z_supply_ratio = float(z_row[5])

    if z_demand >= 0.30:
        if z_supply_ratio < 0.0:
            return "High demand and low supply", "Recruit more professionals"
        return "High demand and balanced supply", "Maintain coverage"

    if z_demand <= -0.45:
        return "Low activity", "Promote the service"

    if z_supply_ratio <= -0.45:
        return "Steady demand, tight supply", "Recruit more professionals"

    return "Steady", "Maintain coverage"


def _build_feature_matrix(eligible: Sequence[AreaFeatureInput]) -> np.ndarray:
    """Impute nullable timing/budget medians and apply log1p to skewed numeric features."""
    raw_hours = [a.median_hours_to_first_offer for a in eligible if a.median_hours_to_first_offer is not None]
    raw_budgets = [a.median_budget for a in eligible if a.median_budget is not None]
    fill_hours = float(np.median(raw_hours)) if raw_hours else 4.0
    fill_budget = float(np.median(raw_budgets)) if raw_budgets else 4500.0

    rows: list[list[float]] = []
    for area in eligible:
        hours = area.median_hours_to_first_offer if area.median_hours_to_first_offer is not None else fill_hours
        budget = area.median_budget if area.median_budget is not None else fill_budget
        rows.append([
            float(np.log1p(area.jobs_per_week)),
            float(np.log1p(area.offers_per_job)),
            float(area.completion_rate),
            float(np.log1p(hours)),
            float(np.log1p(area.active_pros)),
            float(np.log1p(area.supply_to_demand_ratio)),
            float(np.log1p(budget)),
        ])
    return np.asarray(rows, dtype=float)


def _compute_stability_ari(
    X_scaled: np.ndarray,
    full_labels: np.ndarray,
    k: int,
    *,
    seed: int,
    n_subsamples: int = 30,
) -> float:
    """Measure clustering stability as mean ARI across 30 80%-subsample fits."""
    n = X_scaled.shape[0]
    sample_n = max(k + 1, int(round(0.8 * n)))
    if sample_n >= n or n <= k + 1:
        return 1.0

    rng = np.random.default_rng(seed)
    aris: list[float] = []
    for b in range(n_subsamples):
        idx = np.sort(rng.choice(n, size=sample_n, replace=False))
        sub_fit = KMeans(n_clusters=k, n_init=10, random_state=seed + b + 1).fit_predict(X_scaled[idx])
        aris.append(float(adjusted_rand_score(full_labels[idx], sub_fit)))
    return round(float(np.mean(aris)), 4)


def compute_area_segments(
    areas: Sequence[AreaFeatureInput],
    *,
    source: str = "live",
    window_days: int = 90,
    seed: int = 42,
    k_min: int = 2,
    k_max: int = 6,
) -> AreaSegmentsResponse:
    """Segment eligible areas (job_count >= 5) with StandardScaler + K-Means and validate stability."""
    eligible = [a for a in areas if a.job_count >= MIN_JOBS_PER_AREA]
    insufficient = [a for a in areas if a.job_count < MIN_JOBS_PER_AREA]

    if len(eligible) < 3:
        raise ValueError(
            f"Need at least 3 areas with >= {MIN_JOBS_PER_AREA} jobs to cluster (got {len(eligible)})."
        )

    X_raw = _build_feature_matrix(eligible)
    X_scaled = StandardScaler().fit_transform(X_raw)

    max_k = min(k_max, len(eligible) - 1)
    min_k = min(k_min, max_k)
    elbow: list[ElbowPoint] = []
    best_k = min_k
    best_sil = -2.0
    best_model: KMeans | None = None

    for k in range(min_k, max_k + 1):
        km = KMeans(n_clusters=k, n_init=10, random_state=seed)
        labels = km.fit_predict(X_scaled)
        if len(set(labels)) < 2:
            sil = 0.0
        else:
            sil = float(silhouette_score(X_scaled, labels))
        elbow.append(
            ElbowPoint(
                k=k,
                inertia=round(float(km.inertia_), 4),
                silhouette=round(sil, 4),
            )
        )
        if sil > best_sil + 1e-9:
            best_sil = sil
            best_k = k
            best_model = km

    assert best_model is not None
    cluster_labels = best_model.labels_
    stability_ari = _compute_stability_ari(X_scaled, cluster_labels, best_k, seed=seed, n_subsamples=30)
    stability_warning = (
        f"Subsample stability ARI is {stability_ari:.2f} (< 0.60); cluster boundaries may shift with new data."
        if stability_ari < 0.60
        else None
    )

    agglom = AgglomerativeClustering(n_clusters=best_k, linkage="ward")
    agglom_labels = agglom.fit_predict(X_scaled)
    agglomerative_ari = round(float(adjusted_rand_score(cluster_labels, agglom_labels)), 4)

    # Order clusters deterministically by descending demand centroid so IDs 0..k-1 are stable.
    demand_order = np.argsort(-best_model.cluster_centers_[:, 0])
    remap = {int(old_id): new_id for new_id, old_id in enumerate(demand_order)}
    remapped_labels = np.array([remap[int(lbl)] for lbl in cluster_labels], dtype=int)

    # Disambiguate duplicate rule names cleanly if two clusters share the same coarse z-score bucket.
    raw_names: dict[int, tuple[str, str]] = {}
    used_labels: dict[str, int] = {}
    for new_id, old_id in enumerate(demand_order):
        base_label, focus = name_centroid_zscores(best_model.cluster_centers_[int(old_id)])
        count_seen = used_labels.get(base_label, 0) + 1
        used_labels[base_label] = count_seen
        final_label = base_label if count_seen == 1 else f"{base_label} (tier {count_seen})"
        raw_names[new_id] = (final_label, focus)

    clusters: list[SegmentClusterSummary] = []
    for cid in range(best_k):
        members = [eligible[i] for i in range(len(eligible)) if remapped_labels[i] == cid]
        label, focus = raw_names[cid]
        budgets = [m.median_budget for m in members if m.median_budget is not None]
        clusters.append(
            SegmentClusterSummary(
                cluster_id=cid,
                label=label,
                suggested_focus=focus,
                area_count=len(members),
                mean_jobs_per_week=round(float(np.mean([m.jobs_per_week for m in members])), 2),
                mean_offers_per_job=round(float(np.mean([m.offers_per_job for m in members])), 2),
                mean_completion_rate=round(float(np.mean([m.completion_rate for m in members])), 4),
                mean_supply_to_demand_ratio=round(float(np.mean([m.supply_to_demand_ratio for m in members])), 2),
                mean_median_budget=round(float(np.mean(budgets)), 2) if budgets else None,
            )
        )

    assignments: list[AreaSegmentAssignment] = []
    for idx, area in enumerate(eligible):
        cid = int(remapped_labels[idx])
        label, focus = raw_names[cid]
        assignments.append(
            AreaSegmentAssignment(
                area_id=area.area_id,
                area_name=area.area_name,
                cluster_id=cid,
                segment_label=label,
                suggested_focus=focus,
                insufficient_data=False,
                job_count=area.job_count,
                jobs_per_week=round(area.jobs_per_week, 2),
                offers_per_job=round(area.offers_per_job, 2),
                completion_rate=round(area.completion_rate, 4),
                median_hours_to_first_offer=area.median_hours_to_first_offer,
                active_pros=area.active_pros,
                supply_to_demand_ratio=round(area.supply_to_demand_ratio, 2),
                median_budget=area.median_budget,
            )
        )

    for area in insufficient:
        assignments.append(
            AreaSegmentAssignment(
                area_id=area.area_id,
                area_name=area.area_name,
                cluster_id=None,
                segment_label="Insufficient data",
                suggested_focus="Gather more jobs before segmenting",
                insufficient_data=True,
                job_count=area.job_count,
                jobs_per_week=round(area.jobs_per_week, 2),
                offers_per_job=round(area.offers_per_job, 2),
                completion_rate=round(area.completion_rate, 4),
                median_hours_to_first_offer=area.median_hours_to_first_offer,
                active_pros=area.active_pros,
                supply_to_demand_ratio=round(area.supply_to_demand_ratio, 2),
                median_budget=area.median_budget,
            )
        )

    assignments.sort(key=lambda a: (a.insufficient_data, -a.jobs_per_week, a.area_name))

    return AreaSegmentsResponse(
        k=best_k,
        silhouette_score=round(best_sil, 4),
        stability_ari=stability_ari,
        stability_warning=stability_warning,
        agglomerative_ari=agglomerative_ari,
        elbow=elbow,
        clusters=clusters,
        areas=assignments,
        provenance=SegmentsProvenance(
            source=source,  # type: ignore[arg-type]
            synthetic=(source == "synthetic"),
            window_days=window_days,
            areas_total=len(areas),
            areas_clustered=len(eligible),
            areas_insufficient_data=len(insufficient),
            computed_at=datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
            random_state=seed,
            scikit_learn_version=sklearn.__version__,
        ),
    )


def save_segments_snapshot(snapshot: AreaSegmentsResponse, output_path: Path) -> Path:
    """Persist area_segments.json atomically with 0644 permissions."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(snapshot.model_dump(), indent=2) + "\n"
    with tempfile.NamedTemporaryFile(
        dir=output_path.parent,
        prefix="area_segments-",
        suffix=".tmp",
        delete=False,
        mode="w",
        encoding="utf-8",
    ) as tmp:
        tmp_path = Path(tmp.name)
        tmp.write(text)
    try:
        os.chmod(tmp_path, 0o644)
        os.replace(tmp_path, output_path)
    finally:
        tmp_path.unlink(missing_ok=True)
    return output_path


def load_segments_snapshot(path: Path) -> AreaSegmentsResponse | None:
    """Load saved area_segments.json if present and valid."""
    if not path.is_file():
        return None
    try:
        return AreaSegmentsResponse.model_validate(json.loads(path.read_text(encoding="utf-8")))
    except Exception:
        return None
