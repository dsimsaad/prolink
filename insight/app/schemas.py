"""Validated API contracts and internal training records."""

from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

NonEmptyText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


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
