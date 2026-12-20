import React, { useEffect, useRef, useState } from "react";
import "./experiment-details.css";
import { runMetricsCsv } from "./run-metrics-csv";

const isTraining = (status) => status === "queued" || status === "running";

function runTime(run) {
  return Number.isFinite(run.training_seconds) && run.training_seconds >= 0 ? run.training_seconds : null;
}

function byShortestTime(first, second) {
  const a = runTime(first);
  const b = runTime(second);
  return a === b ? 0 : (a ?? Infinity) - (b ?? Infinity);
}

export default function ExperimentDetails({ id, onClose }) {
  const dialog = useRef(null);
  const [experiment, setExperiment] = useState(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [sortBy, setSortBy] = useState("score");

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    let retryAvailable = false;
    async function load() {
      let transientFailure = true; // fetch itself can reject before an HTTP status is available.
      try {
        const response = await fetch(`/api/experiments/${id}?include_split=true`, { signal: controller.signal });
        transientFailure = response.status >= 500 && response.status < 600;
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (data.id !== id || !Array.isArray(data.runs)) throw new Error();
        if (controller.signal.aborted) return;
        setExperiment(data);
        setError("");
        retryAvailable = isTraining(data.status);
        if (retryAvailable) timer = setTimeout(load, 3000);
      } catch {
        if (controller.signal.aborted) return;
        if (transientFailure && retryAvailable) {
          // One retry protects the last good active view without continuing after persistent failures.
          retryAvailable = false;
          timer = setTimeout(load, 3000);
        } else {
          setError("Could not load the latest results.");
        }
      }
    }
    load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [id, attempt]);

  // The API sends highest scores first. Reorder only the view, not the payload.
  const runs = experiment?.runs ?? [];
  const displayedRuns = sortBy === "time" ? [...runs].sort(byShortestTime) : runs;

  return (
    <dialog ref={dialog} className="run-details" aria-labelledby="run-title" onClose={onClose}>
      <header className="modal-head">
        <div><span>EXPERIMENT RESULTS</span><h2 id="run-title">{experiment?.name || "Experiment details"}</h2></div>
        <button type="button" aria-label="Close experiment details" onClick={() => dialog.current.close()}>×</button>
      </header>
      {!experiment && !error && <p role="status">Loading results…</p>}
      {error && (
        <div role="alert">{error} <button type="button" className="text-button" onClick={() => { setError(""); setAttempt(attempt + 1); }}>Retry</button></div>
      )}
      <SplitEstimate estimate={experiment?.split_estimate} />
      {experiment && <>
        <p><strong>{experiment.status}</strong> · {experiment.task_type} · Target: {experiment.target_column}</p>
        {experiment.error && <p>Training error: {experiment.error}</p>}
        {experiment.runs.length > 0 ? (
          <>
            <h3>Fitted models</h3>
            <p>
              Model downloads contain fitted pipelines.{" "}
              <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(runMetricsCsv(experiment.runs))}`}
                download={`experiment-${experiment.id}-metrics.csv`}>Download metrics CSV</a>
            </p>
            <label className="run-order">
              Sort by
              <select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
                <option value="score">Highest score</option>
                <option value="time">Shortest run time</option>
              </select>
            </label>
            <ol>{displayedRuns.map((run) => (
              <li key={run.id}>
                <strong>{run.model_name}</strong>
                <span>{run.metric_name}: {Number.isFinite(run.metric_value) ? run.metric_value.toFixed(4) : "Unavailable"}</span>
                <span>Run time: {runTime(run) === null ? "Unavailable" : `${runTime(run).toFixed(3)} s`}</span>
                {run.artifact_path && Number.isSafeInteger(run.id) && run.id > 0
                  ? <a href={`/api/runs/${run.id}/download`} download aria-label={`Download ${run.model_name}`}>Download model</a>
                  : <span>No artifact available</span>}
              </li>
            ))}</ol>
          </>
        ) : <p>{isTraining(experiment.status) ? "Waiting for the first model to finish." : "No fitted models were recorded."}</p>}
      </>}
    </dialog>
  );
}


function SplitEstimate({ estimate }) {
  if (!estimate) return null;
  const { labeled_rows: labeled, training_rows: training, holdout_rows: holdout } = estimate;
  if (![labeled, training, holdout].every((count) => Number.isSafeInteger(count) && count >= 0) ||
      training + holdout !== labeled) return null;

  return (
    <p>
      <strong>Estimated data split:</strong>{" "}
      {labeled.toLocaleString()} labeled rows · {training.toLocaleString()} training · {holdout.toLocaleString()} holdout.
    </p>
  );
}
