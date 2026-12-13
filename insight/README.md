# ProLink Insight Service

Python 3.12+ / FastAPI stateless microservice for job category classification, professional search ranking, explainable unusual-activity signal detection, and K-Means area market segmentation. The service has **no database access** and holds only its pre-trained model artifacts and latest in-memory segment summary.

## Structure

```text
insight/
  main.py                    FastAPI app, CORS, GZip, startup artifact load, endpoints
  requirements.txt           Lean production runtime dependencies (pinned with ==)
  requirements-dev.txt       Training, notebook, and test dependencies (pinned with ==)
  .env.example               Environment variable names only (empty values)
  app/
    config.py                Root .env/.env.local loader and key/flag helpers
    schemas.py               Pydantic contracts and ModelCard schema
    keyword_rules.py         Deterministic keyword-rule baseline & fallback
    classifier.py            Loads classifier.joblib & model_card.json; keyword fallback
    security.py              Constant-time X-Insight-Key verification and payload limits
    anomaly/                 Unusual-activity rules, robust statistics, optional Isolation Forest
    segments/                Area market segmentation via StandardScaler + K-Means
    ranking/
      professional_search.py TF-IDF cosine similarity & intent ranking
  generator/
    synthetic_data.py        Deterministic labeled dataset with template IDs
  training/
    classifier_eval.py       Leakage-safe TF-IDF Pipeline, CV selection, ModelCard builder
    train_classifier.py      CLI to train and save classifier.joblib + model_card.json + figures
    segment_areas.py         CLI to compute synthetic/CSV area segments + figures
  notebooks/
    02_classifier_evaluation.ipynb
    03_anomaly_evaluation.ipynb
    04_area_segments.ipynb
  models/                    Saved classifier.joblib, model_card.json, area_segments.json
  tests/                     Offline pytest suite
```

## Configuration

Set runtime environment variables in the **repository root** `.env` / `.env.local` (or Render service environment variables):

```dotenv
ALLOWED_ORIGINS=http://localhost:3000
INSIGHT_API_KEY=
ENABLE_IFOREST=false
```

- `ALLOWED_ORIGINS`: Comma-separated Next.js origins (defaults to `http://localhost:3000`).
- `INSIGHT_API_KEY`: Shared secret required in the `X-Insight-Key` header on `POST /anomaly/scan` and `POST /segments/recompute` (compared in constant time; if unset, those keyed endpoints return `503 not_configured`).
- `ENABLE_IFOREST`: Set to `true` only if you want optional Isolation Forest scoring when `>= 200` rows are scanned (defaults to `false`).

## Setup & Run (macOS / Linux)

```bash
cd insight
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements-dev.txt
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

## Setup & Run (Windows PowerShell)

```powershell
cd insight
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements-dev.txt
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

Production deployments (e.g. Render) should install only runtime dependencies: `pip install -r requirements.txt` and start with `uvicorn main:app --host 0.0.0.0 --port $PORT`.

## Train and evaluate

Always run training and evaluation offline using `requirements-dev.txt`. The FastAPI service loads the saved `models/classifier.joblib` and `models/model_card.json` at startup and never retrains at runtime.

### macOS / Linux

```bash
cd insight
.venv/bin/python -m training.train_classifier --samples-per-category 120 --seed 42 --version 1.0.0
.venv/bin/python -m pytest -q
.venv/bin/jupyter nbconvert --to notebook --execute --inplace notebooks/02_classifier_evaluation.ipynb
```

### Windows PowerShell

```powershell
cd insight
.\.venv\Scripts\python.exe -m training.train_classifier --samples-per-category 120 --seed 42 --version 1.0.0
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\jupyter.exe nbconvert --to notebook --execute --inplace notebooks\02_classifier_evaluation.ipynb
```

### Retraining with survey or pilot data

Prepare a CSV with columns `title,description,category` (and optional `template_id`), increment `--version` manually, and pass `--data` and `--source`:

```bash
# Train and evaluate on pilot data (stratified 80/20 split after deduplication)
.venv/bin/python -m training.train_classifier --data data/raw/pilot_jobs.csv --source pilot --version 1.1.0

# Or train on synthetic/mixed data and evaluate on an untouched held-out survey CSV
.venv/bin/python -m training.train_classifier --source mixed --test-data data/raw/survey_test.csv --version 1.1.0
```

### How to read `models/model_card.json`

- **`dataset`**: Check `source` (`synthetic`, `survey`, `pilot`, or `mixed`), `synthetic` (`true`/`false`), `duplicates_removed`, `n_train`, and `n_test`. Never treat `synthetic: true` metrics as real-world accuracy.
- **`metrics`**: `cv_macro_f1_mean` and `cv_macro_f1_std` come from 5-fold stratified CV on the training split only; `accuracy`, `macro_precision`, `macro_recall`, `macro_f1`, and `per_class` come from one final evaluation on the untouched test split.
- **`baselines`**: Compares `majority_class`, `keyword_rules`, `multinomial_nb`, `logistic_regression`, and `linear_svm` on the exact same held-out test split.
- **`grouped_split_macro_f1`**: When `template_id` is available, measures generalization to unseen phrasing templates via `GroupShuffleSplit`; a drop relative to stratified `macro_f1` indicates template overfitting.
- **`limitations`**: Plain-language constraints, including synthetic-data caveats and fallback abstention (`< 0.35`).
