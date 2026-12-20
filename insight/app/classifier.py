"""Stateless job classifier loading pre-trained joblib artifacts with keyword fallback."""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import TYPE_CHECKING, Any

from app.keyword_rules import (
    CONFIDENCE_THRESHOLD,
    FALLBACK_CATEGORY,
    classify_with_keywords,
)
from app.schemas import ClassifyResponse, ModelCard

if TYPE_CHECKING:
    from sklearn.pipeline import Pipeline

LOGGER = logging.getLogger(__name__)
MODELS_DIR = Path(__file__).resolve().parents[1] / "models"
DEFAULT_MODEL_PATH = MODELS_DIR / "classifier.joblib"
DEFAULT_CARD_PATH = MODELS_DIR / "model_card.json"
SUPPORTED_ARTIFACT_VERSION = 2


class JobClassifier:
    """Load pre-trained classifier artifacts once at startup; fall back to keyword rules."""

    def __init__(
        self,
        model_path: Path = DEFAULT_MODEL_PATH,
        card_path: Path = DEFAULT_CARD_PATH,
    ) -> None:
        self.model_path = model_path
        self.card_path = card_path
        self.pipeline: Pipeline | None = None
        self.model_card: ModelCard | None = None
        self._tfidf: Any = None
        self._estimator: Any = None
        self._has_predict_proba: bool = False
        self._np: Any = None

    def load(self) -> None:
        """Load classifier.joblib and model_card.json if compatible with installed scikit-learn."""
        if self.pipeline is not None and self.model_card is not None:
            return

        self._load_card()
        self._load_pipeline()

    def _load_card(self) -> None:
        if not self.card_path.is_file():
            self.model_card = None
            return
        try:
            raw = json.loads(self.card_path.read_text(encoding="utf-8"))
            self.model_card = ModelCard.model_validate(raw)
        except Exception as exc:
            LOGGER.warning("Model card could not be validated (%s).", type(exc).__name__)
            self.model_card = None

    def _load_pipeline(self) -> None:
        if not self.model_path.is_file():
            LOGGER.warning("Classifier artifact missing at %s; using keyword-rule fallback.", self.model_path)
            self.pipeline = None
            return

        import joblib
        import sklearn
        from sklearn.pipeline import Pipeline
        from sklearn.utils.validation import check_is_fitted

        try:
            artifact: Any = joblib.load(self.model_path)
            if not isinstance(artifact, dict):
                raise ValueError("Model artifact must be a metadata dictionary.")

            artifact_version = artifact.get("artifact_version")
            if artifact_version != SUPPORTED_ARTIFACT_VERSION:
                raise ValueError(f"Unsupported artifact version: {artifact_version}")

            artifact_sklearn = artifact.get("sklearn_version")
            if artifact_sklearn != sklearn.__version__:
                LOGGER.error(
                    "Refusing to load classifier artifact built with scikit-learn %s (runtime is %s). Using keyword fallback.",
                    artifact_sklearn,
                    sklearn.__version__,
                )
                self.pipeline = None
                return

            pipeline = artifact.get("pipeline")
            if not isinstance(pipeline, Pipeline):
                raise ValueError("Model artifact does not contain an sklearn Pipeline.")

            check_is_fitted(pipeline.named_steps["tfidf"])
            check_is_fitted(pipeline.named_steps["classifier"])
            pipeline.predict(["model readiness check"])

            import numpy as np

            self.pipeline = pipeline
            self._tfidf = pipeline.named_steps["tfidf"]
            self._estimator = pipeline.named_steps["classifier"]
            self._has_predict_proba = hasattr(self._estimator, "predict_proba")
            self._np = np
            LOGGER.info("Loaded classifier artifact (%s).", artifact.get("model_name", "unknown"))
        except Exception as exc:
            LOGGER.warning(
                "Classifier artifact could not be loaded (%s); falling back to keyword rules.",
                type(exc).__name__,
            )
            self.pipeline = None
            self._tfidf = None
            self._estimator = None
            self._has_predict_proba = False

    def classify(self, title: str, description: str) -> ClassifyResponse:
        """Predict job category, abstaining below 0.35 or falling back to keyword rules."""
        if self.pipeline is None or self._tfidf is None or self._estimator is None:
            return classify_with_keywords(title, description)

        np = self._np
        text = f"{title} {description}"
        features = self._tfidf.transform([text])
        if features.nnz == 0:
            return ClassifyResponse(
                suggested_category=FALLBACK_CATEGORY,
                confidence=0.0,
                is_fallback=True,
            )

        estimator = self._estimator
        if self._has_predict_proba:
            probabilities = estimator.predict_proba(features)[0]
        else:
            scores = np.asarray(estimator.decision_function(features)[0], dtype=float)
            shifted = scores - np.max(scores)
            exp_scores = np.exp(shifted)
            probabilities = exp_scores / np.sum(exp_scores)

        index = int(np.argmax(probabilities))
        confidence = round(float(probabilities[index]), 4)
        is_fallback = confidence < CONFIDENCE_THRESHOLD
        category = str(estimator.classes_[index])
        return ClassifyResponse(
            suggested_category=FALLBACK_CATEGORY if is_fallback else category,
            confidence=confidence,
            is_fallback=is_fallback,
        )
