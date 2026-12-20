"""Check score ordering and experiment isolation through the API."""

import asyncio
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


async def get(app, path):
    events = []

    async def receive():
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(event):
        events.append(event)

    await app(
        {
            "type": "http",
            "http_version": "1.1",
            "method": "GET",
            "scheme": "http",
            "path": path,
            "query_string": b"",
            "headers": [],
        },
        receive,
        send,
    )
    return events[0]["status"], json.loads(b"".join(event["body"] for event in events[1:]))


class ExperimentResultsTest(unittest.TestCase):
    def test_experiment_routes(self):
        # The app creates SQLite and runtime folders on import. Isolate them.
        with tempfile.TemporaryDirectory() as directory:
            result = subprocess.run(
                [sys.executable, str(Path(__file__).resolve()), "--isolated"],
                cwd=directory,
                capture_output=True,
                text=True,
                timeout=120,
                check=False,
            )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    async def check_experiment_routes(self):
        from backend.app.main import app
        from backend.app.database import SessionLocal
        from backend.app.models import Dataset, Experiment, ModelRun

        with SessionLocal.begin() as db:
            dataset = Dataset(name="Example", filename="example.csv")
            db.add(dataset)
            db.flush()
            common = dict(dataset_id=dataset.id, target_column="target")
            regression = Experiment(
                name="Regression", task_type="regression", metric="r2",
                status="completed", progress=100, **common,
            )
            classification = Experiment(
                name="Classification", task_type="classification", metric="f1_macro",
                status="completed", progress=100, **common,
            )
            queued = Experiment(
                name="Queued", task_type="regression", metric="r2",
                status="queued", **common,
            )
            db.add_all([regression, classification, queued])
            db.flush()
            regression_id, classification_id, queued_id = regression.id, classification.id, queued.id
            for experiment_id, name, metric_name, score in (
                (regression_id, "First recorded", "R2", -0.75),
                (classification_id, "Classifier", "F1 macro", 0.875),
                (regression_id, "Better score", "R2", -0.25),
            ):
                db.add(ModelRun(
                    experiment_id=experiment_id, model_name=name, metric_name=metric_name,
                    metric_value=score, training_seconds=0.1,
                ))

        status, experiments = await get(app, "/api/experiments")
        self.assertEqual(status, 200)
        by_id = {experiment["id"]: experiment for experiment in experiments}
        self.assertEqual(set(by_id), {regression_id, classification_id, queued_id})
        for experiment_id, expected in (
            (regression_id, [("Better score", "R2", -0.25), ("First recorded", "R2", -0.75)]),
            (classification_id, [("Classifier", "F1 macro", 0.875)]),
            (queued_id, []),
        ):
            with self.subTest(experiment=experiment_id):
                code, detail = await get(app, f"/api/experiments/{experiment_id}")
                self.assertEqual(code, 200)
                self.assertEqual(detail, by_id[experiment_id])
                self.assertTrue(all(run["experiment_id"] == experiment_id for run in detail["runs"]))
                self.assertEqual([
                    (run["model_name"], run["metric_name"], run["metric_value"])
                    for run in detail["runs"]
                ], expected)
        self.assertEqual(await get(app, "/api/experiments/999"), (404, {"detail": "Experiment not found."}))

        placeholder = Path("artifacts/placeholder.joblib")
        placeholder.mkdir()
        unavailable = [
            ("no artifact", None),
            ("missing file", "artifacts/missing.joblib"),
            ("directory instead of a file", str(placeholder)),
        ]
        with SessionLocal.begin() as db:
            runs = [
                ModelRun(
                    experiment_id=regression_id, model_name=label, metric_name="R2",
                    metric_value=0.0, training_seconds=0.1, artifact_path=path,
                )
                for label, path in unavailable
            ]
            db.add_all(runs)
            db.flush()
            cases = [("unknown run", 999), *((run.model_name, run.id) for run in runs)]

        for label, run_id in cases:
            with self.subTest(download=label):
                self.assertEqual(
                    await get(app, f"/api/runs/{run_id}/download"),
                    (404, {"detail": "Model artifact not found."}),
                )


if __name__ == "__main__":
    if sys.argv[1:] == ["--isolated"]:
        sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
        asyncio.run(ExperimentResultsTest().check_experiment_routes())
    else:
        unittest.main()
