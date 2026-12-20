"""Check a running dashboard and its API proxy without writing data."""

import argparse
import json
import sys
from urllib.request import urlopen


def read_url(base_url, path):
    try:
        with urlopen(f"{base_url}{path}", timeout=5) as response:
            return response.read()
    except OSError as exc:
        raise RuntimeError(f"GET {path}: {exc}") from exc


def check(base_url):
    if b'id="root"' not in read_url(base_url, "/"):
        raise RuntimeError("GET / did not return the dashboard shell")

    health = json.loads(read_url(base_url, "/api/health"))
    if not isinstance(health, dict) or health.get("status") != "ok":
        raise RuntimeError("GET /api/health did not report status 'ok'")

    dashboard = json.loads(read_url(base_url, "/api/dashboard"))
    if not isinstance(dashboard, dict) or not all(
        isinstance(dashboard.get(key), list) for key in ("datasets", "experiments")
    ):
        raise RuntimeError("GET /api/dashboard did not return datasets and experiments")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "base_url", nargs="?", default="http://127.0.0.1:5173", help="Frontend URL"
    )
    args = parser.parse_args()
    try:
        check(args.base_url.rstrip("/"))
    except (RuntimeError, ValueError) as exc:
        print(f"Smoke check failed: {exc}", file=sys.stderr)
        return 1
    print("Dashboard, API health, and dashboard data are reachable.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
