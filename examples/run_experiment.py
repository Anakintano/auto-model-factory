"""Run a small local Auto Model Factory experiment without browser tools.

With the API running on port 8000:
  python examples/run_experiment.py toy.csv --target label --task classification --output best.joblib
After a wait timeout, continue with the printed experiment ID without retraining:
  python examples/run_experiment.py --resume 7 --output best.joblib
Use a small CSV with enough rows to train and test the selected task.
This example downloads the best-scoring artifact without loading it.
"""

import argparse
import json
import time
from pathlib import Path
from queue import Empty, Queue
from threading import Thread
from urllib.error import HTTPError
from urllib.request import ProxyHandler, Request, build_opener
from uuid import uuid4


# Bypass environment proxies for local requests.
OPENER = build_opener(ProxyHandler({}))
REQUEST_TIMEOUT = 15
MAX_CSV_BYTES = 5 * 1024 * 1024


def request_json(url, data=None, content_type="application/json", timeout=REQUEST_TIMEOUT):
    headers = {"Content-Type": content_type} if data is not None else {}
    with OPENER.open(Request(url, data=data, headers=headers), timeout=timeout) as response:
        return json.load(response)


def upload_dataset(api, source):
    with source.open("rb") as file:
        content = file.read(MAX_CSV_BYTES + 1)
    if len(content) > MAX_CSV_BYTES:
        raise ValueError("This example accepts CSV files up to 5 MiB.")
    boundary = uuid4().hex
    fields = (
        f"--{boundary}\r\n"
        'Content-Disposition: form-data; name="name"\r\n\r\n'
        f"{source.stem}\r\n"
        f"--{boundary}\r\n"
        'Content-Disposition: form-data; name="file"; filename="dataset.csv"\r\n'
        "Content-Type: text/csv\r\n\r\n"
    ).encode()
    body = fields + content + f"\r\n--{boundary}--\r\n".encode()
    return request_json(f"{api}/datasets", body, f"multipart/form-data; boundary={boundary}")


def wait_for_runs(api, experiment_id, seconds):
    deadline = time.monotonic() + seconds
    results = Queue(maxsize=1)
    timeout_message = f"Timed out waiting for experiment {experiment_id}. It may still be running."

    def poll():
        try:
            results.put((poll_for_runs(api, experiment_id, deadline), None))
        except Exception as error:
            results.put((None, error))

    # urllib's socket timeout limits inactivity, not the total response time.
    Thread(target=poll, daemon=True).start()
    try:
        runs, error = results.get(timeout=max(0, deadline - time.monotonic()))
    except Empty:
        raise TimeoutError(timeout_message) from None
    if time.monotonic() >= deadline:
        raise TimeoutError(timeout_message)
    if error is not None:
        raise error
    return runs


def poll_for_runs(api, experiment_id, deadline):
    while (remaining := deadline - time.monotonic()) > 0:
        result = request_json(
            f"{api}/experiments/{experiment_id}", timeout=min(remaining, REQUEST_TIMEOUT)
        )
        status = result["status"]
        if status == "completed":
            runs = result["runs"]
            if not runs:
                raise RuntimeError("The experiment completed without any model runs.")
            return runs
        if status == "failed":
            raise RuntimeError(result.get("error") or "Training failed.")
        if status not in {"queued", "running"}:
            raise RuntimeError(f"Unexpected experiment status: {status}")
        time.sleep(min(1, max(0, deadline - time.monotonic())))
    raise TimeoutError(f"Timed out waiting for experiment {experiment_id}. It may still be running.")


def main():
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("csv", type=Path, nargs="?", help="CSV for a new experiment")
    parser.add_argument("--target", help="Exact CSV target column name for a new experiment")
    parser.add_argument("--task", choices=("classification", "regression"))
    parser.add_argument("--resume", type=int, metavar="EXPERIMENT_ID", help="Wait for an existing experiment")
    parser.add_argument("--output", type=Path, required=True, help="New path for the downloaded .joblib")
    parser.add_argument("--port", type=int, default=8000, help="Local API port (default: 8000)")
    parser.add_argument("--wait", type=int, default=120, help="Training wait in seconds (default: 120)")
    args = parser.parse_args()
    if not 1 <= args.port <= 65535 or args.wait < 1:
        parser.error("--port must be in 1-65535 and --wait must be positive")
    if args.resume is None:
        if args.csv is None or args.target is None or args.task is None:
            parser.error("starting an experiment requires a CSV, --target, and --task")
        if args.csv.suffix.lower() != ".csv":
            parser.error("the input must be a .csv file")
    elif args.resume < 1 or any(value is not None for value in (args.csv, args.target, args.task)):
        parser.error("--resume requires a positive experiment ID and no CSV, --target, or --task")
    if args.output.exists() or not args.output.parent.is_dir():
        parser.error("--output must be a new path inside an existing directory")

    api = f"http://127.0.0.1:{args.port}/api"
    try:
        experiment_id = args.resume
        if experiment_id is None:
            dataset = upload_dataset(api, args.csv)
            experiment = request_json(
                f"{api}/experiments",
                json.dumps(
                    {
                        "name": args.csv.stem,
                        "dataset_id": dataset["id"],
                        "target_column": args.target,
                        "task_type": args.task,
                    }
                ).encode(),
            )
            experiment_id = experiment["id"]

        print(f"Waiting for experiment {experiment_id}...", flush=True)
        # The experiment endpoint returns the highest score first.
        best = wait_for_runs(api, experiment_id, args.wait)[0]
        download_url = f"{api}/runs/{best['id']}/download"
        with OPENER.open(download_url, timeout=REQUEST_TIMEOUT) as response:
            artifact = response.read()
        with args.output.open("xb") as file:
            file.write(artifact)
        score = f"{best['metric_name']}: {best['metric_value']:.4g}"
        print(f"Saved {best['model_name']} ({score}) to {args.output}")
    except HTTPError as exc:
        detail = exc.read(512).decode(errors="replace")
        parser.exit(1, f"API request failed (HTTP {exc.code}): {detail}\n")
    except (OSError, RuntimeError, ValueError, KeyError) as exc:
        parser.exit(1, f"Experiment client: {exc}\n")


if __name__ == "__main__":
    main()
