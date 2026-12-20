"""Exercise CSV upload and dataset lookup without external fixtures."""

import asyncio
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


async def request(app, method, path, body=b"", headers=()):
    messages = []

    async def receive():
        return {"type": "http.request", "body": body, "more_body": False}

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
            "headers": list(headers),
        },
        receive,
        send,
    )
    return messages[0]["status"], json.loads(b"".join(event["body"] for event in messages[1:]))


async def upload(app, filename, content):
    body = (
        b'--dataset-test\r\nContent-Disposition: form-data; name="name"\r\n\r\n'
        b'  Weather sample  \r\n--dataset-test\r\n'
        b'Content-Disposition: form-data; name="file"; filename="'
        + filename.encode("ascii")
        + b'"\r\nContent-Type: text/csv\r\n\r\n'
        + content
        + b"\r\n--dataset-test--\r\n"
    )
    return await request(
        app, "POST", "/api/datasets", body,
        [(b"content-type", b"multipart/form-data; boundary=dataset-test")],
    )


class DatasetUploadTest(unittest.TestCase):
    def test_dataset_routes(self):
        # Keep app-generated uploads, artifacts and SQLite away from the checkout.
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

    async def check_dataset_routes(self):
        from backend.app.main import app

        code, created = await upload(app, "weather.csv", b"temp,sky\n21,clear\n,cloudy\n20,clear\n")
        self.assertEqual(code, 200)
        self.assertEqual((created["name"], created["rows"], created["columns"]), ("Weather sample", 3, 2))

        code, detail = await request(app, "GET", f"/api/datasets/{created['id']}")
        self.assertEqual(code, 200)
        profile = detail.pop("profile")
        self.assertEqual(detail, created)
        self.assertEqual(profile, json.loads(created["profile_json"]))
        self.assertEqual([
            (column["name"], column["kind"], column["missing"], column["unique"])
            for column in profile
        ], [("temp", "numeric", 1, 2), ("sky", "categorical", 0, 2)])

        self.assertEqual(
            await upload(app, "headers-only.csv", b"temp,sky\n"),
            (400, {"detail": "The dataset is empty."}),
        )
        self.assertEqual(
            await request(app, "GET", "/api/datasets/999"),
            (404, {"detail": "Dataset not found."}),
        )
        code, dashboard = await request(app, "GET", "/api/dashboard")
        self.assertEqual(code, 200)
        self.assertEqual([dataset["id"] for dataset in dashboard["datasets"]], [created["id"]])


if __name__ == "__main__":
    if sys.argv[1:] == ["--isolated"]:
        sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
        asyncio.run(DatasetUploadTest().check_dataset_routes())
    else:
        unittest.main()
