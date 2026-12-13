"""Configurable thresholds for unusual-activity signal detectors."""

from __future__ import annotations

from dataclasses import asdict, dataclass


@dataclass(frozen=True)
class AnomalyThresholds:
    """All thresholds live here with plain rationale for tuning and reporting."""

    # Minimum valid-budget jobs in a category before computing per-category median/MAD/IQR.
    # Below this count, fall back to all jobs so tiny categories do not cause false positives.
    min_category_jobs: int = 8

    # Modified z-score threshold (0.6745 * (x - median) / MAD) on log1p(budget/price).
    # 3.5 is the standard Iglewicz & Hoaglin threshold for robust outlier detection.
    modified_z_threshold: float = 3.5

    # Tukey IQR fence multiplier on log1p(budget/price) (1.5 = standard mild outlier fence).
    iqr_multiplier: float = 1.5

    # Ratio fallback when MAD == 0 (many identical budgets in a category/job).
    zero_mad_ratio_threshold: float = 5.0

    # Minimum offers on a single job before comparing sibling offers on that job.
    min_job_offers: int = 3

    # Minimum offers in a category before using category-level offer median/MAD/IQR.
    min_category_offers: int = 8

    # Rolling time window (minutes) for submission velocity checks.
    velocity_window_minutes: int = 10

    # Maximum jobs created by one customer within velocity_window_minutes before flagging.
    max_jobs_per_window: int = 5

    # Maximum offers submitted by one professional within velocity_window_minutes before flagging.
    max_offers_per_window: int = 10

    # Normalized duplicate job hash count in 24h (computed in C#/SQL; Python receives integer only).
    duplicate_24h_threshold: int = 3

    # Minimum total jobs required before evaluating a user's cancellation/dispute rate.
    min_user_jobs_for_rate: int = 5

    # Fraction of (Cancelled + Disputed) / total jobs at or above which to flag for review.
    cancel_dispute_rate_threshold: float = 0.5

    # Minimum rows required before optional Isolation Forest runs; prevents unstable trees on tiny sets.
    iforest_min_rows: int = 200

    # Expected upper-bound fraction of unusual multivariate points when Isolation Forest runs.
    iforest_contamination: float = 0.05

    # Fixed random seed for reproducible Isolation Forest scoring.
    iforest_random_state: int = 42

    def to_dict(self) -> dict[str, float | int]:
        return asdict(self)
