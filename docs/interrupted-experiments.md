# Diagnose an interrupted experiment

Closing the browser or timing out while polling does not, by itself, stop training. Training runs in a daemon thread in the API process. If that process stops, the thread stops too; a replacement process does not restart the experiment.

## Check without changing state

1. Confirm whether the API process actually restarted. Check the terminal that ran Uvicorn or, for Compose, run `docker compose logs --tail 50 api` from the checkout. A status that has not changed for a while is not proof of an interruption.
2. Read the experiment from the local API. Replace `7` with the experiment ID; if needed, find it at `/api/experiments`.

```sh
api=http://127.0.0.1:8000
experiment_id=7
curl -fsS "$api/api/experiments/$experiment_id"
```

3. If the owning process stopped and the old experiment still says `queued` or `running`, that status is the last saved state. `runs` can contain results from models that already finished; it is not evidence that training is still active or that all models completed. A `failed` experiment instead records its error in `error`.

## Keep the original record

Leave the old experiment and its files in place. If you decide to train again, start a **new experiment** in the dashboard. Reuse the uploaded dataset if its CSV is still present, and use `target_column`, `task_type`, and `test_size` from the old response to reconstruct its settings. If the dashboard does not offer that test size, set it when deliberately creating a new experiment through the API. The new experiment gets a different ID. The checks above do not retry training or delete anything.
