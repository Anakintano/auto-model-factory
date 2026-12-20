"""Preview or update a dataset's display name on the local API.

    python examples/rename_dataset.py 7 "December batch" --dry-run
    python examples/rename_dataset.py 7 "December batch" --apply

The change requires an API that supports PATCH /api/datasets/{id}.
The uploaded CSV, profile, and experiment history stay unchanged.
"""

import argparse
import json
from urllib.error import HTTPError
from urllib.request import ProxyHandler, Request, build_opener


def main():
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("dataset_id", type=int, help="Dataset ID from the local dashboard API")
    parser.add_argument("name", help="New display name")
    parser.add_argument("--port", type=int, default=8000, help="Local API port (default: 8000)")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true", help="Preview only (default)")
    mode.add_argument("--apply", action="store_true", help="Apply the rename instead of previewing")
    args = parser.parse_args()
    name = args.name.strip()
    if args.dataset_id < 1 or not name or not 1 <= args.port <= 65535:
        parser.error("provide a positive dataset ID, a nonblank name, and a valid port")

    url = f"http://127.0.0.1:{args.port}/api/datasets/{args.dataset_id}"
    opener = build_opener(ProxyHandler({}))
    try:
        with opener.open(url, timeout=10) as response:
            current = json.load(response)["name"]
        if current == name:
            print(f"Dataset {args.dataset_id} already has the requested name.")
            return
        change = f"Dataset {args.dataset_id}: {current!r} -> {name!r}"
        if not args.apply:
            print(f"Preview: {change}. Use --apply to save it.")
            return

        request = Request(
            url,
            method="PATCH",
            data=json.dumps({"name": name}).encode(),
            headers={"Content-Type": "application/json"},
        )
        with opener.open(request, timeout=10) as response:
            saved = json.load(response)
        if saved["id"] != args.dataset_id or saved["name"] != name:
            parser.exit(1, "The API did not confirm the requested display name.\n")
        print(change)
    except HTTPError as exc:
        if exc.code == 404:
            parser.exit(1, f"Dataset {args.dataset_id} was not found.\n")
        if exc.code == 405:
            parser.exit(1, "This local API does not support dataset renaming.\n")
        parser.exit(1, f"Local API request failed (HTTP {exc.code}).\n")
    except (OSError, ValueError, KeyError) as exc:
        parser.exit(1, f"Dataset rename: {exc}\n")


if __name__ == "__main__":
    main()
