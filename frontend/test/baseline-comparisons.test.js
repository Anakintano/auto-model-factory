import assert from "node:assert/strict";
import test from "node:test";
import { baselineComparisonLabels } from "../src/baseline-comparisons.js";

const run = (model_name, metric_value, extras = {}) =>
  Object.freeze({ experiment_id: 7, metric_name: "R2", model_name, metric_value, ...extras });
const experiment = (runs, task_type = "regression") => ({ id: 7, task_type, runs: Object.freeze(runs) });

test("labels same-metric scores without mutating the runs, including negative and tiny differences", () => {
  const baseline = run("Baseline (mean target)", -0.2);
  const above = run("Random Forest", 0.1);
  const below = run("Ridge Regression", -0.45);
  const tied = run("Gradient Boosting", -0.2);
  const tiny = run("Another fitted model", -0.19998);
  const data = experiment([above, baseline, tied, below, tiny]);
  const labels = baselineComparisonLabels(data);
  assert.match(labels.get(baseline), /Reference baseline/);
  assert.equal(labels.get(above), "0.3000 above baseline");
  assert.equal(labels.get(below), "0.2500 below baseline");
  assert.equal(labels.get(tied), "Matches baseline");
  assert.equal(labels.get(tiny), "Less than 0.0001 above baseline");
  assert.deepEqual(data.runs, [above, baseline, tied, below, tiny]);
});

test("accepts the reported classification reference and ignores other metrics and experiments", () => {
  const metric_name = "F1 macro";
  const baseline = run("Baseline (most frequent class)", 0.7, { metric_name });
  const model = run("Logistic Regression", 0.6, { metric_name });
  const differentExperiment = run("Random Forest", 0.9, { metric_name, experiment_id: 8 });
  const differentMetric = run("Another model", 0.8);
  const missing = run("No score", null, { metric_name });
  const labels = baselineComparisonLabels(experiment([
    baseline, model, differentExperiment, differentMetric, missing,
  ], "classification"));
  assert.equal(labels.size, 2);
  assert.equal(labels.get(model), "0.1000 below baseline");
});

test("does not guess if the baseline is missing, nonnumeric, ambiguous, or for a different task", () => {
  const baseline = run("Baseline (mean target)", -0.2);
  const model = run("Ridge Regression", 0.1);
  for (const data of [
    null, experiment([model]), experiment([baseline]),
    experiment([model, run("Baseline (mean target)", null)]),
    experiment([model, baseline, run("Baseline (mean target)", 0.4)]),
    experiment([model, baseline], "classification"),
    experiment([model, run("Baseline (mean target)", -0.2, { experiment_id: 8 })]),
  ]) assert.equal(baselineComparisonLabels(data).size, 0);
});
