"""Exercise classification training and artifact persistence on a synthetic CSV."""

import asyncio
import io
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


async def request(app, method, path, data=b"", content_type=None):
    messages = []

    async def receive():
        return {"type": "http.request", "body": data, "more_body": False}

    async def send(message):
        messages.append(message)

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
    return messages[0]["status"], b"".join(event["body"] for event in messages[1:])


class ClassificationTrainingTest(unittest.TestCase):
    def test_classification_run_persists_score_and_pipeline(self):
        # The API creates its SQLite database and artifact directories on import.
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

    async def check_classification_run(self):
        import joblib
        import pandas as pd
        from sklearn.model_selection import train_test_split

        from backend.app.main import app

        train, holdout = train_test_split(list(range(30)), test_size=0.2, random_state=42)
        minority_rows = set(train[:2]) | set(holdout[:3])
        # A constant feature forces a majority prediction. It gets half the
        # holdout correct, so accuracy is 1/2 but macro F1 is 1/3.
        csv = "feature,target\n" + "".join(
            f"1,{'minority' if index in minority_rows else 'majority'}\n" for index in range(30)
        )
        body = (
            b'--training-test\r\nContent-Disposition: form-data; name="file"; filename="labels.csv"\r\n'
            b'Content-Type: text/csv\r\n\r\n' + csv.encode("ascii") + b"\r\n--training-test--\r\n"
        )
        code, content = await request(
            app, "POST", "/api/datasets", body, b"multipart/form-data; boundary=training-test"
        )
        self.assertEqual(code, 200, content)
        experiment = {
            "name": "Constant feature",
            "dataset_id": json.loads(content)["id"],
            "target_column": "target",
            "task_type": "classification",
            "test_size": 0.2,
        }
        code, content = await request(
            app, "POST", "/api/experiments", json.dumps(experiment).encode(), b"application/json"
        )
        self.assertEqual(code, 200, content)
        queued = json.loads(content)
        self.assertEqual(queued["status"], "queued")
        deadline = asyncio.get_running_loop().time() + 45
        while asyncio.get_running_loop().time() < deadline:
            code, content = await request(app, "GET", f"/api/experiments/{queued['id']}")
            self.assertEqual(code, 200, content)
            status = json.loads(content)
            if status["status"] in {"completed", "failed"}:
                break
            await asyncio.sleep(0.05)
        else:
            self.fail("Classification training did not finish before the deadline.")

        self.assertEqual(status["status"], "completed", status["error"])
        self.assertEqual(status["progress"], 100)
        self.assertEqual(status["metric"], "f1_macro")
        logistic = [run for run in status["runs"] if run["model_name"] == "Logistic Regression"]
        self.assertEqual(len(logistic), 1)
        run = logistic[0]
        self.assertEqual(run["experiment_id"], queued["id"])
        self.assertEqual(run["metric_name"], "F1 macro")
        self.assertAlmostEqual(run["metric_value"], 1 / 3)

        code, model_bytes = await request(app, "GET", f"/api/runs/{run['id']}/download")
        self.assertEqual(code, 200)
        # Load only the artifact this isolated test just created.
        trained_pipeline = joblib.load(io.BytesIO(model_bytes))
        features = pd.DataFrame({"feature": [1] * len(holdout)})
        self.assertEqual(trained_pipeline.predict(features).tolist(), ["majority"] * len(holdout))


if __name__ == "__main__":
    if sys.argv[1:] == ["--isolated"]:
        sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
        asyncio.run(ClassificationTrainingTest().check_classification_run())
    else:
        unittest.main()
