"""Unit tests for classifier training, leakage prevention, deduplication, and model card schema."""

from __future__ import annotations

from collections import Counter

from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline

from app.schemas import ModelCard
from training.classifier_eval import (
    LabeledTextRecord,
    _split_grouped_by_template,
    build_tfidf_vectorizer,
    deduplicate_records,
    load_synthetic_as_labeled_records,
    normalize_for_dedup,
    train_and_evaluate,
)


def test_model_card_schema_and_metric_bounds() -> None:
    records = load_synthetic_as_labeled_records(samples_per_category=24, seed=42)
    outcome = train_and_evaluate(records, source="synthetic", version="1.0.0", seed=42)
    card = ModelCard.model_validate(outcome.model_card.model_dump())

    assert card.dataset.synthetic is True
    assert card.dataset.source == "synthetic"
    assert card.dataset.split == "grouped_template_80_20"
    assert card.dataset.n_total == card.dataset.n_train + card.dataset.n_test
    assert card.grouped_split_macro_f1 is not None
    assert card.grouped_split_macro_f1 == card.metrics.macro_f1

    for val in (
        card.metrics.accuracy,
        card.metrics.macro_precision,
        card.metrics.macro_recall,
        card.metrics.macro_f1,
        card.metrics.cv_macro_f1_mean,
        card.metrics.cv_macro_f1_std,
        card.grouped_split_macro_f1,
    ):
        assert 0.0 <= val <= 1.0

    for item in card.metrics.per_class:
        assert 0.0 <= item.precision <= 1.0
        assert 0.0 <= item.recall <= 1.0
        assert 0.0 <= item.f1 <= 1.0
        assert item.support >= 1


def test_stratified_split_and_no_duplicate_overlap() -> None:
    records = load_synthetic_as_labeled_records(samples_per_category=30, seed=42)
    # Inject near-duplicates that differ only in casing and punctuation.
    records.append(
        LabeledTextRecord(
            title=records[0].title.upper(),
            description=records[0].description + "!!!",
            category=records[0].category,
        )
    )
    deduped, removed = deduplicate_records(records)
    assert removed >= 1

    labels = [r.category for r in deduped]
    train_set, test_set = train_test_split(deduped, test_size=0.2, stratify=labels, random_state=42)

    train_norms = {normalize_for_dedup(r.text) for r in train_set}
    test_norms = {normalize_for_dedup(r.text) for r in test_set}
    assert train_norms.isdisjoint(test_norms)

    train_props = {k: v / len(train_set) for k, v in Counter(r.category for r in train_set).items()}
    test_props = {k: v / len(test_set) for k, v in Counter(r.category for r in test_set).items()}
    for cat in train_props:
        assert abs(train_props[cat] - test_props[cat]) <= 0.05


def test_grouped_split_has_no_template_leakage() -> None:
    records = load_synthetic_as_labeled_records(samples_per_category=40, seed=42)
    deduped, _ = deduplicate_records(records)
    train_set, test_set = _split_grouped_by_template(deduped, seed=42)

    train_templates = {r.template_id for r in train_set}
    test_templates = {r.template_id for r in test_set}
    assert train_templates.isdisjoint(test_templates)
    assert {r.category for r in train_set} == {r.category for r in deduped}
    assert {r.category for r in test_set} == {r.category for r in deduped}


def test_pipeline_fit_does_not_leak_test_vocabulary() -> None:
    train_texts = [
        "plumbing tap leak repair",
        "water pipe valve fix",
        "electrical socket wiring",
        "circuit breaker panel check",
    ]
    train_labels = ["Plumbing", "Plumbing", "Electrical", "Electrical"]
    test_texts = ["unseenzebra plumbing pipe", "unseengiraffe electrical socket"]

    pipe = Pipeline([
        ("tfidf", build_tfidf_vectorizer()),
        ("classifier", LogisticRegression(max_iter=200, random_state=42)),
    ])
    pipe.fit(train_texts, train_labels)
    vocab = pipe.named_steps["tfidf"].vocabulary_

    assert "unseenzebra" not in vocab
    assert "unseengiraffe" not in vocab
    # Scoring test texts must not mutate fitted vocabulary either.
    _ = pipe.predict(test_texts)
    assert "unseenzebra" not in pipe.named_steps["tfidf"].vocabulary_
    assert "unseengiraffe" not in pipe.named_steps["tfidf"].vocabulary_
