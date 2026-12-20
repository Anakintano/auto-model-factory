// These are the higher-is-better reference models emitted by the training API.
const references = new Map([
  ["classification", ["Baseline (most frequent class)", "F1 macro"]],
  ["regression", ["Baseline (mean target)", "R2"]],
]);

export function baselineComparisonLabels(experiment) {
  const labels = new Map();
  const reference = references.get(experiment?.task_type);
  if (!reference) return labels;

  const [name, metric] = reference;
  const candidates = experiment.runs.filter((run) =>
    run.experiment_id === experiment.id && run.metric_name === metric);
  const baselines = candidates.filter((run) => run.model_name === name);
  const baseline = baselines[0];
  if (baselines.length !== 1 || !Number.isFinite(baseline.metric_value)) return labels;

  for (const run of candidates) {
    if (run === baseline || !Number.isFinite(run.metric_value)) continue;
    const difference = run.metric_value - baseline.metric_value;
    if (!Number.isFinite(difference)) continue;
    if (difference === 0) {
      labels.set(run, "Matches baseline");
    } else {
      const magnitude = Math.abs(difference);
      const amount = magnitude < 0.0001 ? "Less than 0.0001" : magnitude.toFixed(4);
      labels.set(run, `${amount} ${difference > 0 ? "above" : "below"} baseline`);
    }
  }
  if (labels.size) labels.set(baseline, "Reference baseline for this experiment. Differences are in score units.");
  return labels;
}
