# ProLink Insight API Contract (`insight/`)

This document defines the HTTP contract for the stateless Python FastAPI Insight service (`insight/main.py`). The service has no database access and holds only its loaded model artifacts and the latest in-memory segment summary.

---

## 1. Security, Limits, Compression & Privacy

### Service-to-Service Authentication (`X-Insight-Key`)
Bulk computation endpoints (`POST /anomaly/scan` and `POST /segments/recompute`) accept internal datasets only from the C# API (`ProLink.Api`):
- **Header**: `X-Insight-Key: <INSIGHT_API_KEY>`
- **Comparison**: Constant-time comparison (`hmac.compare_digest`) against the `INSIGHT_API_KEY` environment variable.
- **Public Endpoints**: `GET /health`, `GET /model-info`, and `GET /segments` expose only aggregate, non-sensitive metadata and stay open without `X-Insight-Key`. `POST /classify`, `POST /search-professionals`, and `POST /match` keep their existing contracts.

| Condition | HTTP Status | Error Code |
| :--- | :---: | :--- |
| `INSIGHT_API_KEY` environment variable is unset or empty | `503 Service Unavailable` | `not_configured` |
| Missing or mismatched `X-Insight-Key` header | `401 Unauthorized` | `unauthorized` |
| Request body exceeds `2 MB` or row limit (`5,000` for anomalies, `200` for segments) | `413 Content Too Large` | `payload_too_large` |
| Missing model card or segments snapshot on `GET` endpoints | `404 Not Found` | `model_card_not_found` / `segments_not_found` |

### Privacy Guarantees
- `POST /anomaly/scan` and `POST /segments/recompute` **never** accept or return names, emails, phone numbers, street addresses, chat messages, or job titles/descriptions.
- Only opaque UUIDs, catalog IDs/labels (`category_id`, `category_name`, `area_id`, `area_name`), enums (`urgency`, `status`), timestamps, and numeric metrics/counts are accepted.
- Neither the Python service nor the C# API logs request payloads.

### Compression
- Responses >= `500` bytes are compressed with `GZipMiddleware`.

---

## 2. Health & Classifier Endpoints

### `GET /health`
Answers immediately on the event loop without waiting for model loading.
- **Caller**: Public / Render health check.
- **Response `200 OK`**:
  ```json
  {
    "status": "ok",
    "service": "insight"
  }
  ```

### `GET /model-info`
Returns the validated `ModelCard` JSON (`insight/models/model_card.json`) loaded at startup. Contains aggregate metrics, baselines, confusion matrix, top TF-IDF terms, and limitations — zero raw training texts.
- **Caller**: Public / Next.js Admin Insights Model tab (`GET /admin/insights/model` Server Component).
- **Response `200 OK`**:
  ```json
  {
    "model_name": "LinearSVC",
    "version": "1.0.0",
    "trained_at": "2026-12-13T06:30:00Z",
    "library_versions": {
      "python": "3.13.7",
      "scikit_learn": "1.7.2",
      "numpy": "2.3.5",
      "joblib": "1.5.2",
      "pydantic": "2.12.5"
    },
    "dataset": {
      "source": "synthetic",
      "synthetic": true,
      "n_total": 800,
      "n_train": 640,
      "n_test": 160,
      "duplicates_removed": 0,
      "label_counts": {
        "Plumbing": 100
      },
      "split": "stratified_80_20",
      "random_state": 42
    },
    "metrics": {
      "accuracy": 0.99,
      "macro_precision": 0.99,
      "macro_recall": 0.99,
      "macro_f1": 0.99,
      "cv_macro_f1_mean": 0.98,
      "cv_macro_f1_std": 0.01,
      "per_class": [
        {
          "label": "Plumbing",
          "precision": 1.0,
          "recall": 1.0,
          "f1": 1.0,
          "support": 20
        }
      ]
    },
    "baselines": [
      { "name": "majority_class", "accuracy": 0.125, "macro_f1": 0.028 },
      { "name": "keyword_rules", "accuracy": 0.85, "macro_f1": 0.84 }
    ],
    "confusion_matrix": {
      "labels": ["Plumbing"],
      "counts": [[20]],
      "normalized": [[1.0]]
    },
    "top_features": {
      "Plumbing": [{ "term": "faucet", "weight": 1.42 }]
    },
    "grouped_split_macro_f1": 0.88,
    "limitations": [
      "Trained on synthetic template-generated data rather than real marketplace postings."
    ],
    "warnings": []
  }
  ```
- **Error Codes**: `404` (`model_card_not_found`) when `model_card.json` has not been generated yet.

### `POST /classify`
Classifies a job title and description into one of the 8 ProLink categories or returns `"General / Uncategorized"` when confidence is below `0.35`. Falls back to deterministic keyword rules if the joblib pipeline fails to load.
- **Caller**: C# API (`POST /jobs/suggest-category`).
- **Request Body**:
  ```json
  {
    "title": "Leaking kitchen tap",
    "description": "The faucet drips continuously under the sink."
  }
  ```
- **Response `200 OK`**:
  ```json
  {
    "suggested_category": "Plumbing",
    "confidence": 0.87,
    "is_fallback": false
  }
  ```
- **Error Codes**: `422` (Pydantic validation failure on blank/oversized/extra fields).

### `POST /search-professionals`
Ranks candidate professionals against a natural-language query using per-request TF-IDF cosine similarity, domain synonym expansion, and classifier intent bonus.
- **Caller**: Next.js API route (`/api/professionals/search`).
- **Request Body**: `{ "query": string (<=200), "candidates": SearchProfessionalCandidate[] (<=500) }`
- **Response `200 OK`**: `{ "detected_intent": string | null, "intent_confidence": float, "hits": [{ "profile_id": string, "score": float, "matched_category": string | null }] }`

### `POST /match`
Existing category filter + rating/distance scorer.
- **Request Body**: `{ "category": string, "professionals": [{ "name": string, "category": string, "rating": float, "distance_km": float }] }`
- **Response `200 OK`**: `{ "job_category": string, "matches": [{ "name": string, "rating": float, "distance_km": float, "match_score": float }] }`

---

## 3. Anomaly Signals Endpoint

### `POST /anomaly/scan`
Runs deterministic rules, robust statistical detectors (modified z-score via median/MAD + IQR fences on log budgets and offer prices, rolling 10-minute velocity windows, precomputed 24-hour duplicate count, user cancellation/dispute rates), and optional Isolation Forest (`ENABLE_IFOREST=true` and `>= 200` rows) to emit explainable review flags. Stateless; logs no payloads.
- **Caller**: C# API (`POST /admin/anomalies/scan`) only.
- **Headers**:
  - `X-Insight-Key` (required, constant-time verified against `INSIGHT_API_KEY`).
- **Payload Limits**:
  - Maximum HTTP body size: `2 MB` (`2,097,152` bytes).
  - Maximum total rows (`len(jobs) + len(offers)`): `5,000`.
- **Exact Fields Accepted (Zero PII)**:
  - Top level: `source` (`"live" | "synthetic" | "pilot" | "mixed"`, default `"live"`), `jobs` (`list`), `offers` (`list`).
  - Each `jobs[]` item: `id` (`uuid`/str), `customer_id` (`uuid`/str), `assigned_professional_id` (`uuid | null`), `category_id` (`int`), `category_name` (`str | null`), `area_id` (`int`), `budget_min` (`float >= 0 | null`), `budget_max` (`float >= 0 | null`), `urgency` (`"normal" | "urgent"`), `status` (`str`), `created_at` (`ISO-8601 datetime`), `dup_count_24h` (`int >= 0`).
  - Each `offers[]` item: `id` (`uuid`/str), `job_id` (`uuid`/str), `professional_id` (`uuid`/str), `category_id` (`int | null`), `category_name` (`str | null`), `price` (`float >= 0`), `inspection_fee` (`float >= 0`), `eta_minutes` (`int > 0 | null`), `status` (`str`), `created_at` (`ISO-8601 datetime`).
- **Request Body**:
  ```json
  {
    "source": "live",
    "jobs": [
      {
        "id": "aaaaaaaa-0000-4000-8000-000000000001",
        "customer_id": "11111111-1111-1111-1111-111111111111",
        "assigned_professional_id": null,
        "category_id": 1,
        "category_name": "Plumbing",
        "area_id": 2,
        "budget_min": 50000,
        "budget_max": 60000,
        "urgency": "normal",
        "status": "Open",
        "created_at": "2026-12-13T05:00:00Z",
        "dup_count_24h": 1
      }
    ],
    "offers": [
      {
        "id": "bbbbbbbb-0000-4000-8000-000000000001",
        "job_id": "aaaaaaaa-0000-4000-8000-000000000001",
        "professional_id": "33333333-3333-3333-3333-333333333333",
        "category_id": 1,
        "category_name": "Plumbing",
        "price": 1200,
        "inspection_fee": 0,
        "eta_minutes": 45,
        "status": "pending",
        "created_at": "2026-12-13T05:10:00Z"
      }
    ]
  }
  ```
- **Response `200 OK`**:
  ```json
  {
    "flags": [
      {
        "entity_type": "job",
        "entity_id": "aaaaaaaa-0000-4000-8000-000000000001",
        "rule": "job_budget_outlier",
        "score": 0.912,
        "reasons": [
          "Budget midpoint (55,000) is 12.2 times the median for Plumbing (4,500)."
        ],
        "evidence": {
          "budget_midpoint": 55000.0,
          "category_median": 4500.0,
          "ratio_to_median": 12.22,
          "modified_z": 4.81,
          "iqr_upper_fence_pkr": 11500.0,
          "sample_size": 24,
          "scope": "category"
        }
      }
    ],
    "summary": {
      "jobs_scored": 1,
      "offers_scored": 1,
      "total_flags": 1,
      "counts_by_rule": {
        "job_budget_outlier": 1
      },
      "iforest_ran": false,
      "thresholds": {
        "min_category_jobs": 8,
        "modified_z_threshold": 3.5,
        "iqr_multiplier": 1.5
      }
    },
    "provenance": {
      "source": "live",
      "jobs_count": 1,
      "offers_count": 1,
      "scanned_at": "2026-12-13T06:00:00Z"
    }
  }
  ```
- **Error Codes**:
  - `401` (`unauthorized`): Missing or wrong `X-Insight-Key`.
  - `413` (`payload_too_large`): Body > `2 MB` or `len(jobs) + len(offers) > 5,000`.
  - `422`: Invalid numeric values (NaN/Inf/negative) or malformed fields.
  - `503` (`not_configured`): `INSIGHT_API_KEY` is not set.

---

## 4. Area Segmentation Endpoints

### `POST /segments/recompute`
Computes K-Means market segments over aggregated area metrics (excluding areas with fewer than `5` jobs as `"Insufficient data"`), selects `k` in `2..6` by silhouette score, runs 30-subsample ARI stability and AgglomerativeClustering sanity check, names clusters deterministically from centroid z-scores, and stores the latest result in memory.
- **Caller**: C# API (`POST /admin/segments/recompute`) only.
- **Headers**:
  - `X-Insight-Key` (required, constant-time verified against `INSIGHT_API_KEY`).
- **Payload Limits**:
  - Maximum HTTP body size: `2 MB`.
  - Maximum area rows: `200`.
- **Exact Fields Accepted (Zero PII)**:
  - `source`: `"live" | "synthetic" | "pilot" | "mixed"` (default `"live"`)
  - `window_days`: `int` (`7..365`, default `90`)
  - `areas[]`: `area_id` (`int`), `area_name` (`str`), `job_count` (`int >= 0`), `jobs_per_week` (`float >= 0`), `offers_per_job` (`float >= 0`), `completion_rate` (`float 0..1`), `median_hours_to_first_offer` (`float >= 0 | null`), `active_pros` (`int >= 0`), `supply_to_demand_ratio` (`float >= 0`), `median_budget` (`float >= 0 | null`).
- **Request Body**:
  ```json
  {
    "source": "live",
    "window_days": 90,
    "areas": [
      {
        "area_id": 1,
        "area_name": "DHA Phase 5",
        "job_count": 42,
        "jobs_per_week": 3.27,
        "offers_per_job": 2.1,
        "completion_rate": 0.74,
        "median_hours_to_first_offer": 1.8,
        "active_pros": 6,
        "supply_to_demand_ratio": 0.14,
        "median_budget": 4500
      }
    ]
  }
  ```
- **Response `200 OK`**:
  ```json
  {
    "k": 3,
    "silhouette_score": 0.54,
    "stability_ari": 0.84,
    "stability_warning": null,
    "agglomerative_ari": 0.81,
    "elbow": [
      { "k": 2, "inertia": 64.2, "silhouette": 0.48 },
      { "k": 3, "inertia": 38.1, "silhouette": 0.54 }
    ],
    "clusters": [
      {
        "cluster_id": 0,
        "label": "High demand and low supply",
        "suggested_focus": "Recruit more professionals",
        "area_count": 5,
        "mean_jobs_per_week": 4.2,
        "mean_offers_per_job": 1.4,
        "mean_completion_rate": 0.61,
        "mean_supply_to_demand_ratio": 0.18,
        "mean_median_budget": 4800.0
      }
    ],
    "areas": [
      {
        "area_id": 1,
        "area_name": "DHA Phase 5",
        "cluster_id": 0,
        "segment_label": "High demand and low supply",
        "suggested_focus": "Recruit more professionals",
        "insufficient_data": false,
        "job_count": 42,
        "jobs_per_week": 3.27,
        "offers_per_job": 2.1,
        "completion_rate": 0.74,
        "median_hours_to_first_offer": 1.8,
        "active_pros": 6,
        "supply_to_demand_ratio": 0.14,
        "median_budget": 4500.0
      }
    ],
    "provenance": {
      "source": "live",
      "synthetic": false,
      "window_days": 90,
      "areas_total": 12,
      "areas_clustered": 10,
      "areas_insufficient_data": 2,
      "computed_at": "2026-12-13T06:00:00Z",
      "random_state": 42,
      "scikit_learn_version": "1.7.2"
    }
  }
  ```
- **Error Codes**: `401` (`unauthorized`), `413` (`payload_too_large`), `422` (insufficient clusterable areas `< 3` or invalid inputs), `503` (`not_configured`).

### `GET /segments`
Returns the latest area segmentation result held in memory or loaded from `insight/models/area_segments.json`.
- **Caller**: Public (aggregate non-sensitive area summary).
- **Response `200 OK`**: Same shape as `POST /segments/recompute`.
- **Error Codes**: `404` (`segments_not_found`) if no segmentation result exists in memory or on disk.
