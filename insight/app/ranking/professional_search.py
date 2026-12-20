"""TF-IDF cosine similarity and ML intent ranking for professional discovery."""

from __future__ import annotations

from typing import TYPE_CHECKING
import unicodedata

from app.schemas import (
    ProfessionalSearchHit,
    ProfessionalSearchResponse,
    SearchProfessionalCandidate,
)

if TYPE_CHECKING:
    from app.classifier import JobClassifier

QUERY_SYNONYMS: dict[str, list[str]] = {
    "plumber": ["plumbing", "pipe", "leak", "drain", "faucet", "tap", "geyser", "sink"],
    "plumbing": ["plumber", "pipe", "leak", "drain", "water", "sink"],
    "electrician": ["electrical", "wiring", "breaker", "switch", "ups", "generator", "socket"],
    "electrical": ["electrician", "wiring", "lights", "fan", "circuit"],
    "painter": ["painting", "paint", "wall", "distemper", "polish", "whitewash"],
    "painting": ["painter", "paint", "interior", "exterior", "wall"],
    "carpenter": ["carpentry", "wood", "door", "cabinet", "furniture", "lock", "hinge"],
    "carpentry": ["carpenter", "woodwork", "furniture", "door"],
    "ac": ["ac repair and installation", "air conditioner", "hvac", "cooling", "compressor", "gas"],
    "hvac": ["ac repair and installation", "air conditioner", "cooling"],
    "mason": ["masonry", "tile", "marble", "cement", "brick", "plaster", "grout"],
    "masonry": ["mason", "tiles", "construction", "cement"],
    "cleaner": ["home cleaning", "cleaning", "deep clean", "sofa", "carpet", "kitchen"],
    "maid": ["home cleaning", "cleaning"],
    "cleaning": ["cleaner", "deep clean", "sanitization"],
    "appliance": ["appliance repair", "fridge", "refrigerator", "washing machine", "microwave", "oven"],
    "fridge": ["appliance repair", "refrigerator", "freezer"],
    "washer": ["appliance repair", "washing machine"],
    "pest": ["pest control", "termite", "cockroach", "fumigation"],
}


def _fast_preprocess(text: str) -> str:
    """Fast-path equivalent of TfidfVectorizer(lowercase=True, strip_accents='unicode')."""
    if text.isascii():
        return text
    normalized = unicodedata.normalize("NFKD", text)
    if normalized == text:
        return text
    return "".join(ch for ch in normalized if not unicodedata.combining(ch))


def expand_query_with_synonyms(query: str, detected_intent: str | None) -> str:
    """Expand customer search phrases with domain terms and detected ML trade intent."""
    tokens = [tok.strip().lower() for tok in query.split() if tok.strip()]
    expansions: list[str] = [query]
    for tok in tokens:
        if tok in QUERY_SYNONYMS:
            expansions.extend(QUERY_SYNONYMS[tok])
        if len(tok) >= 4:
            for key, syns in QUERY_SYNONYMS.items():
                if key.startswith(tok) or tok.startswith(key):
                    expansions.append(key)
                    expansions.extend(syns[:4])
    if detected_intent:
        expansions.append(detected_intent)
    return " ".join(expansions)


def rank_professionals(
    query: str,
    candidates: list[SearchProfessionalCandidate],
    classifier: JobClassifier | None = None,
) -> ProfessionalSearchResponse:
    """Rank approved professionals using TF-IDF cosine similarity + intent + quality signals."""
    clean_query = query.strip()
    if not clean_query or not candidates:
        return ProfessionalSearchResponse(
            detected_intent=None,
            intent_confidence=0.0,
            hits=[],
        )

    from sklearn.feature_extraction.text import TfidfVectorizer

    detected_intent: str | None = None
    intent_confidence = 0.0
    if classifier is not None:
        classification = classifier.classify(clean_query, clean_query)
        intent_confidence = float(classification.confidence)
        if not classification.is_fallback:
            detected_intent = classification.suggested_category

    expanded_query = expand_query_with_synonyms(clean_query, detected_intent).lower()

    documents_lower: list[str] = []
    for c in candidates:
        cats_weighted = " ".join(c.category_names * 3)
        tags_weighted = " ".join(c.skill_tags * 2)
        doc = " ".join([
            c.full_name,
            cats_weighted,
            tags_weighted,
            c.bio,
            " ".join(c.area_names),
        ]).strip()
        documents_lower.append((doc if doc else c.full_name).lower())

    vectorizer = TfidfVectorizer(
        lowercase=False,
        preprocessor=_fast_preprocess,
        ngram_range=(1, 2),
        sublinear_tf=True,
    )
    matrix = vectorizer.fit_transform([expanded_query, *documents_lower])
    # Rows are already L2-normalized by TfidfVectorizer (norm="l2"), so dot product == cosine similarity.
    similarities = (matrix[1:] @ matrix[0].T).toarray().ravel()

    query_tokens = [t.lower() for t in clean_query.split() if len(t) >= 2]
    query_token_denom = max(1, len(query_tokens))
    intent_lower = (detected_intent or "").lower()

    hits: list[ProfessionalSearchHit] = []
    for idx, c in enumerate(candidates):
        sim = float(similarities[idx]) if idx < len(similarities) else 0.0
        haystack = documents_lower[idx]

        token_hits = sum(1 for tok in query_tokens if tok in haystack)
        category_match = (
            next((cat for cat in c.category_names if intent_lower in cat.lower()), None)
            if intent_lower
            else None
        )
        intent_bonus = 0.35 if category_match is not None else 0.0

        # Require meaningful textual/semantic/intent overlap so unrelated trades stay hidden
        if sim < 0.04 and token_hits == 0 and category_match is None:
            continue

        rating_norm = min(1.0, max(0.0, (c.avg_rating or 3.5) / 5.0))
        exp_norm = min(1.0, max(0.0, c.years_experience / 15.0))
        avail_bonus = 0.08 if c.availability == "available" else 0.0

        composite = (
            sim * 2.2
            + (token_hits / query_token_denom) * 0.45
            + intent_bonus
            + rating_norm * 0.25
            + exp_norm * 0.1
            + avail_bonus
        )

        hits.append(
            ProfessionalSearchHit(
                profile_id=c.profile_id,
                score=round(composite, 4),
                matched_category=category_match or (c.category_names[0] if c.category_names else None),
            )
        )

    hits.sort(key=lambda h: h.score, reverse=True)
    return ProfessionalSearchResponse(
        detected_intent=detected_intent,
        intent_confidence=round(intent_confidence, 4),
        hits=hits,
    )
