"""Orchestrates anomaly detectors, deduplicates flags, and summarizes provenance."""

from __future__ import annotations

from collections import Counter
from datetime import datetime, timezone

from app.anomaly.config import AnomalyThresholds
from app.anomaly.detectors import (
    detect_cancel_dispute_rate,
    detect_duplicates,
    detect_isolation_forest,
    detect_job_budget_outliers,
    detect_offer_price_outliers,
    detect_velocity,
)
from app.config import is_iforest_enabled
from app.schemas import (
    AnomalyFlagItem,
    AnomalyProvenance,
    AnomalyScanRequest,
    AnomalyScanResponse,
    AnomalyScanSummary,
)


def scan_anomalies(
    payload: AnomalyScanRequest,
    *,
    thresholds: AnomalyThresholds | None = None,
    enable_iforest: bool | None = None,
) -> AnomalyScanResponse:
    """Run configured unusual-activity detectors over non-PII jobs and offers."""
    cfg = thresholds or AnomalyThresholds()
    use_iforest = is_iforest_enabled() if enable_iforest is None else enable_iforest

    raw_flags: list[AnomalyFlagItem] = []
    raw_flags.extend(detect_job_budget_outliers(payload.jobs, cfg))
    raw_flags.extend(detect_offer_price_outliers(payload.offers, cfg))
    raw_flags.extend(detect_velocity(payload.jobs, payload.offers, cfg))
    raw_flags.extend(detect_duplicates(payload.jobs, cfg))
    raw_flags.extend(detect_cancel_dispute_rate(payload.jobs, cfg))
    iforest_flags, iforest_ran = detect_isolation_forest(
        payload.jobs,
        payload.offers,
        cfg,
        enable_iforest=use_iforest,
    )
    raw_flags.extend(iforest_flags)

    # Deduplicate by (entity_type, entity_id, rule), keeping highest score.
    best_by_key: dict[tuple[str, str, str], AnomalyFlagItem] = {}
    for flag in raw_flags:
        key = (flag.entity_type, flag.entity_id, flag.rule)
        existing = best_by_key.get(key)
        if existing is None or flag.score > existing.score:
            best_by_key[key] = flag

    ordered_flags = sorted(
        best_by_key.values(),
        key=lambda f: (-f.score, f.entity_type, f.entity_id, f.rule),
    )
    counts_by_rule = dict(sorted(Counter(f.rule for f in ordered_flags).items()))

    return AnomalyScanResponse(
        flags=ordered_flags,
        summary=AnomalyScanSummary(
            jobs_scored=len(payload.jobs),
            offers_scored=len(payload.offers),
            total_flags=len(ordered_flags),
            counts_by_rule=counts_by_rule,
            iforest_ran=iforest_ran,
            thresholds=cfg.to_dict(),
        ),
        provenance=AnomalyProvenance(
            source=payload.source,
            jobs_count=len(payload.jobs),
            offers_count=len(payload.offers),
            scanned_at=datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        ),
    )
