"""Deterministic rules, robust statistics, and optional Isolation Forest detectors."""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta
from typing import Iterable

import numpy as np

from app.anomaly.config import AnomalyThresholds
from app.schemas import AnomalyFlagItem, AnomalyJobInput, AnomalyOfferInput


def _clamp_score(value: float) -> float:
    return round(float(min(1.0, max(0.0, value))), 3)


def _robust_bounds(log_values: np.ndarray, k: float) -> tuple[float, float, float, float, float]:
    """Return (median, mad, q25, q75, iqr) on log-transformed positive numbers."""
    median = float(np.median(log_values))
    abs_dev = np.abs(log_values - median)
    mad = float(np.median(abs_dev))
    q25 = float(np.percentile(log_values, 25))
    q75 = float(np.percentile(log_values, 75))
    iqr = float(q75 - q25)
    return median, mad, q25, q75, iqr


def _evaluate_log_outlier(
    raw_val: float,
    log_val: float,
    median_log: float,
    mad_log: float,
    q25_log: float,
    q75_log: float,
    iqr_log: float,
    thresholds: AnomalyThresholds,
) -> tuple[bool, float, float, float, float]:
    """Check modified z-score and IQR fences; return (is_outlier, mod_z, low_raw, high_raw, score)."""
    low_fence_log = q25_log - thresholds.iqr_multiplier * iqr_log
    high_fence_log = q75_log + thresholds.iqr_multiplier * iqr_log
    low_raw = max(0.0, float(np.expm1(low_fence_log)))
    high_raw = max(0.0, float(np.expm1(high_fence_log)))
    median_raw = max(0.0, float(np.expm1(median_log)))

    mod_z = 0.0
    z_hit = False
    if mad_log > 1e-9:
        mod_z = float(0.6745 * (log_val - median_log) / mad_log)
        z_hit = abs(mod_z) > thresholds.modified_z_threshold

    iqr_hit = iqr_log > 1e-9 and (log_val > high_fence_log or log_val < low_fence_log)

    ratio_hit = False
    if mad_log <= 1e-9 and iqr_log <= 1e-9 and median_raw > 0:
        ratio = raw_val / median_raw
        ratio_hit = ratio >= thresholds.zero_mad_ratio_threshold or (
            raw_val > 0 and ratio <= 1.0 / thresholds.zero_mad_ratio_threshold
        )

    is_outlier = z_hit or iqr_hit or ratio_hit
    if not is_outlier:
        return False, mod_z, low_raw, high_raw, 0.0

    # Combine robust z excess and ratio magnitude into a bounded [0.55, 0.99] review priority score.
    z_excess = max(0.0, abs(mod_z) - thresholds.modified_z_threshold)
    ratio_val = (raw_val / median_raw) if median_raw > 0 else 1.0
    ratio_strength = abs(float(np.log1p(max(ratio_val, 1.0 / max(ratio_val, 1e-6))))) / 4.0
    score = _clamp_score(max(0.55, min(0.99, 0.55 + 0.08 * z_excess + 0.15 * ratio_strength)))
    return True, round(mod_z, 3), round(low_raw, 2), round(high_raw, 2), score


def _job_budget_midpoint(job: AnomalyJobInput) -> float | None:
    if job.budget_min is not None and job.budget_max is not None:
        mid = (job.budget_min + job.budget_max) / 2.0
        return mid if mid > 0 else None
    if job.budget_max is not None and job.budget_max > 0:
        return float(job.budget_max)
    if job.budget_min is not None and job.budget_min > 0:
        return float(job.budget_min)
    return None


def detect_job_budget_outliers(
    jobs: list[AnomalyJobInput],
    thresholds: AnomalyThresholds,
) -> list[AnomalyFlagItem]:
    """Detect job budget outliers per category (falling back to all jobs when < min_category_jobs)."""
    valid_jobs: list[tuple[AnomalyJobInput, float]] = []
    by_category: dict[int, list[tuple[AnomalyJobInput, float]]] = defaultdict(list)

    for job in jobs:
        mid = _job_budget_midpoint(job)
        if mid is not None:
            valid_jobs.append((job, mid))
            by_category[job.category_id].append((job, mid))

    if len(valid_jobs) < 4:
        return []

    all_logs = np.log1p(np.array([mid for _, mid in valid_jobs], dtype=float))
    global_stats = _robust_bounds(all_logs, thresholds.iqr_multiplier)

    flags: list[AnomalyFlagItem] = []
    for job, mid in valid_jobs:
        cat_items = by_category[job.category_id]
        use_category = len(cat_items) >= thresholds.min_category_jobs
        if use_category:
            logs = np.log1p(np.array([m for _, m in cat_items], dtype=float))
            median_l, mad_l, q25_l, q75_l, iqr_l = _robust_bounds(logs, thresholds.iqr_multiplier)
            sample_size = len(cat_items)
            scope_label = job.category_name or f"category #{job.category_id}"
        else:
            median_l, mad_l, q25_l, q75_l, iqr_l = global_stats
            sample_size = len(valid_jobs)
            scope_label = "all recent jobs"

        log_val = float(np.log1p(mid))
        hit, mod_z, low_raw, high_raw, score = _evaluate_log_outlier(
            mid, log_val, median_l, mad_l, q25_l, q75_l, iqr_l, thresholds
        )
        if not hit:
            continue

        median_raw = max(1.0, float(np.expm1(median_l)))
        ratio = round(mid / median_raw, 2)
        if mid >= median_raw:
            reason = (
                f"Budget ({mid:,.0f}) is {ratio:.1f} times the median for {scope_label} "
                f"(median {median_raw:,.0f})."
            )
        else:
            inv_ratio = round(median_raw / max(mid, 1.0), 1)
            reason = (
                f"Budget ({mid:,.0f}) is {inv_ratio:.1f} times below the median for {scope_label} "
                f"(median {median_raw:,.0f})."
            )

        flags.append(
            AnomalyFlagItem(
                entity_type="job",
                entity_id=job.id,
                rule="job_budget_outlier",
                score=score,
                reasons=[reason],
                evidence={
                    "budget_midpoint": round(mid, 2),
                    "reference_median": round(median_raw, 2),
                    "ratio_to_median": ratio,
                    "modified_z": mod_z,
                    "iqr_lower_fence": low_raw,
                    "iqr_upper_fence": high_raw,
                    "sample_size": sample_size,
                    "used_category_scope": 1 if use_category else 0,
                },
            )
        )
    return flags


def detect_offer_price_outliers(
    offers: list[AnomalyOfferInput],
    thresholds: AnomalyThresholds,
) -> list[AnomalyFlagItem]:
    """Detect offer price outliers against sibling job offers (>=3) and category offers (>=8)."""
    valid_offers = [o for o in offers if o.price > 0]
    if not valid_offers:
        return []

    by_job: dict[str, list[AnomalyOfferInput]] = defaultdict(list)
    by_category: dict[int, list[AnomalyOfferInput]] = defaultdict(list)
    for offer in valid_offers:
        by_job[offer.job_id].append(offer)
        if offer.category_id is not None:
            by_category[offer.category_id].append(offer)

    all_logs = np.log1p(np.array([o.price for o in valid_offers], dtype=float))
    global_stats = _robust_bounds(all_logs, thresholds.iqr_multiplier)

    flags: list[AnomalyFlagItem] = []
    for offer in valid_offers:
        reasons: list[str] = []
        best_score = 0.0
        evidence: dict[str, float | int] = {"price": round(offer.price, 2)}
        log_val = float(np.log1p(offer.price))

        siblings = by_job[offer.job_id]
        if len(siblings) >= thresholds.min_job_offers:
            sib_logs = np.log1p(np.array([s.price for s in siblings], dtype=float))
            med_l, mad_l, q25_l, q75_l, iqr_l = _robust_bounds(sib_logs, thresholds.iqr_multiplier)
            hit, mod_z, low_raw, high_raw, score = _evaluate_log_outlier(
                offer.price, log_val, med_l, mad_l, q25_l, q75_l, iqr_l, thresholds
            )
            if hit:
                med_raw = max(1.0, float(np.expm1(med_l)))
                ratio = round(offer.price / med_raw, 2)
                reasons.append(
                    f"Offer price ({offer.price:,.0f}) differs sharply from competing offers on the same job "
                    f"(job offer median {med_raw:,.0f}, {ratio:.1f}x)."
                )
                best_score = max(best_score, score)
                evidence.update({
                    "job_median_price": round(med_raw, 2),
                    "job_ratio_to_median": ratio,
                    "job_modified_z": mod_z,
                    "job_offer_count": len(siblings),
                    "job_iqr_upper": high_raw,
                    "job_iqr_lower": low_raw,
                })

        cat_items = by_category.get(offer.category_id, []) if offer.category_id is not None else []
        use_cat = len(cat_items) >= thresholds.min_category_offers
        if use_cat or len(valid_offers) >= thresholds.min_category_offers:
            if use_cat:
                cat_logs = np.log1p(np.array([c.price for c in cat_items], dtype=float))
                med_l, mad_l, q25_l, q75_l, iqr_l = _robust_bounds(cat_logs, thresholds.iqr_multiplier)
                scope_label = offer.category_name or f"category #{offer.category_id}"
                sample_n = len(cat_items)
            else:
                med_l, mad_l, q25_l, q75_l, iqr_l = global_stats
                scope_label = "all recent offers"
                sample_n = len(valid_offers)

            hit, mod_z, low_raw, high_raw, score = _evaluate_log_outlier(
                offer.price, log_val, med_l, mad_l, q25_l, q75_l, iqr_l, thresholds
            )
            if hit:
                med_raw = max(1.0, float(np.expm1(med_l)))
                ratio = round(offer.price / med_raw, 2)
                reasons.append(
                    f"Offer price ({offer.price:,.0f}) is {ratio:.1f}x the median for {scope_label} "
                    f"(median {med_raw:,.0f})."
                )
                best_score = max(best_score, score)
                evidence.update({
                    "category_median_price": round(med_raw, 2),
                    "category_ratio_to_median": ratio,
                    "category_modified_z": mod_z,
                    "category_sample_size": sample_n,
                    "category_iqr_upper": high_raw,
                })

        if reasons:
            flags.append(
                AnomalyFlagItem(
                    entity_type="offer",
                    entity_id=offer.id,
                    rule="offer_price_outlier",
                    score=best_score,
                    reasons=reasons,
                    evidence=evidence,
                )
            )
    return flags


def _max_window_burst(timestamps: list[datetime], window: timedelta) -> int:
    """Two-pointer O(n log n) rolling count of events inside window."""
    if not timestamps:
        return 0
    ordered = sorted(timestamps)
    max_count = 1
    left = 0
    for right, current in enumerate(ordered):
        while current - ordered[left] > window:
            left += 1
        max_count = max(max_count, right - left + 1)
    return max_count


def detect_velocity(
    jobs: list[AnomalyJobInput],
    offers: list[AnomalyOfferInput],
    thresholds: AnomalyThresholds,
) -> list[AnomalyFlagItem]:
    """Flag customer job-posting bursts and professional offer bursts in a rolling 10m window."""
    window = timedelta(minutes=thresholds.velocity_window_minutes)
    flags: list[AnomalyFlagItem] = []

    jobs_by_customer: dict[str, list[datetime]] = defaultdict(list)
    for job in jobs:
        jobs_by_customer[job.customer_id].append(job.created_at)

    for customer_id, times in jobs_by_customer.items():
        burst = _max_window_burst(times, window)
        if burst > thresholds.max_jobs_per_window:
            excess = burst - thresholds.max_jobs_per_window
            score = _clamp_score(min(0.98, 0.60 + 0.08 * excess))
            flags.append(
                AnomalyFlagItem(
                    entity_type="user",
                    entity_id=customer_id,
                    rule="job_velocity",
                    score=score,
                    reasons=[
                        f"Customer posted {burst} jobs within {thresholds.velocity_window_minutes} minutes "
                        f"(threshold {thresholds.max_jobs_per_window})."
                    ],
                    evidence={
                        "max_count_window": burst,
                        "total_recent_jobs": len(times),
                        "window_minutes": thresholds.velocity_window_minutes,
                        "threshold": thresholds.max_jobs_per_window,
                    },
                )
            )

    offers_by_pro: dict[str, list[datetime]] = defaultdict(list)
    for offer in offers:
        offers_by_pro[offer.professional_id].append(offer.created_at)

    for pro_id, times in offers_by_pro.items():
        burst = _max_window_burst(times, window)
        if burst > thresholds.max_offers_per_window:
            excess = burst - thresholds.max_offers_per_window
            score = _clamp_score(min(0.98, 0.60 + 0.06 * excess))
            flags.append(
                AnomalyFlagItem(
                    entity_type="user",
                    entity_id=pro_id,
                    rule="offer_velocity",
                    score=score,
                    reasons=[
                        f"Professional sent {burst} offers within {thresholds.velocity_window_minutes} minutes "
                        f"(threshold {thresholds.max_offers_per_window})."
                    ],
                    evidence={
                        "max_count_window": burst,
                        "total_recent_offers": len(times),
                        "window_minutes": thresholds.velocity_window_minutes,
                        "threshold": thresholds.max_offers_per_window,
                    },
                )
            )

    return flags


def detect_duplicates(
    jobs: list[AnomalyJobInput],
    thresholds: AnomalyThresholds,
) -> list[AnomalyFlagItem]:
    """Flag jobs whose precomputed 24h normalized text hash count meets or exceeds threshold."""
    flags: list[AnomalyFlagItem] = []
    for job in jobs:
        if job.dup_count_24h >= thresholds.duplicate_24h_threshold:
            excess = job.dup_count_24h - thresholds.duplicate_24h_threshold
            score = _clamp_score(min(0.97, 0.65 + 0.08 * excess))
            flags.append(
                AnomalyFlagItem(
                    entity_type="job",
                    entity_id=job.id,
                    rule="duplicate_jobs",
                    score=score,
                    reasons=[
                        f"Customer posted {job.dup_count_24h} identical or near-identical job descriptions in 24 hours "
                        f"(threshold {thresholds.duplicate_24h_threshold})."
                    ],
                    evidence={
                        "dup_count_24h": job.dup_count_24h,
                        "threshold": thresholds.duplicate_24h_threshold,
                    },
                )
            )
    return flags


def detect_cancel_dispute_rate(
    jobs: list[AnomalyJobInput],
    thresholds: AnomalyThresholds,
) -> list[AnomalyFlagItem]:
    """Flag users with high combined Cancelled + Disputed job ratios given minimum sample size."""
    stats_by_user: dict[str, list[int]] = defaultdict(lambda: [0, 0, 0])  # [total, cancelled, disputed]
    for job in jobs:
        status_clean = job.status.strip().lower()
        is_cancelled = int(status_clean == "cancelled")
        is_disputed = int(status_clean == "disputed")

        participants: Iterable[str] = (
            (job.customer_id, job.assigned_professional_id)
            if job.assigned_professional_id
            else (job.customer_id,)
        )
        for uid in set(participants):
            entry = stats_by_user[uid]
            entry[0] += 1
            entry[1] += is_cancelled
            entry[2] += is_disputed

    flags: list[AnomalyFlagItem] = []
    for user_id, (total, cancelled, disputed) in stats_by_user.items():
        if total < thresholds.min_user_jobs_for_rate:
            continue
        adverse = cancelled + disputed
        rate = adverse / total
        if rate >= thresholds.cancel_dispute_rate_threshold:
            score = _clamp_score(min(0.95, 0.55 + 0.40 * rate))
            flags.append(
                AnomalyFlagItem(
                    entity_type="user",
                    entity_id=user_id,
                    rule="high_cancel_dispute_rate",
                    score=score,
                    reasons=[
                        f"{adverse} of {total} recent jobs ({rate:.0%}) ended cancelled or disputed "
                        f"(threshold {thresholds.cancel_dispute_rate_threshold:.0%})."
                    ],
                    evidence={
                        "total_jobs": total,
                        "cancelled_count": cancelled,
                        "disputed_count": disputed,
                        "adverse_rate": round(rate, 4),
                        "threshold": thresholds.cancel_dispute_rate_threshold,
                    },
                )
            )
    return flags


def detect_isolation_forest(
    jobs: list[AnomalyJobInput],
    offers: list[AnomalyOfferInput],
    thresholds: AnomalyThresholds,
    *,
    enable_iforest: bool,
) -> tuple[list[AnomalyFlagItem], bool]:
    """Run Isolation Forest only when enabled AND >= iforest_min_rows exist."""
    if not enable_iforest:
        return [], False

    from sklearn.ensemble import IsolationForest

    flags: list[AnomalyFlagItem] = []
    ran = False

    if len(jobs) >= thresholds.iforest_min_rows:
        ran = True
        job_rows: list[list[float]] = []
        for job in jobs:
            mid = _job_budget_midpoint(job) or 0.0
            bmin = job.budget_min if job.budget_min is not None else mid
            bmax = job.budget_max if job.budget_max is not None else mid
            range_ratio = (bmax - bmin) / max(mid, 1.0)
            urg = 1.0 if job.urgency == "urgent" else 0.0
            hour = float(job.created_at.hour)
            job_rows.append([float(np.log1p(mid)), float(range_ratio), urg, hour])

        X_jobs = np.asarray(job_rows, dtype=float)
        model = IsolationForest(
            contamination=thresholds.iforest_contamination,
            random_state=thresholds.iforest_random_state,
        )
        preds = model.fit_predict(X_jobs)
        raw_scores = -model.score_samples(X_jobs)
        min_s, max_s = float(np.min(raw_scores)), float(np.max(raw_scores))
        span = max(max_s - min_s, 1e-9)

        for idx, pred in enumerate(preds):
            if int(pred) != -1:
                continue
            norm_score = _clamp_score(0.5 + 0.45 * ((float(raw_scores[idx]) - min_s) / span))
            flags.append(
                AnomalyFlagItem(
                    entity_type="job",
                    entity_id=jobs[idx].id,
                    rule="isolation_forest",
                    score=norm_score,
                    reasons=[
                        "Statistical hint for review: unusual combination of job budget, range, urgency, and posting hour."
                    ],
                    evidence={
                        "log_budget": round(job_rows[idx][0], 3),
                        "budget_range_ratio": round(job_rows[idx][1], 3),
                        "urgency_binary": int(job_rows[idx][2]),
                        "hour_of_day": int(job_rows[idx][3]),
                        "rows_scored": len(jobs),
                    },
                )
            )

    if len(offers) >= thresholds.iforest_min_rows:
        ran = True
        by_job: dict[str, list[float]] = defaultdict(list)
        for offer in offers:
            if offer.price > 0:
                by_job[offer.job_id].append(offer.price)
        job_medians = {jid: float(np.median(prices)) for jid, prices in by_job.items() if prices}
        global_med = float(np.median([o.price for o in offers if o.price > 0] or [1.0]))

        offer_rows: list[list[float]] = []
        for offer in offers:
            med = job_medians.get(offer.job_id, global_med)
            ratio = offer.price / max(med, 1.0)
            eta = float(offer.eta_minutes if offer.eta_minutes is not None else 60)
            offer_rows.append([float(np.log1p(max(offer.price, 0.0))), float(ratio), eta])

        X_offers = np.asarray(offer_rows, dtype=float)
        model = IsolationForest(
            contamination=thresholds.iforest_contamination,
            random_state=thresholds.iforest_random_state,
        )
        preds = model.fit_predict(X_offers)
        raw_scores = -model.score_samples(X_offers)
        min_s, max_s = float(np.min(raw_scores)), float(np.max(raw_scores))
        span = max(max_s - min_s, 1e-9)

        for idx, pred in enumerate(preds):
            if int(pred) != -1:
                continue
            norm_score = _clamp_score(0.5 + 0.45 * ((float(raw_scores[idx]) - min_s) / span))
            flags.append(
                AnomalyFlagItem(
                    entity_type="offer",
                    entity_id=offers[idx].id,
                    rule="isolation_forest",
                    score=norm_score,
                    reasons=[
                        "Statistical hint for review: unusual combination of offer price, ratio to job median, and ETA."
                    ],
                    evidence={
                        "log_price": round(offer_rows[idx][0], 3),
                        "price_ratio_to_job_median": round(offer_rows[idx][1], 3),
                        "eta_minutes": int(offer_rows[idx][2]),
                        "rows_scored": len(offers),
                    },
                )
            )

    return flags, ran
