"""CLI to compute synthetic/CSV area market segments, save area_segments.json, and plot elbow/silhouette."""

from __future__ import annotations

import argparse
import csv
import random
from pathlib import Path

from app.schemas import AreaFeatureInput, AreaSegmentsResponse
from app.segments.clustering import compute_area_segments, save_segments_snapshot

INSIGHT_DIR = Path(__file__).resolve().parents[1]
DEFAULT_OUTPUT_PATH = INSIGHT_DIR / "models" / "area_segments.json"
DEFAULT_FIGURES_DIR = INSIGHT_DIR.parent / "docs" / "reports" / "ids" / "figures"

SYNTHETIC_AREAS = (
    # Group 0: High demand, low supply (recruit)
    ("DHA Phase 5", 52, 4.0, 1.3, 0.68, 2.8, 3, 0.75, 5800.0),
    ("Bahria Town", 48, 3.7, 1.4, 0.64, 3.1, 3, 0.81, 5200.0),
    ("Johar Town", 45, 3.5, 1.5, 0.66, 2.5, 3, 0.86, 4800.0),
    ("Gulberg III", 42, 3.2, 1.4, 0.70, 2.2, 3, 0.94, 5400.0),
    # Group 1: High/steady demand, high supply (balanced/steady)
    ("Model Town", 26, 2.0, 2.9, 0.84, 0.9, 10, 5.00, 4400.0),
    ("Wapda Town", 24, 1.85, 2.7, 0.82, 1.0, 9, 4.86, 4200.0),
    ("Garden Town", 22, 1.7, 3.1, 0.85, 0.8, 10, 5.88, 4600.0),
    ("Faisal Town", 25, 1.9, 2.8, 0.80, 1.1, 9, 4.74, 4300.0),
    # Group 2: Low activity (promote)
    ("Shahdara", 7, 0.54, 1.1, 0.45, 5.5, 2, 3.70, 3200.0),
    ("Raiwind Road", 6, 0.46, 1.0, 0.42, 6.2, 2, 4.35, 3400.0),
    ("Harbanspura", 8, 0.62, 1.2, 0.48, 4.9, 2, 3.23, 3100.0),
    ("Kahna", 5, 0.38, 1.0, 0.40, 6.8, 1, 2.63, 3000.0),
    # Insufficient data (< 5 jobs)
    ("Manga Mandi", 2, 0.15, 1.0, 0.50, 4.0, 1, 4.00, 3200.0),
    ("Chuhng", 3, 0.23, 1.0, 0.33, 5.0, 1, 4.00, 3300.0),
)


def generate_synthetic_area_features(seed: int = 42) -> list[AreaFeatureInput]:
    """Build deterministic synthetic area metrics with 3 planted groups plus 2 low-count areas."""
    rng = random.Random(seed)
    rows: list[AreaFeatureInput] = []
    for idx, (name, jcnt, jpw, opj, cr, hrs, pros, sdr, bud) in enumerate(SYNTHETIC_AREAS, start=1):
        jitter = 1.0 + rng.uniform(-0.04, 0.04)
        rows.append(
            AreaFeatureInput(
                area_id=idx,
                area_name=name,
                job_count=jcnt,
                jobs_per_week=round(jpw * jitter, 2),
                offers_per_job=round(opj * jitter, 2),
                completion_rate=round(min(1.0, max(0.0, cr + rng.uniform(-0.02, 0.02))), 4),
                median_hours_to_first_offer=round(hrs * jitter, 2),
                active_pros=pros,
                supply_to_demand_ratio=round(sdr, 2),
                median_budget=round(bud * jitter, 0),
            )
        )
    return rows


def load_area_features_from_csv(path: Path) -> list[AreaFeatureInput]:
    """Load pre-aggregated area features from CSV."""
    rows: list[AreaFeatureInput] = []
    with path.open("r", encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            rows.append(
                AreaFeatureInput(
                    area_id=int(row["area_id"]),
                    area_name=row["area_name"],
                    job_count=int(row["job_count"]),
                    jobs_per_week=float(row["jobs_per_week"]),
                    offers_per_job=float(row["offers_per_job"]),
                    completion_rate=float(row["completion_rate"]),
                    median_hours_to_first_offer=(
                        float(row["median_hours_to_first_offer"])
                        if row.get("median_hours_to_first_offer")
                        else None
                    ),
                    active_pros=int(row["active_pros"]),
                    supply_to_demand_ratio=float(row["supply_to_demand_ratio"]),
                    median_budget=float(row["median_budget"]) if row.get("median_budget") else None,
                )
            )
    return rows


def plot_segments_diagnostics(result: AreaSegmentsResponse, figures_dir: Path) -> Path:
    """Plot elbow inertia and silhouette score across k=2..6."""
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    figures_dir.mkdir(parents=True, exist_ok=True)
    ks = [e.k for e in result.elbow]
    inertias = [e.inertia for e in result.elbow]
    sils = [e.silhouette for e in result.elbow]

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(9.6, 4.0))
    ax1.plot(ks, inertias, marker="o", color="#2043c4", linewidth=2)
    ax1.set_title("Elbow Curve (Standardized Log Features)")
    ax1.set_xlabel("Number of clusters (k)")
    ax1.set_ylabel("Inertia")
    ax1.set_xticks(ks)
    ax1.grid(True, linestyle="--", alpha=0.35)

    ax2.plot(ks, sils, marker="s", color="#ff6a55", linewidth=2)
    ax2.axvline(result.k, color="#19733f", linestyle="--", label=f"Selected k={result.k}")
    ax2.set_title(f"Silhouette Selection (Source: {result.provenance.source})")
    ax2.set_xlabel("Number of clusters (k)")
    ax2.set_ylabel("Silhouette score")
    ax2.set_xticks(ks)
    ax2.legend()
    ax2.grid(True, linestyle="--", alpha=0.35)

    fig.tight_layout()
    out_path = figures_dir / "area_segments_elbow_silhouette.png"
    fig.savefig(out_path, dpi=160)
    plt.close(fig)
    return out_path


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=None)
    parser.add_argument("--source", choices=("synthetic", "survey", "pilot", "mixed", "live"), default=None)
    parser.add_argument("--window-days", type=int, default=90)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT_PATH)
    parser.add_argument("--figures-dir", type=Path, default=DEFAULT_FIGURES_DIR)
    parser.add_argument("--skip-figures", action="store_true")
    args = parser.parse_args()

    if args.data is not None:
        areas = load_area_features_from_csv(args.data)
        source = args.source or "pilot"
    else:
        areas = generate_synthetic_area_features(seed=args.seed)
        source = args.source or "synthetic"

    result = compute_area_segments(areas, source=source, window_days=args.window_days, seed=args.seed)
    save_segments_snapshot(result, args.output)
    if not args.skip_figures:
        plot_segments_diagnostics(result, args.figures_dir)

    print(
        f"Computed k={result.k} segments (source={result.provenance.source}, "
        f"silhouette={result.silhouette_score:.4f}, stability_ari={result.stability_ari:.4f}, "
        f"agglomerative_ari={result.agglomerative_ari:.4f}, clustered={result.provenance.areas_clustered}, "
        f"insufficient={result.provenance.areas_insufficient_data})"
    )


if __name__ == "__main__":
    main()
