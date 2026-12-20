"""Deterministic keyword-rule baseline and classifier fallback."""

from __future__ import annotations

import re

from app.schemas import ClassifyResponse

FALLBACK_CATEGORY = "General / Uncategorized"
CONFIDENCE_THRESHOLD = 0.35

CATEGORY_KEYWORDS: dict[str, tuple[str, ...]] = {
    "Plumbing": (
        "plumb",
        "plumber",
        "pipe",
        "faucet",
        "tap",
        "sink",
        "drain",
        "toilet",
        "cistern",
        "shower",
        "geyser",
        "valve",
        "water tank",
        "water pressure",
        "sewer",
        "leakage",
    ),
    "Electrical": (
        "electric",
        "electrician",
        "wiring",
        "wire",
        "breaker",
        "circuit",
        "socket",
        "switch",
        "ups",
        "inverter",
        "ceiling fan",
        "voltage",
        "fuse",
        "chandelier",
        "generator",
        "earthing",
    ),
    "Painting": (
        "paint",
        "painter",
        "primer",
        "emulsion",
        "roller",
        "wall finish",
        "whitewash",
        "distemper",
        "varnish",
        "exterior coat",
        "ceiling coat",
        "enamel",
        "putty",
    ),
    "Carpentry": (
        "carpent",
        "carpenter",
        "wood",
        "wooden",
        "timber",
        "wardrobe",
        "cabinet",
        "cupboard",
        "hinge",
        "door frame",
        "furniture",
        "shelf",
        "shelves",
        "table",
        "drawer",
        "plywood",
    ),
    "AC repair and installation": (
        "air condition",
        "air conditioner",
        "hvac",
        "ac ",
        " ac",
        "split ac",
        "inverter ac",
        "refrigerant",
        "gas refill",
        "compressor",
        "condenser",
        "evaporator",
        "copper pip",
        "cooling coil",
    ),
    "Masonry": (
        "mason",
        "masonry",
        "brick",
        "brickwork",
        "cement",
        "mortar",
        "concrete",
        "plaster",
        "tile",
        "tiles",
        "grout",
        "marble",
        "terrazzo",
        "stair",
        "boundary wall",
    ),
    "Home cleaning": (
        "clean",
        "cleaner",
        "deep clean",
        "sanitize",
        "sanitiz",
        "mop",
        "scrub",
        "vacuum",
        "sofa",
        "carpet",
        "upholstery",
        "steam",
        "grease",
        "dust",
        "housekeeping",
    ),
    "Appliance repair": (
        "appliance",
        "washing machine",
        "washer",
        "dryer",
        "refrigerator",
        "fridge",
        "freezer",
        "microwave",
        "oven",
        "dishwasher",
        "control board",
        "heating element",
        "thermostat",
        "dispenser",
    ),
}


_NON_ALNUM_RE = re.compile(r"[^a-z0-9]+")


def classify_with_keywords(title: str, description: str) -> ClassifyResponse:
    """Classify job text using weighted keyword matches across the 8 service trades."""
    combined = f" {_NON_ALNUM_RE.sub(' ', f'{title} {description}'.lower()).strip()} "
    if not combined.strip():
        return ClassifyResponse(
            suggested_category=FALLBACK_CATEGORY,
            confidence=0.0,
            is_fallback=True,
        )

    scores: dict[str, int] = {}
    for category, keywords in CATEGORY_KEYWORDS.items():
        hits = sum(1 for kw in keywords if kw in combined)
        if hits > 0:
            scores[category] = hits

    if not scores:
        return ClassifyResponse(
            suggested_category=FALLBACK_CATEGORY,
            confidence=0.0,
            is_fallback=True,
        )

    best_category = max(scores, key=lambda cat: scores[cat])
    best_hits = scores[best_category]
    total_hits = sum(scores.values())
    confidence = round(min(0.95, 0.35 + 0.15 * best_hits * (best_hits / max(1, total_hits))), 4)
    is_fallback = confidence < CONFIDENCE_THRESHOLD
    return ClassifyResponse(
        suggested_category=FALLBACK_CATEGORY if is_fallback else best_category,
        confidence=confidence,
        is_fallback=is_fallback,
    )
