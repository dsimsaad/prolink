"""Offline tests for pre-trained classifier loading, inference, version safety, and keyword fallback."""

from __future__ import annotations

import logging
from pathlib import Path

import joblib
import numpy as np
import pytest

from app.classifier import FALLBACK_CATEGORY, JobClassifier
from app.keyword_rules import classify_with_keywords
from generator.synthetic_data import SERVICE_EXAMPLES, generate_synthetic_jobs
from training.classifier_eval import (
    load_synthetic_as_labeled_records,
    save_classifier_artifacts,
    train_and_evaluate,
)


@pytest.fixture
def trained_classifier(tmp_path: Path) -> JobClassifier:
    records = load_synthetic_as_labeled_records(samples_per_category=24, seed=42)
    outcome = train_and_evaluate(records, source="synthetic", version="1.0.0-test", seed=42)
    joblib_path, card_path = save_classifier_artifacts(outcome, tmp_path)
    model = JobClassifier(model_path=joblib_path, card_path=card_path)
    model.load()
    return model


@pytest.mark.parametrize(
    ("title", "description", "category"),
    [
        ("Leaking sink pipe", "Need a plumber to fix the bathroom tap and water drain.", "Plumbing"),
        ("AC not cooling", "Air conditioner needs gas refill and compressor service.", "AC repair and installation"),
        ("Circuit breaker tripping", "Electrical wiring sparks at the power socket.", "Electrical"),
    ],
)
def test_known_jobs(trained_classifier: JobClassifier, title: str, description: str, category: str) -> None:
    result = trained_classifier.classify(title, description)
    assert result.suggested_category == category
    assert result.confidence >= 0.35
    assert result.is_fallback is False


def test_unknown_vocabulary(trained_classifier: JobClassifier) -> None:
    result = trained_classifier.classify("qzxvbnm", "asdfghjkl")
    assert result.suggested_category == FALLBACK_CATEGORY
    assert result.confidence == 0.0
    assert result.is_fallback is True


@pytest.mark.parametrize(("confidence", "expected_fallback"), [(0.349, True), (0.35, False)])
def test_exact_confidence_boundary(
    trained_classifier: JobClassifier,
    confidence: float,
    expected_fallback: bool,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    assert trained_classifier.pipeline is not None
    estimator = trained_classifier.pipeline.named_steps["classifier"]
    n_classes = len(estimator.classes_)
    remainder = (1.0 - confidence) / (n_classes - 1)
    scores = np.full((1, n_classes), remainder)
    scores[0, 0] = confidence
    if hasattr(estimator, "predict_proba"):
        monkeypatch.setattr(estimator, "predict_proba", lambda _: scores)
    else:
        log_scores = np.log(np.clip(scores, 1e-9, 1.0))
        monkeypatch.setattr(estimator, "decision_function", lambda _: log_scores)
    result = trained_classifier.classify("plumbing", "leaking tap")
    assert result.is_fallback is expected_fallback
    assert (result.suggested_category == FALLBACK_CATEGORY) is expected_fallback


def test_missing_artifact_falls_back_to_keyword_rules(tmp_path: Path) -> None:
    model = JobClassifier(
        model_path=tmp_path / "missing.joblib",
        card_path=tmp_path / "missing.json",
    )
    model.load()
    assert model.pipeline is None
    assert model.model_card is None
    res = model.classify("Leaking pipe", "Need a plumber for faucet repair")
    assert res.suggested_category == "Plumbing"
    assert res.is_fallback is False


def test_sklearn_version_mismatch_refuses_load_with_log(
    tmp_path: Path,
    caplog: pytest.LogCaptureFixture,
) -> None:
    records = load_synthetic_as_labeled_records(samples_per_category=24, seed=42)
    outcome = train_and_evaluate(records, source="synthetic", version="1.0.0-test", seed=42)
    joblib_path, card_path = save_classifier_artifacts(outcome, tmp_path)

    payload = joblib.load(joblib_path)
    payload["sklearn_version"] = "0.0.0-mismatch"
    joblib.dump(payload, joblib_path)

    model = JobClassifier(model_path=joblib_path, card_path=card_path)
    with caplog.at_level(logging.ERROR):
        model.load()

    assert model.pipeline is None
    assert "Refusing to load classifier artifact built with scikit-learn 0.0.0-mismatch" in caplog.text
    assert model.classify("Breaker tripping", "Electrician needed for socket wiring").suggested_category == "Electrical"


def test_keyword_rules_cover_all_categories() -> None:
    res = classify_with_keywords("Unknown title", "zxcvbnm qwertypoi")
    assert res.suggested_category == FALLBACK_CATEGORY
    assert res.is_fallback is True


def test_generator_is_balanced_and_reproducible() -> None:
    first = generate_synthetic_jobs(4, seed=7)
    assert first == generate_synthetic_jobs(4, seed=7)
    assert len(first) == 4 * len(SERVICE_EXAMPLES)
    assert {job.category for job in first} == set(SERVICE_EXAMPLES)
