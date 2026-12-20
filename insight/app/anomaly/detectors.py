"""Deterministic rules, robust statistics, and optional Isolation Forest detectors."""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta
import math
import statistics
from typing import Iterable, NamedTuple

import numpy as np

from app.anomaly.config import AnomalyThresholds
from app.schemas import AnomalyFlagItem, AnomalyJobInput, AnomalyOfferInput


class _GroupBounds(NamedTuple):
    median_log: float
    mad_log: float
    iqr_log: float
    low_fence_log: float
    high_fence_log: float
    low_raw: float
    high_raw: float
    median_raw: float
    median_raw_floor1: float


def _clamp_score(value: float) -> float:
    return round(float(min(1.0, max(0.0, value))), 3)


def _sorted_linear_quantile(sorted_vals: list[float], q: float) -> float:
    """Exact equivalent of np.percentile(vals, q * 100, method='linear') on a sorted list."""
    n = len(sorted_vals)
    pos = (n - 1) * q
    lo = int(pos)
    hi = lo + 1
    if hi >= n:
        return sorted_vals[lo]
    frac = pos - lo
    return sorted_vals[lo] + (sorted_vals[hi] - sorted_vals[lo]) * frac


def _compute_group_bounds(log_values: list[float], thresholds: AnomalyThresholds) -> _GroupBounds:
    """Compute median, MAD, IQR, and raw fences once per group."""
    sorted_vals = sorted(log_values)
    median_log = _sorted_linear_quantile(sorted_vals, 0.5)
    q25_log = _sorted_linear_quantile(sorted_vals, 0.25)
    q75_log = _sorted_linear_quantile(sorted_vals, 0.75)
    iqr_log = q75_log - q25_log

    abs_devs = sorted(abs(v - median_log) for v in sorted_vals)
    mad_log = _sorted_linear_quantile(abs_devs, 0.5)

    low_fence_log = q25_log - thresholds.iqr_multiplier * iqr_log
    high_fence_log = q75_log + thresholds.iqr_multiplier * iqr_log
    low_raw = max(0.0, math.expm1(low_fence_log))
    high_raw = max(0.0, math.expm1(high_fence_log))
    median_raw = max(0.0, math.expm1(median_log))
    return _GroupBounds(
        median_log=median_log,
        mad_log=mad_log,
        iqr_log=iqr_log,
        low_fence_log=low_fence_log,
        high_fence_log=high_fence_log,
        low_raw=low_raw,
        high_raw=high_raw,
        median_raw=median_raw,
        median_raw_floor1=max(1.0, median_raw),
    )


def _evaluate_log_outlier(
    raw_val: float,
    log_val: float,
    bounds: _GroupBounds,
    thresholds: AnomalyThresholds,
) -> tuple[bool, float, float, float, float]:
    """Check modified z-score and IQR fences; return (is_outlier, mod_z, low_raw, high_raw, score)."""
    mod_z = 0.0
    z_hit = False
    if bounds.mad_log > 1e-9:
        mod_z = 0.6745 * (log_val - bounds.median_log) / bounds.mad_log
        z_hit = abs(mod_z) > thresholds.modified_z_threshold

    iqr_hit = bounds.iqr_log > 1e-9 and (
        log_val > bounds.high_fence_log or log_val < bounds.low_fence_log
    )

    ratio_hit = False
    if bounds.mad_log <= 1e-9 and bounds.iqr_log <= 1e-9 and bounds.median_raw > 0:
        ratio = raw_val / bounds.median_raw
        ratio_hit = ratio >= thresholds.zero_mad_ratio_threshold or (
            raw_val > 0 and ratio <= 1.0 / thresholds.zero_mad_ratio_threshold
        )

    is_outlier = z_hit or iqr_hit or ratio_hit
    if not is_outlier:
        return False, mod_z, bounds.low_raw, bounds.high_raw, 0.0

    # Combine robust z excess and ratio magnitude into a bounded [0.55, 0.99] review priority score.
    z_excess = max(0.0, abs(mod_z) - thresholds.modified_z_threshold)
    ratio_val = (raw_val / bounds.median_raw) if bounds.median_raw > 0 else 1.0
    ratio_strength = abs(math.log1p(max(ratio_val, 1.0 / max(ratio_val, 1e-6)))) / 4.0
    score = _clamp_score(max(0.55, min(0.99, 0.55 + 0.08 * z_excess + 0.15 * ratio_strength)))
    return True, round(mod_z, 3), round(bounds.low_raw, 2), round(bounds.high_raw, 2), score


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
    valid_jobs: list[tuple[AnomalyJobInput, float, float]] = []
    by_category_logs: dict[int, list[float]] = defaultdict(list)

    for job in jobs:
        mid = _job_budget_midpoint(job)
        if mid is not None:
            log_val = math.log1p(mid)
            valid_jobs.append((job, mid, log_val))
            by_category_logs[job.category_id].append(log_val)

    if len(valid_jobs) < 4:
        return []

    global_bounds = _compute_group_bounds([lv for _, _, lv in valid_jobs], thresholds)
    category_bounds: dict[int, tuple[_GroupBounds, int]] = {
        cat_id: (_compute_group_bounds(logs, thresholds), len(logs))
        for cat_id, logs in by_category_logs.items()
        if len(logs) >= thresholds.min_category_jobs
    }

    flags: list[AnomalyFlagItem] = []
    total_valid = len(valid_jobs)
    for job, mid, log_val in valid_jobs:
        cat_entry = category_bounds.get(job.category_id)
        if cat_entry is not None:
            bounds, sample_size = cat_entry
            use_category = True
            scope_label = job.category_name or f"category #{job.category_id}"
        else:
            bounds = global_bounds
            sample_size = total_valid
            use_category = False
            scope_label = "all recent jobs"

        hit, mod_z, low_raw, high_raw, score = _evaluate_log_outlier(
            mid, log_val, bounds, thresholds
        )
        if not hit:
            continue

        median_raw = bounds.median_raw_floor1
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
    valid_offers: list[tuple[AnomalyOfferInput, float]] = []
    by_job_logs: dict[str, list[float]] = defaultdict(list)
    by_category_logs: dict[int, list[float]] = defaultdict(list)
    for offer in offers:
        if offer.price > 0:
            log_val = math.log1p(offer.price)
            valid_offers.append((offer, log_val))
            by_job_logs[offer.job_id].append(log_val)
            if offer.category_id is not None:
                by_category_logs[offer.category_id].append(log_val)

    if not valid_offers:
        return []

    total_valid = len(valid_offers)
    has_global_scope = total_valid >= thresholds.min_category_offers
    global_bounds = (
        _compute_group_bounds([lv for _, lv in valid_offers], thresholds)
        if has_global_scope
        else None
    )
    job_bounds: dict[str, tuple[_GroupBounds, int]] = {
        job_id: (_compute_group_bounds(logs, thresholds), len(logs))
        for job_id, logs in by_job_logs.items()
        if len(logs) >= thresholds.min_job_offers
    }
    category_bounds: dict[int, tuple[_GroupBounds, int]] = {
        cat_id: (_compute_group_bounds(logs, thresholds), len(logs))
        for cat_id, logs in by_category_logs.items()
        if len(logs) >= thresholds.min_category_offers
    }

    flags: list[AnomalyFlagItem] = []
    for offer, log_val in valid_offers:
        reasons: list[str] = []
        best_score = 0.0
        evidence: dict[str, float | int] = {"price": round(offer.price, 2)}

        sib_entry = job_bounds.get(offer.job_id)
        if sib_entry is not None:
            sib_bounds, sib_count = sib_entry
            hit, mod_z, low_raw, high_raw, score = _evaluate_log_outlier(
                offer.price, log_val, sib_bounds, thresholds
            )
            if hit:
                med_raw = sib_bounds.median_raw_floor1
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
                    "job_offer_count": sib_count,
                    "job_iqr_upper": high_raw,
                    "job_iqr_lower": low_raw,
                })

        cat_entry = (
            category_bounds.get(offer.category_id)
            if offer.category_id is not None
            else None
        )
        if cat_entry is not None or global_bounds is not None:
            if cat_entry is not None:
                ref_bounds, sample_n = cat_entry
                scope_label = offer.category_name or f"category #{offer.category_id}"
            else:
                assert global_bounds is not None
                ref_bounds = global_bounds
                scope_label = "all recent offers"
                sample_n = total_valid

            hit, mod_z, low_raw, high_raw, score = _evaluate_log_outlier(
                offer.price, log_val, ref_bounds, thresholds
            )
            if hit:
                med_raw = ref_bounds.median_raw_floor1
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
            job_rows.append([math.log1p(mid), float(range_ratio), urg, hour])

        X_jobs = np.asarray(job_rows, dtype=float)
        model = IsolationForest(
            contamination=thresholds.iforest_contamination,
            random_state=thresholds.iforest_random_state,
        )
        model.fit(X_jobs)
        samples = model.score_samples(X_jobs)
        preds = np.where(samples - model.offset_ < 0, -1, 1)
        raw_scores = -samples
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
        positive_prices: list[float] = []
        for offer in offers:
            if offer.price > 0:
                by_job[offer.job_id].append(offer.price)
                positive_prices.append(offer.price)
        job_medians = {
            jid: float(statistics.median(prices))
            for jid, prices in by_job.items()
            if prices
        }
        global_med = float(statistics.median(positive_prices)) if positive_prices else 1.0

        offer_rows: list[list[float]] = []
        for offer in offers:
            med = job_medians.get(offer.job_id, global_med)
            ratio = offer.price / max(med, 1.0)
            eta = float(offer.eta_minutes if offer.eta_minutes is not None else 60)
            offer_rows.append([math.log1p(max(offer.price, 0.0)), float(ratio), eta])

        X_offers = np.asarray(offer_rows, dtype=float)
        model = IsolationForest(
            contamination=thresholds.iforest_contamination,
            random_state=thresholds.iforest_random_state,
        )
        model.fit(X_offers)
        samples = model.score_samples(X_offers)
        preds = np.where(samples - model.offset_ < 0, -1, 1)
        raw_scores = -samples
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
