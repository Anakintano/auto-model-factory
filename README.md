# Auto Model Factory

Train and compare scikit-learn models on a CSV dataset. The React dashboard starts classification or regression experiments. The FastAPI service stores results in SQLite and exports fitted pipelines as joblib files.

## Start with Docker

From the repository root:

    docker compose up --build

Open the [dashboard](http://localhost:5173). Check [API health](http://localhost:8000/api/health) for `"status":"ok"`. The [interactive API docs](http://localhost:8000/docs) list the available endpoints.

## Run locally instead

The container images use Python 3.11 and Node.js 20. Start each block from the repository root in a separate terminal.

**Terminal 1: backend (macOS/Linux)**

    python3.11 -m venv .venv
    . .venv/bin/activate
    python -m pip install -r backend/requirements.txt
    python -m uvicorn backend.app.main:app --reload --port 8000

**Terminal 1 on Windows (PowerShell)**

    py -3.11 -m venv .venv
    .\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
    .\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --reload --port 8000

**Terminal 2: frontend**

    cd frontend
    npm ci
    npm run dev

Open the URL printed by Vite. Leave both terminals running while using the app.

## Train your first model

1. Select **Upload dataset** and choose a CSV with a header, a target column, and at least one input column.
2. Select **New experiment**, name it, choose the dataset, and enter the target column name exactly as it appears in the CSV. Choose **Classification** for labels or **Regression** for numeric values, then select **Start training**.
3. Watch its status under **Recent experiments**. To inspect a run and export its artifact, use `GET /api/experiments` in the interactive API docs, find your experiment by name, and pass the chosen run's `id` to `GET /api/runs/{run_id}/download`.
