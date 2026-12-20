// Training uses short, built-in model and metric labels. Keep report text cells
// conservative: no arbitrary input, separators, or line breaks enter the CSV.
function labelCell(value) {
  return typeof value === "string" && /^[A-Za-z]/.test(value) && !/[^A-Za-z0-9 ._()-]/.test(value)
    ? value
    : "";
}

function numberCell(value) {
  return Number.isFinite(value) ? String(value) : "";
}

export function runMetricsCsv(runs) {
  const header = "model,metric,score,training_seconds";
  const rows = runs.map((run) => [
    labelCell(run.model_name),
    labelCell(run.metric_name),
    numberCell(run.metric_value),
    numberCell(run.training_seconds),
  ].join(","));
  return [header, ...rows, ""].join("\r\n");
}
