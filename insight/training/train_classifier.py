"""CLI to train, evaluate, and export classifier.joblib, model_card.json, and figures."""

from __future__ import annotations

import argparse
from pathlib import Path
from typing import Literal

from training.classifier_eval import (
    load_records_from_csv,
    load_synthetic_as_labeled_records,
    plot_classifier_figures,
    save_classifier_artifacts,
    train_and_evaluate,
)

INSIGHT_DIR = Path(__file__).resolve().parents[1]
DEFAULT_OUTPUT_DIR = INSIGHT_DIR / "models"
DEFAULT_FIGURES_DIR = INSIGHT_DIR.parent / "docs" / "reports" / "ids" / "figures"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--data",
        type=Path,
        default=None,
        help="Optional CSV path with title, description, category columns. Uses synthetic generator when omitted.",
    )
    parser.add_argument(
        "--test-data",
        type=Path,
        default=None,
        help="Optional held-out CSV test set (e.g. survey or pilot labels).",
    )
    parser.add_argument(
        "--source",
        choices=("synthetic", "survey", "pilot", "mixed"),
        default=None,
        help="Provenance label recorded in model_card.json.",
    )
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR)
    parser.add_argument("--figures-dir", type=Path, default=DEFAULT_FIGURES_DIR)
    parser.add_argument("--version", type=str, default="1.0.0")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--samples-per-category", type=int, default=120)
    parser.add_argument("--skip-figures", action="store_true")
    args = parser.parse_args()

    if args.data is not None:
        records = load_records_from_csv(args.data)
        source: Literal["synthetic", "survey", "pilot", "mixed"] = args.source or "pilot"
    else:
        records = load_synthetic_as_labeled_records(
            samples_per_category=args.samples_per_category,
            seed=args.seed,
        )
        source = args.source or "synthetic"

    test_records = load_records_from_csv(args.test_data) if args.test_data is not None else None
    outcome = train_and_evaluate(
        records,
        source=source,
        version=args.version,
        seed=args.seed,
        test_records=test_records,
    )
    joblib_path, card_path = save_classifier_artifacts(outcome, args.output_dir)
    if not args.skip_figures:
        plot_classifier_figures(outcome.model_card, args.figures_dir)

    card = outcome.model_card
    print(
        f"Selected {card.model_name} (source={card.dataset.source}, "
        f"n_train={card.dataset.n_train}, n_test={card.dataset.n_test}, "
        f"dedup_removed={card.dataset.duplicates_removed})"
    )
    print(
        f"Held-out test: accuracy={card.metrics.accuracy:.4f}, "
        f"macro_f1={card.metrics.macro_f1:.4f}, "
        f"cv_macro_f1={card.metrics.cv_macro_f1_mean:.4f} +/- {card.metrics.cv_macro_f1_std:.4f}, "
        f"grouped_f1={card.grouped_split_macro_f1}"
    )
    print(f"Saved {joblib_path} ({joblib_path.stat().st_size} bytes) and {card_path} ({card_path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
