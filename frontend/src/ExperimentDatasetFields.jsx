import React, { useEffect, useState } from "react";

const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
const quantity = (value, singular) => `${value.toLocaleString()} ${singular}${value === 1 ? "" : "s"}`;

export default function ExperimentDatasetFields({ datasets }) {
  const [request, setRequest] = useState(null);
  const [result, setResult] = useState(null);
  const datasetId = request?.datasetId ?? "";
  const selectedDataset = datasets.find(({ id }) => String(id) === datasetId);
  const { rows, columns: columnCount } = selectedDataset ?? {};
  const hasDatasetShape = isCount(rows) && isCount(columnCount);
  const current = result?.request === request ? result : null;
  const columns = current?.columns ?? [];
  const status = !datasetId
    ? "Choose a dataset to see its columns."
    : !current
      ? "Loading columns…"
      : current.error
        ? "Could not load column names. Retry or choose another dataset."
        : "Choose the column you want to predict.";

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();

    async function loadColumns() {
      try {
        const response = await fetch(`/api/datasets/${encodeURIComponent(request.datasetId)}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Could not load dataset");

        const { profile } = await response.json();
        if (!Array.isArray(profile) || !profile.length || profile.some((column) => typeof column?.name !== "string" || !column.name)) {
          throw new Error("No valid columns");
        }
        if (!controller.signal.aborted) {
          setResult({ request, columns: profile.map(({ name }) => name) });
        }
      } catch {
        if (!controller.signal.aborted) {
          setResult({ request, error: true });
        }
      }
    }

    void loadColumns();
    return () => controller.abort();
  }, [request]);

  return (
    <>
      <label>Dataset
        <select name="dataset_id" value={datasetId} aria-describedby={selectedDataset ? "experiment-dataset-size" : undefined} required onChange={(event) => {
          const id = event.currentTarget.value;
          setRequest(id ? { datasetId: id } : null);
        }}>
          <option value="">Select dataset</option>
          {datasets.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      {selectedDataset && (
        <small id="experiment-dataset-size" role="status">
          {hasDatasetShape ? `${quantity(rows, "row")} · ${quantity(columnCount, "column")}` : "Dataset size unavailable."}
          {hasDatasetShape && columnCount === 1 && ". Training needs a feature column in addition to the target."}
        </small>
      )}
      <label>Target column
        <select key={datasetId} name="target_column" defaultValue="" aria-describedby="target-column-status" required>
          <option value="">Select target column</option>
          {columns.map((column) => <option key={column} value={column}>{column}</option>)}
        </select>
      </label>
      <small id="target-column-status" role="status">{status}</small>
      {current?.error && (
        <button type="button" className="text-button" onClick={() => setRequest({ datasetId })}>Retry loading columns</button>
      )}
    </>
  );
}
