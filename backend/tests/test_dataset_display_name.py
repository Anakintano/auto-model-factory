"""Exercise dataset renames without modifying the original CSV or experiment."""

import asyncio
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


async def request(app, method, path, payload=None):
    events = []
    headers = [(b"content-type", b"application/json")] if payload is not None else []
    body = json.dumps(payload).encode() if payload is not None else b""

    async def receive():
        return {"type": "http.request", "body": body, "more_body": False}

    async def send(event):
        events.append(event)

    await app(
        {
            "type": "http",
            "http_version": "1.1",
            "method": method,
            "scheme": "http",
            "path": path,
            "query_string": b"",
            "headers": headers,
        },
        receive,
        send,
    )
    return events[0]["status"], json.loads(b"".join(event["body"] for event in events[1:]))


class DatasetDisplayNameTest(unittest.TestCase):
    def test_rename_is_display_only(self):
        # The app creates its runtime directories and SQLite file in cwd on import.
        with tempfile.TemporaryDirectory() as directory:
            result = subprocess.run(
                [sys.executable, str(Path(__file__).resolve()), "--isolated"],
                cwd=directory,
                capture_output=True,
                text=True,
                check=False,
            )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    async def check_rename(self):
        from backend.app.database import SessionLocal
        from backend.app.main import app
        from backend.app.models import Dataset, Experiment

        source = Path("uploads/original.csv")
        csv_bytes = b"feature,label\n1,yes\n2,no\n"
        source.write_bytes(csv_bytes)
        profile = [
            {"name": "feature", "dtype": "int64", "missing": 0, "unique": 2, "kind": "numeric"},
            {"name": "label", "dtype": "object", "missing": 0, "unique": 2, "kind": "categorical"},
        ]
        with SessionLocal.begin() as db:
            dataset = Dataset(name="Original", filename=str(source), rows=2, columns=2,
                              profile_json=json.dumps(profile))
            db.add(dataset)
            db.flush()
            experiment = Experiment(name="Existing training", dataset_id=dataset.id,
                                    target_column="label", task_type="classification", metric="f1_macro")
            db.add(experiment)
            db.flush()
            dataset_id, experiment_id = dataset.id, experiment.id

        path = f"/api/datasets/{dataset_id}"
        status, before = await request(app, "GET", path)
        self.assertEqual(status, 200)
        self.assertEqual(before["profile"], profile)

        renamed = {**before, "name": "Renamed dataset"}
        metadata = {key: value for key, value in renamed.items() if key != "profile"}
        self.assertEqual(
            await request(app, "PATCH", path, {"name": "  Renamed dataset  "}), (200, metadata)
        )
        for unchanged in ({}, {"name": None}, {"name": "  "}):
            with self.subTest(payload=unchanged):
                self.assertEqual(await request(app, "PATCH", path, unchanged), (200, metadata))

        self.assertEqual(await request(app, "GET", path), (200, renamed))
        status, dashboard = await request(app, "GET", "/api/dashboard")
        self.assertEqual(status, 200)
        self.assertEqual(dashboard["datasets"], [metadata])
        self.assertEqual(
            [(item["id"], item["dataset_id"]) for item in dashboard["experiments"]],
            [(experiment_id, dataset_id)],
        )
        self.assertEqual(source.read_bytes(), csv_bytes)
        self.assertEqual(
            await request(app, "PATCH", "/api/datasets/999", {"name": "Another name"}),
            (404, {"detail": "Dataset not found."}),
        )


if __name__ == "__main__":
    if sys.argv[1:] == ["--isolated"]:
        sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
        asyncio.run(DatasetDisplayNameTest().check_rename())
    else:
        unittest.main()
