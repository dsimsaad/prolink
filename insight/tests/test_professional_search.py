"""Tests for intelligent TF-IDF professional ranking."""

from app.ranking.professional_search import rank_professionals
from app.schemas import SearchProfessionalCandidate


def test_rank_professionals_matches_synonym_and_natural_language() -> None:
    candidates = [
        SearchProfessionalCandidate(
            profile_id="pro-1",
            full_name="Usman Tariq",
            bio="10 years handling pipe leaks, bathroom fittings, and geyser repairs.",
            category_names=["Plumbing"],
            skill_tags=["pipe fitting", "leak repair"],
            area_names=["DHA", "Gulberg"],
            avg_rating=4.9,
            rating_count=24,
            years_experience=10,
            availability="available",
        ),
        SearchProfessionalCandidate(
            profile_id="pro-2",
            full_name="Bilal Ahmad",
            bio="Licensed residential wiring and UPS installation specialist.",
            category_names=["Electrical"],
            skill_tags=["wiring", "breaker panel"],
            area_names=["Model Town"],
            avg_rating=4.8,
            rating_count=15,
            years_experience=7,
            availability="available",
        ),
    ]

    result = rank_professionals("plumber for kitchen pipe", candidates)
    assert len(result.hits) == 1
    assert result.hits[0].profile_id == "pro-1"
