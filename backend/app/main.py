import json
import math
import os
import threading
import time
from datetime import datetime
from pathlib import Path

import joblib
import pandas as pd
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import (
    GradientBoostingClassifier,
    GradientBoostingRegressor,
    RandomForestClassifier,
    RandomForestRegressor,
)
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import (
    accuracy_score,
    f1_score,
    mean_absolute_error,
    r2_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sqlalchemy import select
from sqlalchemy.orm import Session

from .database import SessionLocal, engine
from .models import Base, Dataset, Experiment, ModelRun

os.makedirs("data", exist_ok=True)
os.makedirs("artifacts", exist_ok=True)
os.makedirs("uploads", exist_ok=True)
Base.metadata.create_all(engine)

app = FastAPI(title="Auto Model Factory", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ExperimentRequest(BaseModel):
    name: str
    dataset_id: int
    target_column: str
    task_type: str
    test_size: float = 0.2


class SourceFeatureColumn(BaseModel):
    name: str
    dtype: str


class RunMetadata(BaseModel):
    run_id: int
    model_name: str
    experiment_id: int
    dataset_id: int
    task_type: str
    target_column: str
    metric_name: str
    metric_value: float | None
    training_seconds: float | None
    download_url: str | None
    source_feature_columns: list[SourceFeatureColumn] | None


def serialize_row(row):
    value = row.__dict__.copy()
    value.pop("_sa_instance_state", None)
    for key, item in list(value.items()):
        if isinstance(item, datetime):
            value[key] = item.isoformat()
    return value


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "Auto Model Factory"}


@app.get("/api/dashboard")
def dashboard():
    with SessionLocal() as db:
        datasets = db.scalars(select(Dataset).order_by(Dataset.created_at.desc())).all()
        experiments = db.scalars(select(Experiment).order_by(Experiment.created_at.desc())).all()
        runs = db.scalars(select(ModelRun)).all()
        return {
            "datasets": [serialize_row(item) for item in datasets],
            "experiments": [serialize_row(item) for item in experiments],
            "modelCount": len(runs),
            "completedExperiments": sum(item.status == "completed" for item in experiments),
        }


@app.post("/api/datasets")
async def upload_dataset(file: UploadFile = File(...), name: str = Form("")):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(400, "Please upload a CSV file.")

    path = Path("uploads") / f"{int(time.time() * 1000)}-{file.filename}"
    content = await file.read()
    path.write_bytes(content)

    try:
        frame = pd.read_csv(path)
    except Exception as exc:
        raise HTTPException(400, f"Could not read CSV: {exc}") from exc

    if frame.empty:
        raise HTTPException(400, "The dataset is empty.")

    profile = []
    for column in frame.columns:
        series = frame[column]
        profile.append({
            "name": str(column),
            "dtype": str(series.dtype),
            "missing": int(series.isna().sum()),
            "unique": int(series.nunique(dropna=True)),
            "kind": "numeric" if pd.api.types.is_numeric_dtype(series) else "categorical",
        })

    with SessionLocal() as db:
        dataset = Dataset(
            name=name.strip() or Path(file.filename).stem,
            filename=str(path),
            rows=len(frame),
            columns=len(frame.columns),
            profile_json=json.dumps(profile),
        )
        db.add(dataset)
        db.commit()
        db.refresh(dataset)
        return serialize_row(dataset)


@app.get("/api/datasets/{dataset_id}")
def get_dataset(dataset_id: int):
    with SessionLocal() as db:
        dataset = db.get(Dataset, dataset_id)
        if not dataset:
            raise HTTPException(404, "Dataset not found.")
        result = serialize_row(dataset)
        result["profile"] = json.loads(dataset.profile_json)
        return result


@app.post("/api/experiments")
def create_experiment(request: ExperimentRequest):
    if request.task_type not in {"classification", "regression"}:
        raise HTTPException(400, "task_type must be classification or regression.")
    if not 0.05 <= request.test_size <= 0.5:
        raise HTTPException(400, "test_size must be between 0.05 and 0.50.")

    with SessionLocal() as db:
        dataset = db.get(Dataset, request.dataset_id)
        if not dataset:
            raise HTTPException(404, "Dataset not found.")

        metric = "f1_macro" if request.task_type == "classification" else "r2"
        experiment = Experiment(
            name=request.name.strip() or f"Experiment {datetime.utcnow():%H:%M}",
            dataset_id=request.dataset_id,
            target_column=request.target_column,
            task_type=request.task_type,
            metric=metric,
            test_size=request.test_size,
            status="queued",
        )
        db.add(experiment)
        db.commit()
        db.refresh(experiment)
        experiment_id = experiment.id

    thread = threading.Thread(target=train_experiment, args=(experiment_id,), daemon=True)
    thread.start()
    return {"id": experiment_id, "status": "queued"}


@app.get("/api/experiments")
def list_experiments():
    with SessionLocal() as db:
        experiments = db.scalars(select(Experiment).order_by(Experiment.created_at.desc())).all()
        output = []
        for experiment in experiments:
            runs = db.scalars(
                select(ModelRun)
                .where(ModelRun.experiment_id == experiment.id)
                .order_by(ModelRun.metric_value.desc())
            ).all()
            item = serialize_row(experiment)
            item["runs"] = [serialize_row(run) for run in runs]
            output.append(item)
        return output


@app.get("/api/experiments/{experiment_id}")
def get_experiment(experiment_id: int):
    with SessionLocal() as db:
        experiment = db.get(Experiment, experiment_id)
        if not experiment:
            raise HTTPException(404, "Experiment not found.")
        runs = db.scalars(
            select(ModelRun)
            .where(ModelRun.experiment_id == experiment_id)
            .order_by(ModelRun.metric_value.desc())
        ).all()
        item = serialize_row(experiment)
        item["runs"] = [serialize_row(run) for run in runs]
        return item


def source_feature_columns(dataset: Dataset | None, target_column: str) -> list[SourceFeatureColumn] | None:
    if dataset is None:
        return None
    try:
        profile = json.loads(dataset.profile_json)
    except (TypeError, json.JSONDecodeError):
        return None
    if not isinstance(profile, list) or not all(
        isinstance(column, dict)
        and isinstance(column.get("name"), str)
        and isinstance(column.get("dtype"), str)
        for column in profile
    ):
        return None
    if not any(column["name"] == target_column for column in profile):
        return None
    return [
        SourceFeatureColumn(name=column["name"], dtype=column["dtype"])
        for column in profile
        if column["name"] != target_column
    ]


@app.get("/api/runs/{run_id}/metadata")
def get_run_metadata(run_id: int) -> RunMetadata:
    """Inspect a run without opening the uploaded CSV or model artifact.

    Source feature columns are hints from the upload-time profile, not a list
    of columns used by the fitted pipeline. The download link does not check
    whether the saved artifact is still present.
    """
    with SessionLocal() as db:
        run = db.get(ModelRun, run_id)
        if not run:
            raise HTTPException(404, "Model run not found.")
        experiment = db.get(Experiment, run.experiment_id)
        if not experiment:
            raise HTTPException(404, "Experiment not found.")
        dataset = db.get(Dataset, experiment.dataset_id)
        return RunMetadata(
            run_id=run.id,
            model_name=run.model_name,
            experiment_id=experiment.id,
            dataset_id=experiment.dataset_id,
            task_type=experiment.task_type,
            target_column=experiment.target_column,
            metric_name=run.metric_name,
            metric_value=run.metric_value if math.isfinite(run.metric_value) else None,
            training_seconds=run.training_seconds if math.isfinite(run.training_seconds) else None,
            download_url=f"/api/runs/{run.id}/download" if run.artifact_path else None,
            source_feature_columns=source_feature_columns(dataset, experiment.target_column),
        )


@app.get("/api/runs/{run_id}/download")
def download_model(run_id: int):
    with SessionLocal() as db:
        run = db.get(ModelRun, run_id)
        if not run or not run.artifact_path or not Path(run.artifact_path).exists():
            raise HTTPException(404, "Model artifact not found.")
        return FileResponse(run.artifact_path, filename=f"{run.model_name.lower().replace(' ', '-')}.joblib")


def train_experiment(experiment_id: int):
    with SessionLocal() as db:
        experiment = db.get(Experiment, experiment_id)
        dataset = db.get(Dataset, experiment.dataset_id)
        experiment.status = "running"
        experiment.progress = 5
        db.commit()

    try:
        frame = pd.read_csv(dataset.filename)
        if experiment.target_column not in frame.columns:
            raise ValueError(f"Target column '{experiment.target_column}' does not exist.")

        X = frame.drop(columns=[experiment.target_column])
        y = frame[experiment.target_column]
        y = y.dropna()
        X = X.loc[y.index]

        numeric = X.select_dtypes(include=["number"]).columns.tolist()
        categorical = [column for column in X.columns if column not in numeric]

        transformers = []
        if numeric:
            transformers.append(("numeric", Pipeline([
                ("imputer", SimpleImputer(strategy="median")),
                ("scale", StandardScaler()),
            ]), numeric))
        if categorical:
            transformers.append(("categorical", Pipeline([
                ("imputer", SimpleImputer(strategy="most_frequent")),
                ("encode", OneHotEncoder(handle_unknown="ignore")),
            ]), categorical))

        preprocessor = ColumnTransformer(transformers)
        X_train, X_test, y_train, y_test = train_test_split(
            X, y, test_size=experiment.test_size, random_state=42
        )

        if experiment.task_type == "classification":
            estimators = [
                ("Logistic Regression", LogisticRegression(max_iter=500)),
                ("Random Forest", RandomForestClassifier(n_estimators=100, random_state=42)),
                ("Gradient Boosting", GradientBoostingClassifier(random_state=42)),
            ]
        else:
            estimators = [
                ("Ridge Regression", Ridge()),
                ("Random Forest", RandomForestRegressor(n_estimators=100, random_state=42)),
                ("Gradient Boosting", GradientBoostingRegressor(random_state=42)),
            ]

        for index, (model_name, estimator) in enumerate(estimators, start=1):
            started = time.time()
            pipeline = Pipeline([("preprocess", preprocessor), ("model", estimator)])
            pipeline.fit(X_train, y_train)
            predictions = pipeline.predict(X_test)

            if experiment.task_type == "classification":
                metric_value = f1_score(y_test, predictions, average="macro")
                metric_name = "F1 macro"
            else:
                metric_value = r2_score(y_test, predictions)
                metric_name = "R2"

            artifact_path = f"artifacts/experiment-{experiment_id}-{index}.joblib"
            joblib.dump(pipeline, artifact_path)

            importance = []
            model = pipeline.named_steps["model"]
            if hasattr(model, "feature_importances_"):
                names = pipeline.named_steps["preprocess"].get_feature_names_out()
                importance = [
                    {"name": name.split("__")[-1], "importance": float(value)}
                    for name, value in zip(names, model.feature_importances_)
                ]
                importance.sort(key=lambda item: item["importance"], reverse=True)
                importance = importance[:12]

            with SessionLocal() as db:
                db.add(ModelRun(
                    experiment_id=experiment_id,
                    model_name=model_name,
                    metric_name=metric_name,
                    metric_value=float(metric_value),
                    training_seconds=float(time.time() - started),
                    artifact_path=artifact_path,
                    feature_importance_json=json.dumps(importance),
                ))
                experiment_row = db.get(Experiment, experiment_id)
                experiment_row.progress = int(index / len(estimators) * 100)
                db.commit()

        with SessionLocal() as db:
            experiment_row = db.get(Experiment, experiment_id)
            experiment_row.status = "completed"
            experiment_row.progress = 100
            experiment_row.completed_at = datetime.utcnow()
            db.commit()
    except Exception as exc:
        with SessionLocal() as db:
            experiment_row = db.get(Experiment, experiment_id)
            experiment_row.status = "failed"
            experiment_row.error = str(exc)
            db.commit()
