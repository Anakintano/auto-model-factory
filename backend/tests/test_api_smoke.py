"""Smoke-test the API with SQLite: python -m unittest discover -s backend/tests."""

import asyncio
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


async def get_json(app, path):
    messages = []

    async def receive():
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message):
        messages.append(message)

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
    body = b"".join(event["body"] for event in messages[1:])
    return messages[0]["status"], json.loads(body)


class BackendSmokeTest(unittest.TestCase):
    def test_health_and_dashboard(self):
        # Importing the app creates the SQLite file and runtime directories in cwd.
        # Use a separate process so other tests do not inherit that app or its DB.
        with tempfile.TemporaryDirectory() as directory:
            result = subprocess.run(
                [sys.executable, str(Path(__file__).resolve()), "--isolated"],
                cwd=directory,
                capture_output=True,
                text=True,
                check=False,
            )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    async def check_routes(self):
        from backend.app.main import SessionLocal, app
        from backend.app.models import Dataset, Experiment, ModelRun

        self.assertEqual(
            await get_json(app, "/api/health"),
            (200, {"status": "ok", "service": "Auto Model Factory"}),
        )
        self.assertEqual(
            await get_json(app, "/api/dashboard"),
            (200, {
                "datasets": [],
                "experiments": [],
                "modelCount": 0,
                "completedExperiments": 0,
            }),
        )

        with SessionLocal.begin() as db:
            data = Dataset(name="Example", filename="example.csv")
            db.add(data)
            db.flush()
            completed, queued = [
                Experiment(
                    name=f"{status} training",
                    dataset_id=data.id,
                    target_column="outcome",
                    task_type="classification",
                    metric="f1_macro",
                    status=status,
                )
                for status in ("completed", "queued")
            ]
            db.add_all([completed, queued])
            db.flush()
            db.add_all([
                ModelRun(
                    experiment_id=completed.id,
                    model_name=model_name,
                    metric_name="f1_macro",
                    metric_value=0.8,
                    training_seconds=0.1,
                )
                for model_name in ("Baseline", "Alternative")
            ])

        status, dashboard = await get_json(app, "/api/dashboard")
        self.assertEqual(status, 200)
        self.assertEqual([item["name"] for item in dashboard["datasets"]], ["Example"])
        self.assertCountEqual(
            [item["status"] for item in dashboard["experiments"]], ["completed", "queued"]
        )
        self.assertEqual(dashboard["completedExperiments"], 1)
        self.assertEqual(dashboard["modelCount"], 2)


if __name__ == "__main__":
    if sys.argv[1:] == ["--isolated"]:
        sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
        asyncio.run(BackendSmokeTest().check_routes())
    else:
        unittest.main()
