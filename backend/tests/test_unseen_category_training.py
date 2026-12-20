"""Verify evaluation and prediction with categories unseen during training."""

import asyncio
import io
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


async def request(app, method, path, body=b"", content_type=None):
    events = []

    async def receive():
        return {"type": "http.request", "body": body, "more_body": False}

    async def send(message):
        events.append(message)

    await app(
        {
            "type": "http",
            "http_version": "1.1",
            "method": method,
            "scheme": "http",
            "path": path,
            "query_string": b"",
            "headers": [(b"content-type", content_type)] if content_type else [],
        },
        receive,
        send,
    )
    return events[0]["status"], b"".join(event["body"] for event in events[1:])


class UnseenCategoryTrainingTest(unittest.TestCase):
    def test_holdout_only_and_future_categories(self):
        # The API creates local data and artifact folders on import.
        with tempfile.TemporaryDirectory() as directory:
            result = subprocess.run(
                [sys.executable, str(Path(__file__).resolve()), "--isolated"],
                cwd=directory,
                capture_output=True,
                text=True,
                timeout=180,
                check=False,
            )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    async def check_training(self):
        import joblib
        import numpy as np
        import pandas as pd
        from sklearn.metrics import r2_score
        from sklearn.model_selection import train_test_split

        from backend.app.main import app

        _, holdout = train_test_split(list(range(30)), test_size=0.2, random_state=42)
        holdout_rows = set(holdout)
        csv = "usage,region,target\n" + "".join(
            f"{i},{'holdout-only' if i in holdout_rows else ('east' if i % 2 else 'west')},{3.5 * i + 2}\n"
            for i in range(30)
        )
        form = (
            b'--category-test\r\nContent-Disposition: form-data; name="file"; filename="usage.csv"\r\n'
            b'Content-Type: text/csv\r\n\r\n' + csv.encode("ascii") + b"\r\n--category-test--\r\n"
        )
        code, body = await request(
            app, "POST", "/api/datasets", form, b"multipart/form-data; boundary=category-test"
        )
        self.assertEqual(code, 200, body)
        experiment = {
            "name": "Unseen region",
            "dataset_id": json.loads(body)["id"],
            "target_column": "target",
            "task_type": "regression",
            "test_size": 0.2,
        }
        code, body = await request(
            app, "POST", "/api/experiments", json.dumps(experiment).encode(), b"application/json"
        )
        self.assertEqual(code, 200, body)
        experiment_id = json.loads(body)["id"]
        deadline = asyncio.get_running_loop().time() + 45
        while asyncio.get_running_loop().time() < deadline:
            code, body = await request(app, "GET", f"/api/experiments/{experiment_id}")
            self.assertEqual(code, 200, body)
            experiment = json.loads(body)
            if experiment["status"] in {"completed", "failed"}:
                break
            await asyncio.sleep(0.05)
        else:
            self.fail("Regression training did not finish before the deadline.")

        self.assertEqual(experiment["status"], "completed", experiment["error"])
        ridge = [run for run in experiment["runs"] if run["model_name"] == "Ridge Regression"]
        self.assertEqual(len(ridge), 1)
        run = ridge[0]
        self.assertEqual(run["metric_name"], "R2")
        code, artifact = await request(app, "GET", f"/api/runs/{run['id']}/download")
        self.assertEqual(code, 200)
        # This is the model trained by the isolated test, not a supplied artifact.
        model = joblib.load(io.BytesIO(artifact))
        encoder = model.named_steps["preprocess"].named_transformers_["categorical"].named_steps["encode"]
        self.assertCountEqual(encoder.categories_[0].tolist(), ["east", "west"])

        features = pd.DataFrame({"usage": holdout, "region": "holdout-only"})
        predictions = model.predict(features)
        self.assertTrue(np.isfinite(predictions).all())
        self.assertAlmostEqual(run["metric_value"], r2_score([3.5 * i + 2 for i in holdout], predictions))
        future = features.assign(region="new-region")
        np.testing.assert_allclose(model.predict(future), predictions)


if __name__ == "__main__":
    if sys.argv[1:] == ["--isolated"]:
        sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
        asyncio.run(UnseenCategoryTrainingTest().check_training())
    else:
        unittest.main()
