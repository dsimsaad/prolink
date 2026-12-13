"""Validated API contracts, model card schema, and internal training records."""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

NonEmptyText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
FiniteMoney = Annotated[float, Field(allow_inf_nan=False, ge=0.0, le=100_000_000.0)]
FiniteScore = Annotated[float, Field(allow_inf_nan=False, ge=0.0, le=1.0)]


class ClassifyRequest(BaseModel):
    """A job's user-supplied text; blank or oversized fields are rejected."""

    model_config = ConfigDict(extra="forbid")

    title: NonEmptyText = Field(max_length=200)
    description: NonEmptyText = Field(max_length=10_000)


class ClassifyResponse(BaseModel):
    """Top model probability and the category, or an explicit fallback."""

    suggested_category: str
    confidence: float = Field(ge=0.0, le=1.0)
    is_fallback: bool


class TrainingJob(BaseModel):
    """Normalized job text paired with the database's category name."""

    title: NonEmptyText
    description: NonEmptyText
    category: NonEmptyText


class SearchProfessionalCandidate(BaseModel):
    """Candidate professional document scored against a customer search query."""

    profile_id: NonEmptyText
    full_name: str = ""
    bio: str = ""
    category_names: list[str] = Field(default_factory=list)
    skill_tags: list[str] = Field(default_factory=list)
    area_names: list[str] = Field(default_factory=list)
    avg_rating: float = Field(default=0.0, ge=0.0, le=5.0)
    rating_count: int = Field(default=0, ge=0)
    years_experience: int = Field(default=0, ge=0)
    availability: str = "available"


class ProfessionalSearchRequest(BaseModel):
    """Natural-language customer search payload."""

    model_config = ConfigDict(extra="forbid")

    query: NonEmptyText = Field(max_length=200)
    candidates: list[SearchProfessionalCandidate] = Field(default_factory=list, max_length=500)


class ProfessionalSearchHit(BaseModel):
    """Single ranked professional match."""

    profile_id: str
    score: float
    matched_category: str | None = None


class ProfessionalSearchResponse(BaseModel):
    """Intelligent professional search results with optional classifier intent."""

    detected_intent: str | None = None
    intent_confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    hits: list[ProfessionalSearchHit] = Field(default_factory=list)


class LibraryVersions(BaseModel):
    """Pinned environment versions captured when training the model."""

    python: str
    scikit_learn: str
    numpy: str
    joblib: str
    pydantic: str


class ModelCardDataset(BaseModel):
    """Aggregate dataset provenance and split counts (no raw texts)."""

    source: Literal["synthetic", "survey", "pilot", "mixed"]
    synthetic: bool
    n_total: int = Field(ge=1)
    n_train: int = Field(ge=1)
    n_test: int = Field(ge=1)
    duplicates_removed: int = Field(ge=0)
    label_counts: dict[str, int]
    split: str
    random_state: int


class PerClassMetric(BaseModel):
    """Held-out test metrics for a single trade category."""

    label: str
    precision: float = Field(ge=0.0, le=1.0)
    recall: float = Field(ge=0.0, le=1.0)
    f1: float = Field(ge=0.0, le=1.0)
    support: int = Field(ge=0)


class BaselineResult(BaseModel):
    """Held-out comparison metrics for baseline and candidate models."""

    name: str
    accuracy: float = Field(ge=0.0, le=1.0)
    macro_f1: float = Field(ge=0.0, le=1.0)
    cv_macro_f1_mean: float | None = Field(default=None, ge=0.0, le=1.0)
    cv_macro_f1_std: float | None = Field(default=None, ge=0.0, le=1.0)


class ConfusionMatrixData(BaseModel):
    """Raw integer counts and row-normalized proportions."""

    labels: list[str]
    counts: list[list[int]]
    normalized: list[list[float]]


class TopFeatureTerm(BaseModel):
    """Single weighted n-gram term characterizing a class."""

    term: str
    weight: float


class ModelCardMetrics(BaseModel):
    """Aggregate held-out test metrics and 5-fold CV results."""

    accuracy: float = Field(ge=0.0, le=1.0)
    macro_precision: float = Field(ge=0.0, le=1.0)
    macro_recall: float = Field(ge=0.0, le=1.0)
    macro_f1: float = Field(ge=0.0, le=1.0)
    cv_macro_f1_mean: float = Field(ge=0.0, le=1.0)
    cv_macro_f1_std: float = Field(ge=0.0, le=1.0)
    per_class: list[PerClassMetric]


class ModelCard(BaseModel):
    """Validated model card served by GET /model-info."""

    model_name: str
    version: str
    trained_at: str
    library_versions: LibraryVersions
    dataset: ModelCardDataset
    metrics: ModelCardMetrics
    baselines: list[BaselineResult]
    confusion_matrix: ConfusionMatrixData
    top_features: dict[str, list[TopFeatureTerm]]
    grouped_split_macro_f1: float | None = Field(default=None, ge=0.0, le=1.0)
    limitations: list[str]
    warnings: list[str] = Field(default_factory=list)


class AnomalyJobInput(BaseModel):
    """Non-PII job record for unusual-activity detection."""

    model_config = ConfigDict(extra="forbid")

    id: NonEmptyText = Field(max_length=64)
    customer_id: NonEmptyText = Field(max_length=64)
    assigned_professional_id: str | None = Field(default=None, max_length=64)
    category_id: int = Field(ge=1)
    category_name: str | None = Field(default=None, max_length=120)
    area_id: int = Field(ge=1)
    budget_min: FiniteMoney | None = None
    budget_max: FiniteMoney | None = None
    urgency: Literal["normal", "urgent"] = "normal"
    status: NonEmptyText = Field(max_length=40)
    created_at: datetime
    dup_count_24h: int = Field(default=0, ge=0, le=10_000)


class AnomalyOfferInput(BaseModel):
    """Non-PII offer record for unusual-activity detection."""

    model_config = ConfigDict(extra="forbid")

    id: NonEmptyText = Field(max_length=64)
    job_id: NonEmptyText = Field(max_length=64)
    professional_id: NonEmptyText = Field(max_length=64)
    category_id: int | None = Field(default=None, ge=1)
    category_name: str | None = Field(default=None, max_length=120)
    price: FiniteMoney
    inspection_fee: FiniteMoney = 0.0
    eta_minutes: int | None = Field(default=None, gt=0, le=100_000)
    status: NonEmptyText = Field(default="pending", max_length=40)
    created_at: datetime


class AnomalyScanRequest(BaseModel):
    """Bulk anomaly scan payload (enforces <= 5,000 combined rows in endpoint)."""

    model_config = ConfigDict(extra="forbid")

    source: Literal["live", "synthetic", "pilot", "mixed"] = "live"
    jobs: list[AnomalyJobInput] = Field(default_factory=list)
    offers: list[AnomalyOfferInput] = Field(default_factory=list)


class AnomalyFlagItem(BaseModel):
    """Single explainable unusual-activity signal."""

    entity_type: Literal["job", "offer", "user"]
    entity_id: str
    rule: str
    score: FiniteScore
    reasons: list[str]
    evidence: dict[str, float | int]


class AnomalyScanSummary(BaseModel):
    """Aggregate counts and threshold metadata for an anomaly scan."""

    jobs_scored: int = Field(ge=0)
    offers_scored: int = Field(ge=0)
    total_flags: int = Field(ge=0)
    counts_by_rule: dict[str, int]
    iforest_ran: bool
    thresholds: dict[str, float | int]


class AnomalyProvenance(BaseModel):
    """Provenance record for an anomaly scan run."""

    source: Literal["live", "synthetic", "pilot", "mixed"]
    jobs_count: int = Field(ge=0)
    offers_count: int = Field(ge=0)
    scanned_at: str


class AnomalyScanResponse(BaseModel):
    """Response returned by POST /anomaly/scan."""

    flags: list[AnomalyFlagItem]
    summary: AnomalyScanSummary
    provenance: AnomalyProvenance


FiniteNonNegative = Annotated[float, Field(allow_inf_nan=False, ge=0.0, le=1_000_000_000.0)]
FiniteRate = Annotated[float, Field(allow_inf_nan=False, ge=0.0, le=1.0)]


class AreaFeatureInput(BaseModel):
    """Non-PII aggregated marketplace features for one service area."""

    model_config = ConfigDict(extra="forbid")

    area_id: int = Field(ge=1)
    area_name: NonEmptyText = Field(max_length=120)
    job_count: int = Field(ge=0, le=1_000_000)
    jobs_per_week: FiniteNonNegative
    offers_per_job: FiniteNonNegative
    completion_rate: FiniteRate
    median_hours_to_first_offer: FiniteNonNegative | None = None
    active_pros: int = Field(ge=0, le=1_000_000)
    supply_to_demand_ratio: FiniteNonNegative
    median_budget: FiniteNonNegative | None = None


class SegmentsRecomputeRequest(BaseModel):
    """Payload accepted by POST /segments/recompute (max 200 areas enforced in endpoint)."""

    model_config = ConfigDict(extra="forbid")

    source: Literal["live", "synthetic", "pilot", "mixed"] = "live"
    window_days: int = Field(default=90, ge=7, le=365)
    areas: list[AreaFeatureInput]


class ElbowPoint(BaseModel):
    """Inertia and silhouette score for a candidate k."""

    k: int = Field(ge=2)
    inertia: float
    silhouette: float


class SegmentClusterSummary(BaseModel):
    """Summary statistics, deterministic name, and suggested focus for one cluster."""

    cluster_id: int = Field(ge=0)
    label: str
    suggested_focus: str
    area_count: int = Field(ge=1)
    mean_jobs_per_week: float
    mean_offers_per_job: float
    mean_completion_rate: float
    mean_supply_to_demand_ratio: float
    mean_median_budget: float | None = None


class AreaSegmentAssignment(BaseModel):
    """Assigned market segment and raw metrics for one area."""

    area_id: int
    area_name: str
    cluster_id: int | None = None
    segment_label: str
    suggested_focus: str
    insufficient_data: bool
    job_count: int
    jobs_per_week: float
    offers_per_job: float
    completion_rate: float
    median_hours_to_first_offer: float | None = None
    active_pros: int
    supply_to_demand_ratio: float
    median_budget: float | None = None


class SegmentsProvenance(BaseModel):
    """Provenance metadata for an area segmentation run."""

    source: Literal["live", "synthetic", "pilot", "mixed"]
    synthetic: bool
    window_days: int
    areas_total: int
    areas_clustered: int
    areas_insufficient_data: int
    computed_at: str
    random_state: int
    scikit_learn_version: str


class AreaSegmentsResponse(BaseModel):
    """Full area segmentation snapshot returned by POST /segments/recompute and GET /segments."""

    k: int = Field(ge=2)
    silhouette_score: float
    stability_ari: float
    stability_warning: str | None = None
    agglomerative_ari: float
    elbow: list[ElbowPoint]
    clusters: list[SegmentClusterSummary]
    areas: list[AreaSegmentAssignment]
    provenance: SegmentsProvenance
