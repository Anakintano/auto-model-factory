# Architecture map

```text
React dashboard
  -> Vite proxy (local development) or Nginx (Docker Compose)
     -> FastAPI
        |-- SQLite: dataset profiles, experiment state, model run records
        |-- uploads/: uploaded CSV files
        `-- training thread in the API process -> artifacts/: fitted models
```

## Where to make a change

| Concern | Start here |
| --- | --- |
| CSV upload and profiling | [`POST /api/datasets`](../backend/app/main.py#L89-L128) writes the uploaded file, reads it with pandas, and stores row and column counts plus a per-column profile. [`GET /api/datasets/{dataset_id}`](../backend/app/main.py#L131-L139) exposes the parsed profile. |
| Experiment setup and training | [`POST /api/experiments`](../backend/app/main.py#L142-L171) records an experiment and starts a daemon thread. [`train_experiment`](../backend/app/main.py#L216-L319) reads the saved CSV, fits models, and writes run records and progress. |
| Dashboard and experiment details | [`frontend/src/main.jsx`](../frontend/src/main.jsx) polls `GET /api/dashboard` every three seconds. Check the [dashboard handler](../backend/app/main.py#L75-L86) for its summary fields and the [experiment handlers](../backend/app/main.py#L174-L204) for experiment records with their model runs. |
| Persistence | [`models.py`](../backend/app/models.py) defines `Dataset`, `Experiment`, and `ModelRun`. [`database.py`](../backend/app/database.py) connects to `data/automl.db`. [`docker-compose.yml`](../docker-compose.yml) mounts the checkout's `data/`, `uploads/`, and `artifacts/` into the API container. |

The `queued` value is a status on the experiment row, not a separate job queue. There is no separate worker or resume mechanism in this version. If the API process stops mid-training, the thread stops too and the database can retain its last recorded status.
