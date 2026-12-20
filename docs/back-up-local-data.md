# Back up and restore local data

Keep `data/`, `uploads/`, and `artifacts/` together. `data/automl.db` stores the dataset and experiment records, but the uploaded CSVs and trained models are separate files. Copying the database alone leaves its file references incomplete.

## Make a consistent backup

Wait for experiments to finish, then stop the API before copying. For Compose, run `docker compose stop api` from the checkout; for a local run, stop Uvicorn. Stop any other API process using the same folders. All three directories are under the checkout for both setup methods.

Save this standard-library helper as `copy_factory_state.py`:

```python
from pathlib import Path
from shutil import copytree
from sys import argv

if len(argv) != 3:
    raise SystemExit('Usage: python copy_factory_state.py SOURCE DESTINATION')

source, destination = (Path(value).resolve() for value in argv[1:])
folders = ('data', 'uploads', 'artifacts')
if not (source / 'data' / 'automl.db').is_file() or not all(
    (source / folder).is_dir() for folder in folders
):
    raise SystemExit('Source must contain the database and all three state folders.')
if destination.is_relative_to(source):
    raise SystemExit('Choose a destination outside the source folder.')
if any((destination / folder).exists() for folder in folders):
    raise SystemExit('Destination already contains app state; choose a fresh location.')

destination.mkdir(parents=True, exist_ok=True)
for folder in folders:
    copytree(source / folder, destination / folder)
```

From the original checkout, run `python copy_factory_state.py . ../factory-backup`. Keep the backup private: it includes your original datasets and trained models. If the copy fails partway, use an empty destination on the next attempt.

## Restore without overwriting

Prepare a fresh checkout at the same app revision, without starting the API yet. From the folder with the helper, run `python copy_factory_state.py ../factory-backup ../factory-restored`, where `factory-restored` is the fresh checkout. Start the restored API using the same setup and platform as the original, from that new checkout. Check that a saved dataset and an experiment appear in the dashboard and that one of your existing model artifacts still downloads.
