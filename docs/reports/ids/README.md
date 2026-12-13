# ProLink Intelligent Data Systems Report

> **Data provenance notice:** Every quantitative table in this report was generated from **synthetic** or **synthetic with injected anomalies** data (seed `42`) because no production survey or pilot export was present in the repository at evaluation time. Treat these metrics as offline pipeline verification, not real-world marketplace accuracy or detection performance.

This report summarizes the methodology, empirical results, Big-O complexity characteristics, and limitations of ProLink's three evidence-based analytical features:

1. **Job Category Classifier Evaluation & Model Card** (`insight/training/train_classifier.py`, `insight/notebooks/02_classifier_evaluation.ipynb`)
2. **Explainable Unusual-Activity Signals** (`insight/app/anomaly/`, `insight/training/anomaly_eval.py`, `insight/notebooks/03_anomaly_evaluation.ipynb`)
3. **K-Means Area Market Segmentation** (`insight/app/segments/`, `insight/training/segment_areas.py`, `insight/notebooks/04_area_segments.ipynb`)

---

## 1. Architecture & Privacy Boundaries

- **Stateless Python service (`insight/`)**: Reads local model artifacts (`insight/models/classifier.joblib`, `insight/models/model_card.json`, `insight/models/area_segments.json`) once at startup. It has **no database driver or network database access** and never logs incoming request payloads.
- **Service-to-service security**: Bulk endpoints (`POST /anomaly/scan` and `POST /segments/recompute`) require the `X-Insight-Key` header verified in constant time against `INSIGHT_API_KEY` (`503 not_configured` when unset, `401 unauthorized` when invalid, `413 payload_too_large` above 2 MB or row caps of 5,000 anomaly jobs/offers and 200 area rows). `GET /health`, `GET /model-info`, and `GET /segments` expose only aggregate or non-user metadata.
- **No PII crosses into Python**: The C# API aggregates SQL inputs and sends only opaque UUIDs/integers, category IDs, area IDs, numeric amounts, timestamps, and a precomputed SQL MD5 duplicate count (`dup_count_24h`). Names, emails, phone numbers, street addresses, chat messages, and free-text job titles/descriptions are never sent to `/anomaly/scan` or `/segments/recompute`.
- **Human-in-the-loop review**: Anomaly detectors only emit explainable signals for admin review (`Dismiss` or `Confirm` via `admin_review_anomaly_flag` requiring a review note of at least 5 characters). Nothing is automatically blocked, suspended, or penalized.

---

## 2. Job Category Classifier (`model_card.json`)

### 2.1 Methodology
- **Data & Deduplication**: 960 synthetic postings generated across 8 service categories (`12` distinct templates per category = `96` templates) with deterministic RNG (`random_state=42`). Normalized deduplication (`lowercase`, non-alphanumeric stripping, whitespace collapse) is applied **before** any split, removing `12` near-duplicate texts and leaving `n_total = 948` unique records (`n_train = 758`, `n_test = 190` via stratified 80/20 split).
- **Zero-Leakage Pipeline**: `TfidfVectorizer(lowercase=True, strip_accents="unicode", ngram_range=(1, 2), sublinear_tf=True, max_features=30000)` is wrapped inside an `sklearn.pipeline.Pipeline` alongside each candidate estimator so IDF weights and vocabulary never see held-out or CV validation folds.
- **Model Selection**: 5-fold stratified cross-validation on the training fold compared `MultinomialNB(alpha=0.5)`, `LogisticRegression(max_iter=1000, class_weight="balanced")`, and `CalibratedClassifierCV(LinearSVC(class_weight="balanced", max_iter=2000), cv=3, method="sigmoid")` alongside two non-ML baselines (`majority_class` dummy and deterministic `keyword_rules`). Selection criterion is CV macro-F1 (tie-broken predictably in candidate order).

### 2.2 Results (`source: "synthetic"`, `trained_at: 2026-12-13T06:34:31+00:00`)

#### Baseline & Model Comparison (Held-Out Stratified Test Set, `n_test = 190`)

| Candidate / Baseline | Held-Out Accuracy | Held-Out Macro-F1 | 5-Fold CV Macro-F1 (Mean ± Std) |
|---|---:|---:|---:|
| `majority_class` | `0.1263` | `0.0280` | `—` |
| `keyword_rules` | `0.8000` | `0.7279` | `—` |
| **`multinomial_nb` (selected)** | **`1.0000`** | **`1.0000`** | **`1.0000 ± 0.0000`** |
| `logistic_regression` | `1.0000` | `1.0000` | `1.0000 ± 0.0000` |
| `linear_svm` (calibrated) | `1.0000` | `1.0000` | `1.0000 ± 0.0000` |

![Classifier baseline comparison](figures/classifier_baseline_comparison.png)

#### Per-Class Held-Out Metrics (`Multinomial Naive Bayes`, macro precision `1.0000`, macro recall `1.0000`, macro F1 `1.0000`)

| Category | Precision | Recall | F1 | Support |
|---|---:|---:|---:|---:|
| AC repair and installation | `1.0000` | `1.0000` | `1.0000` | `23` |
| Appliance repair | `1.0000` | `1.0000` | `1.0000` | `24` |
| Carpentry | `1.0000` | `1.0000` | `1.0000` | `24` |
| Electrical | `1.0000` | `1.0000` | `1.0000` | `24` |
| Home cleaning | `1.0000` | `1.0000` | `1.0000` | `24` |
| Masonry | `1.0000` | `1.0000` | `1.0000` | `24` |
| Painting | `1.0000` | `1.0000` | `1.0000` | `23` |
| Plumbing | `1.0000` | `1.0000` | `1.0000` | `24` |

#### Template Overfitting Check (`GroupShuffleSplit` by `template_id`)
- Stratified 80/20 macro-F1: **`1.0000`**
- Grouped-by-template macro-F1: **`0.5607`** (`-0.4393` drop)
- **Interpretation**: Although random splits appear artificially perfect (`1.0`), holding out entire phrasing templates reduces macro-F1 to `0.5607`, confirming template overfitting on synthetic phrasings. Real pilot/survey texts are required before claiming production generalization.

![Classifier confusion matrix](figures/classifier_confusion_matrix.png)

![Classifier per-class F1](figures/classifier_per_class_f1.png)

---

## 3. Unusual-Activity Signals (`insight/app/anomaly/`)

### 3.1 Detectors & Configuration (`AnomalyThresholds`)
All thresholds are centralized in `insight/app/anomaly/config.py`:

| Rule Key | Entity | Signal Definition | Key Thresholds |
|---|---|---|---|
| `job_budget_outlier` | `job` | Modified z-score (`0.6745 * (x - median) / MAD`) AND Tukey `1.5 * IQR` fences on `log1p(budget)` grouped per category (falls back to all jobs when `< 8` valid-budget jobs exist in the category; ratio `>= 5.0` fallback if `MAD == 0`). | `modified_z_threshold=3.5`, `iqr_multiplier=1.5`, `min_category_jobs=8`, `zero_mad_ratio_threshold=5.0` |
| `offer_price_outlier` | `offer` | Robust modified z-score + Tukey fences on `log1p(price)` against sibling offers on the same job (`>= 3` offers) and/or category offers (`>= 8` offers). | `min_job_offers=3`, `min_category_offers=8`, `modified_z_threshold=3.5` |
| `job_velocity` / `offer_velocity` | `user` | Rolling sliding-window burst count over `10` minutes per customer or professional. | `velocity_window_minutes=10`, `max_jobs_per_window=5`, `max_offers_per_window=10` |
| `duplicate_jobs` | `user` | Exact/normalized duplicate job hash count in 24h computed inside C#/SQL (no text sent to Python). | `duplicate_24h_threshold=3` |
| `high_cancel_dispute_rate` | `user` | Ratio of cancelled + disputed jobs out of total user jobs above minimum count. | `min_user_jobs_for_rate=5`, `cancel_dispute_rate_threshold=0.5` |
| `isolation_forest` (optional) | `job` / `offer` | `IsolationForest` on multivariate numeric features (`log_budget`, range ratio, urgency, hour for jobs; `log_price`, ratio to job median, `eta_minutes` for offers). Disabled by default (`ENABLE_IFOREST=false`) and skipped if `< 200` rows. | `iforest_min_rows=200`, `iforest_contamination=0.05`, `iforest_random_state=42` |

### 3.2 Benchmark on Synthetic Data with Injected Anomalies (`seed=42`, Top-5% Alert Budget `k=39`)
Source label: **`synthetic_injected`** (`n_jobs = 280`, `n_offers = 498`, `injected = 22` anomalous entities spanning extreme budgets, price dumping/gouging, 10-minute bursts, and duplicate hashes). *This measures recovery of injected synthetic patterns, not real-world misconduct.*

| Detector Set | Alert Budget `k` | Flagged Entities | True Positives | Precision | Recall | F1 |
|---|---:|---:|---:|---:|---:|---:|
| `rules_only` | `39` | `8` | `8` | `1.0000` | `0.3636` | `0.5333` |
| `robust_stats_only` | `39` | `39` | `14` | `0.3590` | `0.6364` | `0.4590` |
| `isolation_forest_only` | `39` | `39` | `18` | `0.4615` | `0.8182` | `0.5902` |
| **`rules_plus_robust` (recommended default)** | **`39`** | **`39`** | **`22`** | **`0.5641`** | **`1.0000`** | **`0.7213`** |
| `rules_robust_plus_iforest` | `39` | `39` | `22` | `0.5641` | `1.0000` | `0.7213` |

![Anomaly detector comparison](figures/anomaly_detector_comparison.png)

**Production Configuration Decision**: `rules_plus_robust` already achieves **`1.0000` recall** (`22/22`) and `0.7213` F1 within the top-5% alert budget, while adding `isolation_forest` brings zero incremental recall/F1 (`0.7213` unchanged) alongside less transparent explanations. Therefore **`ENABLE_IFOREST` stays `false` by default** in production.

---

## 4. Area Market Segmentation (`insight/app/segments/`)

### 4.1 Methodology
- **Per-Area Features (90-day window)**: `jobs_per_week`, `offers_per_job`, `completion_rate`, `median_hours_to_first_offer`, `active_pros` (approved, non-suspended professionals), `supply_to_demand_ratio`, and `median_budget`.
- **Minimum Data Guard**: Areas with `< 5` jobs in the window are excluded from clustering, tagged `"Insufficient data"`, and still returned with raw counts.
- **Preprocessing & Clustering**: Skewed count/rate/currency features are `log1p`-transformed, standardized with `StandardScaler`, clustered across `k = 2..6` via `KMeans(n_init=10, random_state=42)`, and selected by maximum silhouette score. Cluster stability is checked over 30 subsample refits (Adjusted Rand Index, warning if `< 0.6`) and cross-checked against `AgglomerativeClustering`.
- **Deterministic Naming**: Centroid z-scores (`z_demand` and `z_supply_ratio`) map deterministically to human-readable segment labels and advisory focuses (`High demand and low supply` -> `Recruit more professionals`, `Steady` -> `Maintain coverage`, `Low activity` -> `Promote the service`).

### 4.2 Results (`source: "synthetic"`, `computed_at: 2026-12-13T06:41:55+00:00`, `random_state: 42`)
Dataset: `14` Lahore areas (`12` clustered, `2` insufficient data: `Chuhng` with `3` jobs and `Manga Mandi` with `2` jobs).

| Selected `k` | Silhouette Score | Bootstrap/Subsample Stability ARI | Agglomerative Agreement ARI |
|---:|---:|---:|---:|
| **`3`** | **`0.8301`** | **`1.0000`** | **`1.0000`** |

| `k` | K-Means Inertia | Silhouette Score |
|---:|---:|---:|
| `2` | `34.2723` | `0.5752` |
| **`3`** | **`2.6246`** | **`0.8301`** |
| `4` | `1.6551` | `0.6726` |
| `5` | `1.1790` | `0.6482` |
| `6` | `0.7526` | `0.4637` |

| Cluster Label | Areas | Avg Demand (Jobs/Wk) | Avg Offers/Job | Avg Completion Rate | Avg Supply Ratio | Avg Median Budget (PKR) | Suggested Focus |
|---|---:|---:|---:|---:|---:|---:|---|
| High demand and low supply | `4` | `3.63` | `1.41` | `0.6601` | `0.84` | `5,357.75` | Recruit more professionals |
| Steady | `4` | `1.84` | `2.83` | `0.8203` | `5.12` | `4,314.00` | Maintain coverage |
| Low activity | `4` | `0.51` | `1.08` | `0.4320` | `3.48` | `3,187.50` | Promote the service |

![Area segmentation elbow and silhouette](figures/area_segments_elbow_silhouette.png)

---

## 5. Complexity Notes

Let $N$ be the number of documents/records, $L$ mean tokens per document, $V$ vocabulary size (`<= 30,000`), $C = 8$ classes, $d = 7$ clustering features, and $T$ trees (`100` in `IsolationForest`).

- **TF-IDF fitting (`TfidfVectorizer`)**: $O(N \cdot L)$ time to tokenize and count n-grams plus $O(V \log V)$ vocabulary pruning; memory is sparse $O(\text{nnz})$.
- **Linear/NB Classifier training**:
  - `MultinomialNB`: $O(C \cdot V + \text{nnz})$ — single sparse pass, sub-millisecond inference (`classifier.joblib` = `50,046` bytes).
  - `LogisticRegression` / `LinearSVC`: $O(I \cdot \text{nnz} \cdot C)$ over optimizer iterations $I$ (and $\times 3$ CV folds for calibrated `LinearSVC`).
- **Robust Anomaly Statistics & Sliding-Window Velocity**: Grouping by category/job/user and computing sorted medians, IQRs, MADs, and sorted timestamp sliding windows runs in $O(N \log N)$ time and $O(N)$ memory, safely capped at `5,000` rows per request.
- **Isolation Forest (optional)**: $O(T \cdot \psi \log \psi)$ fit on subsamples of size $\psi = \min(256, N)$ and $O(N \cdot T \log \psi)$ scoring, gated behind `N >= 200` and `ENABLE_IFOREST=true`.
- **K-Means Area Segmentation**: $O(K \cdot I \cdot A \cdot d)$ per `k` across $A \le 200$ areas and $k \in [2, 6]$, plus $O(A^2)$ silhouette calculation and 30 subsample stability refits — trivial latency for $\le 200$ city areas.

---

## 6. Known Limitations

1. **Synthetic Training & Benchmark Data**: No labeled real-world survey or pilot export was available in `insight/data/`, so both classifier evaluation and area clustering reflect synthetic distributions generated in `insight/`.
2. **Template Overfitting (`1.0000 -> 0.5607`)**: `GroupShuffleSplit` by `template_id` drops macro-F1 sharply, demonstrating that n-gram TF-IDF classifiers rely partially on template phrasing until retrained on real user job descriptions (including Roman Urdu and short queries).
3. **Injected Anomaly Assumption**: Anomaly precision/recall (`1.0000` recall at `k=39`) measures only synthetic outliers, bursts, and duplicate hashes constructed in `anomaly_eval.py`. Real marketplace actors may exhibit subtler or novel behavior that requires admin tuning of `AnomalyThresholds`.
4. **Cold-Start Area Sparsity**: Areas with fewer than 5 jobs in the 90-day window cannot be reliably placed in multi-feature K-Means clusters and are surfaced instead as `"Insufficient data"`.
5. **Local Dev Runtime Note**: Artifacts were generated on macOS Python `3.13.7` with `scikit-learn==1.7.2` (`insight/requirements.txt` pins `scikit-learn==1.7.2` compatibly for Python `3.12+`). Check scikit-learn minor-version parity before loading `classifier.joblib`; the service rejects mismatched sklearn versions and falls back to `keyword_rules`.

---

## 7. How to Reproduce

### macOS / Linux (`bash` / `zsh`)

```bash
cd insight
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements-dev.txt
.venv/bin/python -m training.train_classifier --source synthetic --output-dir models --figures-dir ../docs/reports/ids/figures --seed 42
.venv/bin/python -m training.segment_areas --source synthetic --output-path models/area_segments.json --figures-dir ../docs/reports/ids/figures --seed 42
.venv/bin/python -m jupyter nbconvert --to notebook --execute --inplace notebooks/02_classifier_evaluation.ipynb notebooks/03_anomaly_evaluation.ipynb notebooks/04_area_segments.ipynb
.venv/bin/python -m pytest -q
```

### Windows PowerShell

```powershell
cd insight
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m training.train_classifier --source synthetic --output-dir models --figures-dir ..\docs\reports\ids\figures --seed 42
.\.venv\Scripts\python.exe -m training.segment_areas --source synthetic --output-path models\area_segments.json --figures-dir ..\docs\reports\ids\figures --seed 42
.\.venv\Scripts\python.exe -m jupyter nbconvert --to notebook --execute --inplace notebooks\02_classifier_evaluation.ipynb notebooks\03_anomaly_evaluation.ipynb notebooks\04_area_segments.ipynb
.\.venv\Scripts\python.exe -m pytest -q
```

To train on a real survey/pilot CSV (`title,description,category[,template_id]`):

```bash
.venv/bin/python -m training.train_classifier --data-path path/to/survey_jobs.csv --source survey --output-dir models
```
