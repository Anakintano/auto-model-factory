import React, { useEffect, useRef, useState } from "react";
import "./experiment-details.css";

function describeResults(experiment, error) {
  if (!experiment) return error ? "" : "Loading results…";

  const { status, runs } = experiment;
  const phase = status === "running" ? "Training in progress." : `Training ${status}.`;
  if (runs.length === 0) {
    return `${phase} ${isTraining(status) ? "Waiting for the first model to finish." : "No fitted models were recorded."}`;
  }
  const models = runs.length === 1 ? "fitted model" : "fitted models";
  return `${phase} ${runs.length} ${models}.`;
}

const isTraining = (status) => status === "queued" || status === "running";

export default function ExperimentDetails({ id, onClose }) {
  const dialog = useRef(null);
  const [experiment, setExperiment] = useState(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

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

  return (
    <dialog ref={dialog} className="run-details" aria-labelledby="run-title" onClose={onClose}>
      <header className="modal-head">
        <div><span>EXPERIMENT RESULTS</span><h2 id="run-title">{experiment?.name || "Experiment details"}</h2></div>
        <button type="button" aria-label="Close experiment details" onClick={() => dialog.current.close()}>×</button>
      </header>
      <p role="status" aria-atomic="true">{describeResults(experiment, error)}</p>
      {error && (
        <div role="alert">{error} <button type="button" className="text-button" onClick={() => { setError(""); setAttempt(attempt + 1); }}>Retry</button></div>
      )}
      {experiment && <>
        <p>{experiment.task_type} · Target: {experiment.target_column}</p>
        {experiment.error && <p>Training error: {experiment.error}</p>}
        {experiment.runs.length > 0 && (
          <>
            <h3>Fitted models</h3>
            <p>Highest score first. Each download is a fitted model pipeline.</p>
            <ol>{experiment.runs.map((run) => (
              <li key={run.id}>
                <strong>{run.model_name}</strong>
                <span>{run.metric_name}: {Number.isFinite(run.metric_value) ? run.metric_value.toFixed(4) : "Unavailable"}</span>
                {run.artifact_path && Number.isSafeInteger(run.id) && run.id > 0
                  ? <a href={`/api/runs/${run.id}/download`} download aria-label={`Download ${run.model_name}`}>Download model</a>
                  : <span>No artifact available</span>}
              </li>
            ))}</ol>
          </>
        )}
      </>}
    </dialog>
  );
}
