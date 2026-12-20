# Reading model scores

Auto Model Factory fits each model in an experiment on the same training rows, then scores predictions on the same held-out test rows. **Higher is better within an experiment.**

| Task | Score | What it measures |
| --- | --- | --- |
| Classification | F1 macro (`F1 macro`) | F1 is the harmonic mean of precision and recall. Macro averaging gives each class used in the score the same weight, even when some classes have fewer examples. The score is between 0 and 1. |
| Regression | R² (`R2`) | For test targets that vary, 1 means perfect predictions, 0 means matching a constant prediction of the test-set mean, and negative values mean doing worse than that baseline. |

## What the split does

The trainer in [the backend](../backend/app/main.py) drops rows with a missing target, then uses one shuffled train/test split with the chosen `test_size` and `random_state=42`. It does not stratify by label or run cross-validation. Preprocessing is fitted on the training rows. With small or imbalanced datasets, check that rare labels have enough examples; the split does not guarantee every label appears in both sets.

## Compare runs fairly

1. Prefer comparing models within the same completed experiment. To compare across experiments, keep the CSV rows **and their order**, target column, task, and test size the same.
2. Don't compare F1 macro to R² or scores from different test sets directly. Treat a small lead on one split as tentative.

## See the scores in the API

With the API running on port 8000, list experiments, then fetch the one you want. Replace `1` with its `id`.

```sh
curl -fsS http://localhost:8000/api/experiments
experiment_id=1
curl -fsS "http://localhost:8000/api/experiments/$experiment_id"
```

Wait for `status` to be `completed`. Compare `model_name`, `metric_name`, and `metric_value` in `runs`. The experiment endpoint returns runs from highest score to lowest.
