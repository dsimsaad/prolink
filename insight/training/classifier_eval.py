"""Shared classifier training, leakage-safe evaluation, and model card builders."""

from __future__ import annotations

import csv
import json
import os
import platform
import re
import tempfile
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal, Sequence

import joblib
import numpy as np
import sklearn
from pydantic import __version__ as pydantic_version
from sklearn.calibration import CalibratedClassifierCV
from sklearn.dummy import DummyClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_recall_fscore_support,
)
from sklearn.model_selection import (
    GroupKFold,
    GroupShuffleSplit,
    StratifiedGroupKFold,
    StratifiedKFold,
    cross_val_score,
    train_test_split,
)
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import Pipeline
from sklearn.svm import LinearSVC

from app.keyword_rules import classify_with_keywords
from app.schemas import (
    BaselineResult,
    ConfusionMatrixData,
    LibraryVersions,
    ModelCard,
    ModelCardDataset,
    ModelCardMetrics,
    PerClassMetric,
    TopFeatureTerm,
)
from generator.synthetic_data import generate_synthetic_dataset

ARTIFACT_VERSION = 2
MODEL_DISPLAY_NAMES = {
    "multinomial_nb": "Multinomial Naive Bayes",
    "logistic_regression": "Logistic Regression",
    "linear_svm": "Linear SVM",
}


@dataclass(frozen=True)
class LabeledTextRecord:
    """Single labeled job record used in offline evaluation."""

    title: str
    description: str
    category: str
    template_id: str | None = None

    @property
    def text(self) -> str:
        return f"{self.title.strip()} {self.description.strip()}".strip()


@dataclass(frozen=True)
class MisclassifiedExample:
    """Error-analysis row; text is populated only when dataset source is synthetic."""

    text_length: int
    true_label: str
    predicted_label: str
    synthetic_text: str | None = None


@dataclass
class EvaluationOutcome:
    """Fitted pipeline, validated model card, and error analysis."""

    pipeline: Pipeline
    model_card: ModelCard
    misclassified: list[MisclassifiedExample]


def normalize_for_dedup(text: str) -> str:
    """Normalize casing, punctuation, and whitespace to catch near-duplicate texts."""
    lowered = text.lower().strip()
    cleaned = re.sub(r"[^a-z0-9]+", " ", lowered)
    return re.sub(r"\s+", " ", cleaned).strip()


def deduplicate_records(
    records: Sequence[LabeledTextRecord],
) -> tuple[list[LabeledTextRecord], int]:
    """Drop exact and normalized-near-duplicate job texts, preserving first seen."""
    seen: set[str] = set()
    unique: list[LabeledTextRecord] = []
    removed = 0
    for record in records:
        norm = normalize_for_dedup(record.text)
        if not norm or norm in seen:
            removed += 1
            continue
        seen.add(norm)
        unique.append(record)
    return unique, removed


def load_records_from_csv(path: Path) -> list[LabeledTextRecord]:
    """Load labeled jobs from a CSV file with title, description, category columns."""
    records: list[LabeledTextRecord] = []
    with path.open("r", encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        required = {"title", "description", "category"}
        if not reader.fieldnames or not required.issubset(set(reader.fieldnames)):
            raise ValueError(f"CSV {path} must contain columns: title, description, category")
        for row in reader:
            title = (row.get("title") or "").strip()
            description = (row.get("description") or "").strip()
            category = (row.get("category") or "").strip()
            template_id = (row.get("template_id") or "").strip() or None
            if title and description and category:
                records.append(
                    LabeledTextRecord(
                        title=title,
                        description=description,
                        category=category,
                        template_id=template_id,
                    )
                )
    return records


def build_tfidf_vectorizer() -> TfidfVectorizer:
    """Return the shared TF-IDF feature transformer configured for job texts."""
    return TfidfVectorizer(
        lowercase=True,
        strip_accents="unicode",
        ngram_range=(1, 2),
        sublinear_tf=True,
        max_features=30_000,
    )


def build_candidate_pipelines(seed: int = 42) -> dict[str, Pipeline]:
    """Build candidate ML pipelines; TF-IDF is always fit inside each Pipeline."""
    return {
        "multinomial_nb": Pipeline([
            ("tfidf", build_tfidf_vectorizer()),
            ("classifier", MultinomialNB(alpha=0.5)),
        ]),
        "logistic_regression": Pipeline([
            ("tfidf", build_tfidf_vectorizer()),
            ("classifier", LogisticRegression(max_iter=1000, class_weight="balanced", random_state=seed)),
        ]),
        "linear_svm": Pipeline([
            ("tfidf", build_tfidf_vectorizer()),
            (
                "classifier",
                CalibratedClassifierCV(
                    LinearSVC(class_weight="balanced", random_state=seed, max_iter=2000),
                    cv=3,
                    method="sigmoid",
                ),
            ),
        ]),
    }


def extract_top_features(
    pipeline: Pipeline,
    labels: list[str],
    top_n: int = 10,
) -> dict[str, list[TopFeatureTerm]]:
    """Extract top TF-IDF terms per class from fitted linear/NB coefficients."""
    vectorizer: TfidfVectorizer = pipeline.named_steps["tfidf"]
    estimator = pipeline.named_steps["classifier"]
    feature_names = vectorizer.get_feature_names_out()
    classes = [str(c) for c in estimator.classes_]

    if hasattr(estimator, "coef_"):
        coef = np.asarray(estimator.coef_, dtype=float)
        if coef.ndim == 1 or coef.shape[0] == 1:
            # Binary classifier exposes a single positive-class vector.
            pos_vec = coef.ravel()
            coef = np.vstack([-pos_vec, pos_vec])
    elif hasattr(estimator, "calibrated_classifiers_"):
        fold_coefs = [
            np.asarray(cal.estimator.coef_, dtype=float)
            for cal in estimator.calibrated_classifiers_
            if hasattr(cal.estimator, "coef_")
        ]
        if not fold_coefs:
            return {label: [] for label in labels}
        coef = np.mean(fold_coefs, axis=0)
        if coef.ndim == 1 or coef.shape[0] == 1:
            pos_vec = coef.ravel()
            coef = np.vstack([-pos_vec, pos_vec])
    elif hasattr(estimator, "feature_log_prob_"):
        log_prob = np.asarray(estimator.feature_log_prob_, dtype=float)
        coef = log_prob - log_prob.mean(axis=0, keepdims=True)
    else:
        return {label: [] for label in labels}

    top_features: dict[str, list[TopFeatureTerm]] = {}
    for label in labels:
        if label not in classes:
            top_features[label] = []
            continue
        row_idx = classes.index(label)
        weights = coef[row_idx]
        top_indices = np.argsort(weights)[::-1][:top_n]
        top_features[label] = [
            TopFeatureTerm(
                term=str(feature_names[idx]),
                weight=round(float(weights[idx]), 4),
            )
            for idx in top_indices
        ]
    return top_features


def _has_usable_template_groups(records: Sequence[LabeledTextRecord]) -> bool:
    """Return True when every record has a template_id and each class has >= 2 templates."""
    if not records or not all(r.template_id for r in records):
        return False
    groups_by_class: dict[str, set[str]] = {}
    for rec in records:
        groups_by_class.setdefault(rec.category, set()).add(rec.template_id or "")
    return len(groups_by_class) >= 2 and all(len(g) >= 2 for g in groups_by_class.values())


def _split_grouped_by_template(
    records: Sequence[LabeledTextRecord],
    seed: int,
) -> tuple[list[LabeledTextRecord], list[LabeledTextRecord]]:
    """Split ~80/20 grouped by template_id so phrasing templates never leak across splits."""
    texts = [r.text for r in records]
    labels = [r.category for r in records]
    groups = [r.template_id or "" for r in records]

    groups_by_class: dict[str, set[str]] = {}
    for rec in records:
        groups_by_class.setdefault(rec.category, set()).add(rec.template_id or "")
    min_groups_per_class = min(len(g) for g in groups_by_class.values())

    if min_groups_per_class >= 5:
        splitter = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=seed)
        train_idx, test_idx = next(splitter.split(texts, labels, groups=groups))
    else:
        splitter = GroupShuffleSplit(n_splits=1, test_size=0.2, random_state=seed)
        train_idx, test_idx = next(splitter.split(texts, labels, groups=groups))

    train_set = [records[i] for i in train_idx]
    test_set = [records[i] for i in test_idx]
    return train_set, test_set


def _compute_grouped_split_macro_f1(
    records: Sequence[LabeledTextRecord],
    model_key: str,
    seed: int,
) -> float | None:
    """Measure template generalization using a template-grouped 80/20 split on template_id."""
    if not _has_usable_template_groups(records):
        return None
    train_set, test_set = _split_grouped_by_template(records, seed=seed)
    y_train = [r.category for r in train_set]
    y_test = [r.category for r in test_set]
    if len(set(y_train)) < 2 or not y_test:
        return None
    pipeline = build_candidate_pipelines(seed)[model_key]
    pipeline.fit([r.text for r in train_set], y_train)
    preds = pipeline.predict([r.text for r in test_set])
    return round(float(f1_score(y_test, preds, average="macro", zero_division=0)), 4)


def train_and_evaluate(
    records: Sequence[LabeledTextRecord],
    *,
    source: Literal["synthetic", "survey", "pilot", "mixed"] = "synthetic",
    version: str = "1.0.0",
    seed: int = 42,
    test_records: Sequence[LabeledTextRecord] | None = None,
) -> EvaluationOutcome:
    """Deduplicate, split grouped by template_id (80/20), select via grouped 5-fold CV, and evaluate once on test."""
    deduped, removed_train = deduplicate_records(records)
    if len(deduped) < 20:
        raise ValueError("Need at least 20 unique labeled records to train and evaluate")

    removed_total = removed_train
    if test_records is not None:
        deduped_test, removed_test = deduplicate_records(test_records)
        train_norms = {normalize_for_dedup(r.text) for r in deduped}
        clean_test = [r for r in deduped_test if normalize_for_dedup(r.text) not in train_norms]
        removed_total += removed_test + (len(deduped_test) - len(clean_test))
        train_set = deduped
        test_set = clean_test
        split_label = "explicit_held_out_test"
    elif _has_usable_template_groups(deduped):
        train_set, test_set = _split_grouped_by_template(deduped, seed=seed)
        split_label = "grouped_template_80_20"
    else:
        labels_all = [r.category for r in deduped]
        train_set, test_set = train_test_split(
            deduped,
            test_size=0.2,
            stratify=labels_all,
            random_state=seed,
        )
        split_label = "stratified_80_20"

    if not test_set:
        raise ValueError("Held-out test set is empty after deduplication")

    x_train = [r.text for r in train_set]
    y_train = [r.category for r in train_set]
    x_test = [r.text for r in test_set]
    y_test = [r.category for r in test_set]
    labels = sorted(set(y_train) | set(y_test))

    use_grouped_cv = _has_usable_template_groups(train_set)
    cv_groups: list[str] | None = None
    if use_grouped_cv:
        cv_groups = [r.template_id or "" for r in train_set]
        groups_by_class: dict[str, set[str]] = {}
        for rec in train_set:
            groups_by_class.setdefault(rec.category, set()).add(rec.template_id or "")
        min_groups_per_class = min(len(g) for g in groups_by_class.values())
        n_folds = min(5, min_groups_per_class)
        if n_folds >= 2:
            cv: Any = StratifiedGroupKFold(n_splits=n_folds, shuffle=True, random_state=seed)
        else:
            n_folds = min(5, len(set(cv_groups)))
            cv = GroupKFold(n_splits=n_folds)
    else:
        min_class_train = min(Counter(y_train).values())
        n_folds = min(5, min_class_train)
        if n_folds < 2:
            raise ValueError("Each class in training split needs at least 2 samples for stratified CV")
        cv = StratifiedKFold(n_splits=n_folds, shuffle=True, random_state=seed)

    candidates = build_candidate_pipelines(seed)

    cv_scores: dict[str, tuple[float, float]] = {}
    baselines: list[BaselineResult] = []

    majority = DummyClassifier(strategy="most_frequent")
    majority.fit(x_train, y_train)
    maj_preds = majority.predict(x_test)
    baselines.append(
        BaselineResult(
            name="majority_class",
            accuracy=round(float(accuracy_score(y_test, maj_preds)), 4),
            macro_f1=round(float(f1_score(y_test, maj_preds, average="macro", zero_division=0)), 4),
        )
    )

    kw_preds = [classify_with_keywords(r.title, r.description).suggested_category for r in test_set]
    baselines.append(
        BaselineResult(
            name="keyword_rules",
            accuracy=round(float(accuracy_score(y_test, kw_preds)), 4),
            macro_f1=round(float(f1_score(y_test, kw_preds, average="macro", zero_division=0)), 4),
        )
    )

    for key, candidate in candidates.items():
        fold_f1 = cross_val_score(
            candidate,
            x_train,
            y_train,
            cv=cv,
            groups=cv_groups,
            scoring="f1_macro",
        )
        mean_f1 = float(np.mean(fold_f1))
        std_f1 = float(np.std(fold_f1))
        cv_scores[key] = (mean_f1, std_f1)

        fitted_candidate = build_candidate_pipelines(seed)[key]
        fitted_candidate.fit(x_train, y_train)
        cand_preds = fitted_candidate.predict(x_test)
        baselines.append(
            BaselineResult(
                name=key,
                accuracy=round(float(accuracy_score(y_test, cand_preds)), 4),
                macro_f1=round(float(f1_score(y_test, cand_preds, average="macro", zero_division=0)), 4),
                cv_macro_f1_mean=round(mean_f1, 4),
                cv_macro_f1_std=round(std_f1, 4),
            )
        )

    best_key = max(candidates, key=lambda key: cv_scores[key][0])
    best_pipeline = build_candidate_pipelines(seed)[best_key]
    best_pipeline.fit(x_train, y_train)
    test_preds = [str(p) for p in best_pipeline.predict(x_test)]

    accuracy = float(accuracy_score(y_test, test_preds))
    p_cls, r_cls, f1_cls, sup_cls = precision_recall_fscore_support(
        y_test,
        test_preds,
        labels=labels,
        zero_division=0,
    )
    macro_p = float(np.mean(p_cls))
    macro_r = float(np.mean(r_cls))
    macro_f1 = float(np.mean(f1_cls))

    per_class = [
        PerClassMetric(
            label=label,
            precision=round(float(p_cls[i]), 4),
            recall=round(float(r_cls[i]), 4),
            f1=round(float(f1_cls[i]), 4),
            support=int(sup_cls[i]),
        )
        for i, label in enumerate(labels)
    ]

    cm_raw = confusion_matrix(y_test, test_preds, labels=labels)
    row_sums = cm_raw.sum(axis=1, keepdims=True)
    cm_norm = np.divide(
        cm_raw.astype(float),
        np.where(row_sums == 0, 1.0, row_sums),
    )

    if split_label == "grouped_template_80_20":
        grouped_f1: float | None = round(macro_f1, 4)
    elif test_records is None:
        grouped_f1 = _compute_grouped_split_macro_f1(deduped, best_key, seed)
    else:
        grouped_f1 = None
    is_synthetic = source == "synthetic"

    misclassified: list[MisclassifiedExample] = []
    for rec, pred in zip(test_set, test_preds):
        if pred != rec.category:
            misclassified.append(
                MisclassifiedExample(
                    text_length=len(rec.text),
                    true_label=rec.category,
                    predicted_label=pred,
                    synthetic_text=rec.text if is_synthetic else None,
                )
            )
        if len(misclassified) >= 15:
            break

    limitations: list[str] = []
    warnings: list[str] = []
    if is_synthetic:
        limitations.append(
            "Trained and evaluated on synthetic template-generated data rather than real marketplace postings; do not treat these numbers as real-world accuracy."
        )
        warnings.append("Synthetic dataset only.")
    elif source == "mixed":
        limitations.append("Includes synthetic augmentation alongside real job data.")
    if split_label == "grouped_template_80_20" and grouped_f1 is not None:
        limitations.append(
            f"Primary evaluation and {n_folds}-fold CV are grouped by template_id (macro-F1 {grouped_f1:.3f}) so phrasing templates never leak between train and test splits."
        )
    elif grouped_f1 is not None:
        drop = round(macro_f1 - grouped_f1, 4)
        limitations.append(
            f"Grouped split by template_id achieved macro-F1 {grouped_f1:.3f} (drop of {drop:.3f} vs stratified split), showing sensitivity to unseen phrasings."
        )
    else:
        limitations.append(
            "Template IDs were unavailable for a grouped generalization split across unseen phrasings."
        )
    limitations.append(
        "Synthetic data includes short descriptions and Roman Urdu terms, but out-of-vocabulary or Urdu-script descriptions fall back to General / Uncategorized below confidence 0.35."
    )

    label_counts = dict(sorted(Counter([*y_train, *y_test]).items()))
    cv_mean, cv_std = cv_scores[best_key]

    card = ModelCard(
        model_name=MODEL_DISPLAY_NAMES[best_key],
        version=version,
        trained_at=datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        library_versions=LibraryVersions(
            python=platform.python_version(),
            scikit_learn=sklearn.__version__,
            numpy=np.__version__,
            joblib=joblib.__version__,
            pydantic=pydantic_version,
        ),
        dataset=ModelCardDataset(
            source=source,
            synthetic=is_synthetic,
            n_total=len(train_set) + len(test_set),
            n_train=len(train_set),
            n_test=len(test_set),
            duplicates_removed=removed_total,
            label_counts=label_counts,
            split=split_label,
            random_state=seed,
        ),
        metrics=ModelCardMetrics(
            accuracy=round(accuracy, 4),
            macro_precision=round(macro_p, 4),
            macro_recall=round(macro_r, 4),
            macro_f1=round(macro_f1, 4),
            cv_macro_f1_mean=round(cv_mean, 4),
            cv_macro_f1_std=round(cv_std, 4),
            per_class=per_class,
        ),
        baselines=baselines,
        confusion_matrix=ConfusionMatrixData(
            labels=labels,
            counts=[[int(v) for v in row] for row in cm_raw],
            normalized=[[round(float(v), 4) for v in row] for row in cm_norm],
        ),
        top_features=extract_top_features(best_pipeline, labels, top_n=10),
        grouped_split_macro_f1=grouped_f1,
        limitations=limitations,
        warnings=warnings,
    )

    return EvaluationOutcome(
        pipeline=best_pipeline,
        model_card=card,
        misclassified=misclassified,
    )


def save_classifier_artifacts(
    outcome: EvaluationOutcome,
    output_dir: Path,
) -> tuple[Path, Path]:
    """Persist classifier.joblib and validated model_card.json atomically."""
    output_dir.mkdir(parents=True, exist_ok=True)
    joblib_path = output_dir / "classifier.joblib"
    card_path = output_dir / "model_card.json"

    artifact_payload: dict[str, Any] = {
        "artifact_version": ARTIFACT_VERSION,
        "sklearn_version": sklearn.__version__,
        "model_name": outcome.model_card.model_name,
        "version": outcome.model_card.version,
        "source": outcome.model_card.dataset.source,
        "pipeline": outcome.pipeline,
    }

    with tempfile.NamedTemporaryFile(
        dir=output_dir,
        prefix="classifier-",
        suffix=".tmp",
        delete=False,
    ) as tmp:
        tmp_joblib = Path(tmp.name)
    try:
        joblib.dump(artifact_payload, tmp_joblib, compress=3)
        os.chmod(tmp_joblib, 0o644)
        os.replace(tmp_joblib, joblib_path)
    finally:
        tmp_joblib.unlink(missing_ok=True)

    card_json = json.dumps(outcome.model_card.model_dump(), indent=2)
    with tempfile.NamedTemporaryFile(
        dir=output_dir,
        prefix="model_card-",
        suffix=".tmp",
        delete=False,
        mode="w",
        encoding="utf-8",
    ) as tmp_card_handle:
        tmp_card = Path(tmp_card_handle.name)
        tmp_card_handle.write(card_json + "\n")
    try:
        os.chmod(tmp_card, 0o644)
        os.replace(tmp_card, card_path)
    finally:
        tmp_card.unlink(missing_ok=True)

    return joblib_path, card_path


def plot_classifier_figures(card: ModelCard, figures_dir: Path) -> list[Path]:
    """Render confusion matrix, per-class F1 bars, and baseline comparison figures."""
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    figures_dir.mkdir(parents=True, exist_ok=True)
    saved: list[Path] = []
    source_tag = f"Source: {card.dataset.source} (n={card.dataset.n_total})"

    # 1. Confusion Matrix (row-normalized with raw counts)
    labels = card.confusion_matrix.labels
    short_labels = [lbl.replace(" and installation", "") for lbl in labels]
    norm_arr = np.asarray(card.confusion_matrix.normalized, dtype=float)
    raw_arr = np.asarray(card.confusion_matrix.counts, dtype=int)

    fig, ax = plt.subplots(figsize=(8.5, 6.8))
    im = ax.imshow(norm_arr, cmap="Blues", vmin=0.0, vmax=1.0)
    fig.colorbar(im, ax=ax, fraction=0.046, pad=0.04, label="Row proportion")
    ax.set_xticks(range(len(short_labels)))
    ax.set_yticks(range(len(short_labels)))
    ax.set_xticklabels(short_labels, rotation=35, ha="right", fontsize=9)
    ax.set_yticklabels(short_labels, fontsize=9)
    ax.set_xlabel("Predicted category")
    ax.set_ylabel("True category")
    ax.set_title(f"{card.model_name} Confusion Matrix ({source_tag})")
    for i in range(len(labels)):
        for j in range(len(labels)):
            val = norm_arr[i, j]
            cnt = raw_arr[i, j]
            color = "white" if val > 0.55 else "#111c38"
            ax.text(j, i, f"{cnt}\n({val:.0%})", ha="center", va="center", color=color, fontsize=7.5)
    fig.tight_layout()
    cm_path = figures_dir / "classifier_confusion_matrix.png"
    fig.savefig(cm_path, dpi=160)
    plt.close(fig)
    saved.append(cm_path)

    # 2. Per-class F1 bars
    cls_labels = [m.label.replace(" and installation", "") for m in card.metrics.per_class]
    f1_vals = [m.f1 for m in card.metrics.per_class]
    fig, ax = plt.subplots(figsize=(8.2, 4.4))
    y_pos = np.arange(len(cls_labels))
    bars = ax.barh(y_pos, f1_vals, color="#2043c4", height=0.6)
    ax.set_yticks(y_pos)
    ax.set_yticklabels(cls_labels, fontsize=9)
    ax.invert_yaxis()
    ax.set_xlim(0, 1.08)
    ax.set_xlabel("Test F1 Score")
    ax.set_title(f"Per-Class F1 on Held-Out Split ({source_tag})")
    ax.grid(axis="x", linestyle="--", alpha=0.35)
    for bar, val in zip(bars, f1_vals):
        ax.text(val + 0.015, bar.get_y() + bar.get_height() / 2, f"{val:.3f}", va="center", fontsize=8.5)
    fig.tight_layout()
    f1_path = figures_dir / "classifier_per_class_f1.png"
    fig.savefig(f1_path, dpi=160)
    plt.close(fig)
    saved.append(f1_path)

    # 3. Baseline comparison
    names = [b.name.replace("_", " ").title() for b in card.baselines]
    macro_f1s = [b.macro_f1 for b in card.baselines]
    accs = [b.accuracy for b in card.baselines]
    x = np.arange(len(names))
    width = 0.36
    fig, ax = plt.subplots(figsize=(8.6, 4.5))
    b1 = ax.bar(x - width / 2, macro_f1s, width, label="Macro F1", color="#2043c4")
    b2 = ax.bar(x + width / 2, accs, width, label="Accuracy", color="#ff6a55")
    ax.set_xticks(x)
    ax.set_xticklabels(names, rotation=18, ha="right", fontsize=9)
    ax.set_ylim(0, 1.12)
    ax.set_ylabel("Score")
    ax.set_title(f"Classifier Baseline Comparison ({source_tag})")
    ax.legend()
    ax.grid(axis="y", linestyle="--", alpha=0.35)
    for bar in [*b1, *b2]:
        h = bar.get_height()
        ax.text(bar.get_x() + bar.get_width() / 2, h + 0.015, f"{h:.2f}", ha="center", va="bottom", fontsize=7.5)
    fig.tight_layout()
    base_path = figures_dir / "classifier_baseline_comparison.png"
    fig.savefig(base_path, dpi=160)
    plt.close(fig)
    saved.append(base_path)

    return saved


def load_synthetic_as_labeled_records(
    samples_per_category: int = 100,
    seed: int = 42,
) -> list[LabeledTextRecord]:
    """Convert synthetic dataset records into LabeledTextRecord entries."""
    return [
        LabeledTextRecord(
            title=rec.title,
            description=rec.description,
            category=rec.category,
            template_id=rec.template_id,
        )
        for rec in generate_synthetic_dataset(samples_per_category=samples_per_category, seed=seed)
    ]
