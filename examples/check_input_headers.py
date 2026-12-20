"""Check local CSV header names against one run's upload-time feature hints.

    python examples/check_input_headers.py 7 candidate.csv

Requires GET /api/runs/{id}/metadata on the local API. The example reads only
the first CSV row and sends no CSV contents. It never opens a model artifact.
"""

import argparse
import csv
import json
from collections import Counter
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import ProxyHandler, build_opener


def main():
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("run_id", type=int, help="Numeric model run ID")
    parser.add_argument("csv", type=Path, help="Local prediction CSV with a header on its first row")
    parser.add_argument("--port", type=int, default=8000, help="Local API port (default: 8000)")
    args = parser.parse_args()
    if args.run_id < 1 or not 1 <= args.port <= 65535:
        parser.error("provide a positive run ID and a valid port")

    try:
        with args.csv.open(encoding="utf-8-sig", newline="") as file:
            header = next(csv.reader(file, strict=True), [])
        if not header or any(not col.strip() for col in header):
            parser.exit(1, "The CSV needs a nonblank first-row header.\n")
        duplicates = [name for name, count in Counter(header).items() if count > 1]
        if duplicates:
            parser.exit(1, f"Duplicate header names: {', '.join(map(repr, duplicates))}\n")

        url = f"http://127.0.0.1:{args.port}/api/runs/{args.run_id}/metadata"
        opener = build_opener(ProxyHandler({}))
        with opener.open(url, timeout=10) as response:
            metadata = json.load(response)
        if metadata["run_id"] != args.run_id:
            parser.exit(1, "The API response did not match the requested run ID.\n")
        hints = metadata["source_feature_columns"]
        if not hints:
            parser.exit(1, "This run has no upload-time feature hints to compare.\n")
        expected = [item["name"] for item in hints]
        print(f"Run {args.run_id}, target {metadata['target_column']!r}")
        print("Upload-time hints only: this does not check fitted features, types, or values.")
        missing = [name for name in expected if name not in header]
        extra = [name for name in header if name not in expected]
        if missing:
            print(f"Missing from header: {', '.join(map(repr, missing))}")
        if extra:
            print(f"Unexpected in header: {', '.join(map(repr, extra))}")
        if missing or extra:
            raise SystemExit(1)
        print("The header names match the upload-time hints.")
    except HTTPError as exc:
        if exc.code == 404:
            parser.exit(1, "No run metadata found. Check the run ID and local API version.\n")
        parser.exit(1, f"Local API request failed (HTTP {exc.code}).\n")
    except (OSError, ValueError, KeyError, csv.Error) as exc:
        parser.exit(1, f"Header check: {exc}\n")


if __name__ == "__main__":
    main()
