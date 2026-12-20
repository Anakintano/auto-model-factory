import React, { useEffect, useRef, useState } from "react";
import { baselineComparisonLabels } from "./baseline-comparisons";
import "./experiment-details.css";
import { runMetricsCsv } from "./run-metrics-csv";

const isTraining = (status) => status === "queued" || status === "running";

function runTime(run) {
  return Number.isFinite(run.training_seconds) && run.training_seconds >= 0 ? run.training_seconds : null;
}

function formatRunTime(run) {
  const seconds = runTime(run);
  if (seconds === null) return "Unavailable";
  if (seconds > 0 && seconds < 0.001) {
    const milliseconds = seconds * 1000;
    return milliseconds < 0.001 ? "<0.001 ms" : `${milliseconds.toFixed(3)} ms`;
  }

  const milliseconds = Math.round(seconds * 1000);
  if (!Number.isSafeInteger(milliseconds) || milliseconds < 60000) return `${seconds.toFixed(3)} s`;
  const minutes = Math.floor(milliseconds / 60000);
  return `${minutes} min ${((milliseconds % 60000) / 1000).toFixed(3)} s`;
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
    async function load() {
      try {
        const response = await fetch(`/api/experiments/${id}`, { signal: controller.signal });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (data.id !== id || !Array.isArray(data.runs)) throw new Error();
        if (controller.signal.aborted) return;
        setExperiment(data);
        setError("");
        if (isTraining(data.status)) timer = setTimeout(load, 3000);
      } catch {
        if (!controller.signal.aborted) setError("Could not load the latest results.");
      }
    }
    load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [id, attempt]);

  // The API sends highest scores first. Reorder only the view, not the payload.
  const runs = experiment?.runs ?? [];
  const displayedRuns = sortBy === "time" ? [...runs].sort(byShortestTime) : runs;

  const comparisons = baselineComparisonLabels(experiment);
  const scoreLeaders = sortBy === "time" ? highestScoreRuns(experiment) : null;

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
            {scoreLeaders?.size > 0 && <p>Highest-score labels use the unrounded scores.</p>}
            <ol>{displayedRuns.map((run) => (
              <li key={run.id}>
                <strong>{run.model_name}</strong>
                {scoreLeaders?.has(run) && (
                  <span><strong>{scoreLeaders.size > 1 ? "Tied highest recorded score" : "Highest recorded score"}</strong></span>
                )}
                <span>
                  {run.metric_name}: {Number.isFinite(run.metric_value) ? run.metric_value.toFixed(4) : "Unavailable"}
                  {comparisons.has(run) && ` · ${comparisons.get(run)}`}
                </span>
                <span>Run time: {formatRunTime(run)}</span>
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


function highestScoreRuns(experiment) {
  const leaders = new Set();
  if (experiment?.status !== "completed") return leaders;
  const metric = { classification: "F1 macro", regression: "R2" }[experiment.task_type];
  if (!metric) return leaders;

  const scoredRuns = experiment.runs.filter((run) =>
    run.experiment_id === experiment.id && run.metric_name === metric && Number.isFinite(run.metric_value));
  if (scoredRuns.length < 2) return leaders;

  const highest = scoredRuns.reduce((best, run) => Math.max(best, run.metric_value), -Infinity);
  for (const run of scoredRuns) {
    if (run.metric_value === highest) leaders.add(run);
  }
  return leaders;
}
