"""Environment configuration helpers for the stateless Insight service."""

from __future__ import annotations

import os
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[2]


def load_environment(root: Path = ROOT_DIR) -> None:
    """Load .env, then .env.local; process environment always takes priority."""
    try:
        from dotenv import dotenv_values
    except ImportError:
        return
    values = {
        **dotenv_values(root / ".env"),
        **dotenv_values(root / ".env.local"),
    }
    for name, value in values.items():
        if value is not None:
            os.environ.setdefault(name, value)


def get_insight_api_key() -> str:
    """Return the configured service-to-service API key, or empty string if unset."""
    return os.getenv("INSIGHT_API_KEY", "").strip()


def is_iforest_enabled() -> bool:
    """Return whether optional Isolation Forest scoring is enabled."""
    return os.getenv("ENABLE_IFOREST", "").strip().lower() in {"1", "true", "yes", "on"}
