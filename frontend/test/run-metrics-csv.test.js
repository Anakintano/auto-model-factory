import assert from "node:assert/strict";
import test from "node:test";
import { runMetricsCsv } from "../src/run-metrics-csv.js";

test("exports only the aggregate metrics in displayed order and full precision", () => {
  const runs = [
    {
      model_name: "Ridge Regression",
      metric_name: "R2",
      metric_value: 0.123456,
      training_seconds: 0,
      artifact_path: "artifacts/model.joblib",
      feature_importance_json: '[{"name":"internal_column","value":0.9}]',
      dataset_id: 42,
    },
    { model_name: "Random Forest", metric_name: "R2", metric_value: -0.05, training_seconds: 1.75 },
  ];
  assert.equal(runMetricsCsv(runs),
    "model,metric,score,training_seconds\r\nRidge Regression,R2,0.123456,0\r\nRandom Forest,R2,-0.05,1.75\r\n");
});

test("uses blank fields for missing numbers and labels outside the report's plain-text format", () => {
  const rows = [
    { model_name: "Custom model, beta", metric_name: "F1 macro", metric_value: null, training_seconds: "1.2" },
    { model_name: "Gradient Boosting", metric_name: "R2", metric_value: 0, training_seconds: Infinity },
  ];
  assert.equal(runMetricsCsv(rows),
    "model,metric,score,training_seconds\r\n,F1 macro,,\r\nGradient Boosting,R2,0,\r\n");
});

test("produces just the header when no runs are available", () => {
  assert.equal(runMetricsCsv([]), "model,metric,score,training_seconds\r\n");
});
