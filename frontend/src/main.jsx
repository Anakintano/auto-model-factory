import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ArrowUpRight,
  Boxes,
  ChevronDown,
  Database,
  Download,
  Layers3,
  Plus,
  Search,
  Sparkles,
  Upload,
  Zap,
} from "lucide-react";
import ExperimentDetails from "./ExperimentDetails";
import "./styles.css";

const api = "";
const testSizes = [0.2, 0.25, 0.3];

function App() {
  const [dashboard, setDashboard] = useState({
    datasets: [],
    experiments: [],
    modelCount: 0,
    completedExperiments: 0,
  });
  const [selected, setSelected] = useState(null);
  const resultsOpener = React.useRef(null);
  const experimentsHeading = React.useRef(null);
  const [tab, setTab] = useState("overview");
  const [modal, setModal] = useState(null);
  const [experimentPreset, setExperimentPreset] = useState(null);
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const response = await fetch(`${api}/api/dashboard`);
    if (response.ok) setDashboard(await response.json());
  }

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 3000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  function openExperiment(id, opener) {
    resultsOpener.current = opener;
    setSelected(id);
  }

  function closeExperimentResults() {
    const opener = resultsOpener.current;
    resultsOpener.current = null;
    setSelected(null);
    // Native dialog close restores focus when the invoking row is still connected.
    if (opener?.isConnected === false) experimentsHeading.current?.focus();
  }

  function openExperimentForm(preset = null) {
    setExperimentPreset(preset);
    setModal("experiment");
  }

  function reuseExperimentSettings(experiment) {
    resultsOpener.current = null;
    const datasetAvailable = dashboard.datasets.some(({ id }) => id === experiment.dataset_id);
    openExperimentForm({
      datasetId: datasetAvailable ? experiment.dataset_id : "",
      targetColumn: datasetAvailable ? experiment.target_column : "",
      taskType: experiment.task_type,
      testSize: experiment.test_size,
      datasetAvailable,
    });
    setSelected(null);
  }

  const selectedTestSize = experimentPreset?.testSize;
  const testSizeOptions = Number.isFinite(selectedTestSize) && !testSizes.includes(selectedTestSize)
    ? [...testSizes, selectedTestSize].sort((first, second) => first - second)
    : testSizes;

  async function uploadDataset(event) {
    event.preventEvent?.();
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    const response = await fetch(`${api}/api/datasets`, {
      method: "POST",
      body: data,
    });
    setBusy(false);
    if (!response.ok) {
      setToast(await response.text());
      return;
    }
    await refresh();
    setModal(null);
    form.reset();
    setToast("Dataset uploaded successfully");
  }

  async function launchExperiment(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    const response = await fetch(`${api}/api/experiments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: form.get("name"),
        dataset_id: Number(form.get("dataset_id")),
        target_column: form.get("target_column"),
        task_type: form.get("task_type"),
        test_size: Number(form.get("test_size")),
      }),
    });
    setBusy(false);
    if (!response.ok) {
      setToast(await response.text());
      return;
    }
    await refresh();
    setModal(null);
    setToast("Training started");
  }

  const modelsOnly = tab === "models";
  const visibleExperiments = modelsOnly
    ? dashboard.experiments.filter(({ status }) => status === "completed")
    : dashboard.experiments.slice(0, 5);

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><Sparkles size={18} /></div>
          <span>Model Factory</span>
        </div>

        <nav>
          <button className={`nav-item${modelsOnly ? "" : " active"}`} aria-label="Workspace" onClick={() => setTab("overview")}><Boxes size={18} aria-hidden="true" /><span>Workspace</span></button>
          <button className="nav-item" onClick={() => setModal("dataset")}><Database size={18} /><span>Datasets</span><b>{dashboard.datasets.length}</b></button>
          <button className="nav-item" onClick={() => setTab("runs")}><Activity size={18} /><span>Experiments</span></button>
          <button className={`nav-item${modelsOnly ? " active" : ""}`} aria-label="Models" aria-controls="experiment-panel" aria-current={modelsOnly ? "page" : undefined} onClick={() => setTab("models")}><Layers3 size={18} aria-hidden="true" /><span>Models</span></button>
        </nav>

        <div className="sidebar-bottom">
          <div className="usage-card">
            <div className="usage-head"><span>Compute</span><strong>Local</strong></div>
            <div className="usage-track"><div /></div>
            <small>{dashboard.modelCount} trained models</small>
          </div>
          <div className="profile">
            <div className="avatar">AM</div>
            <div><strong>Personal workspace</strong><small>Local instance</small></div>
          </div>
        </div>
      </aside>

      <main>
        <header className="topbar">
          <div>
            <div className="breadcrumb">Workspace <span>/</span> {modelsOnly ? "Models" : "Overview"}</div>
            <h1>Good morning</h1>
          </div>
          <div className="header-actions">
            <button className="icon-button" aria-label="Search"><Search size={18} /></button>
            <button className="primary" onClick={() => openExperimentForm()}><Plus size={17} /> New experiment</button>
          </div>
        </header>

        <div className="content">
          <section className="stats-grid">
            <StatCard label="Datasets" value={dashboard.datasets.length} icon={<Database />} tone="blue" />
            <StatCard label="Experiments" value={dashboard.experiments.length} icon={<Activity />} tone="violet" />
            <StatCard label="Models trained" value={dashboard.modelCount} icon={<Boxes />} tone="emerald" />
            <StatCard label="Completed" value={dashboard.completedExperiments} icon={<Zap />} tone="amber" />
          </section>

          {!modelsOnly && <section className="panel hero-panel">
            <div className="hero-copy">
              <div className="eyebrow"><span /> AUTO MODEL FACTORY</div>
              <h2>Turn data into <em>production-ready</em> models.</h2>
              <p>Configure an experiment, train a benchmark suite, and export the best performing model.</p>
              <div className="hero-actions">
                <button className="primary" onClick={() => setModal("dataset")}><Upload size={17} /> Upload dataset</button>
                <button className="secondary" onClick={() => openExperimentForm()}>Launch experiment <ArrowUpRight size={16} /></button>
              </div>
            </div>
            <div className="visual">
              <div className="orb orb-one" />
              <div className="orb orb-two" />
              <div className="pipeline-card">
                <div className="pipeline-head"><span>Training pipeline</span><b>Live</b></div>
                {[["Data", "CSV"], ["Prep", "Auto"], ["Train", "3 models"]].map(([title, detail], index) => (
                  <div className="pipeline-row" key={title}>
                    <div className={`pipeline-icon step-${index}`}>{index + 1}</div>
                    <div><strong>{title}</strong><small>{detail}</small></div>
                    {index < 2 && <ChevronDown size={15} />}
                  </div>
                ))}
              </div>
            </div>
          </section>}

          <section className="lower-grid">
            <div id="experiment-panel" className="panel experiments-panel">
              <div className="panel-head">
                <div>
                  <h3 ref={experimentsHeading} tabIndex={-1}>{modelsOnly ? "Models from completed experiments" : "Recent experiments"}</h3>
                  <p>{modelsOnly ? "Open a result to see fitted models and available downloads." : "Latest training runs"}</p>
                </div>
                {modelsOnly ? (
                  <button type="button" className="text-button" onClick={() => setTab("overview")}>Back to experiments</button>
                ) : (
                  <button className="text-button" onClick={() => setTab("runs")}>View all <ArrowUpRight size={14} /></button>
                )}
              </div>
              <ExperimentTable experiments={visibleExperiments} onSelect={openExperiment} modelsOnly={modelsOnly} />
            </div>

            <div className="panel dataset-panel">
              <div className="panel-head">
                <div><h3>Datasets</h3><p>Your uploaded data</p></div>
                <button className="icon-button small" onClick={() => setModal("dataset")}><Plus size={16} /></button>
              </div>
              <DatasetList datasets={dashboard.datasets} />
            </div>
          </section>
        </div>
      </main>

      {modal === "dataset" && (
        <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setModal(null)}>
          <form className="modal" onSubmit={uploadDataset}>
            <div className="modal-head"><div><span>DATA SOURCE</span><h2>Upload a dataset</h2></div><button type="button" onClick={() => setModal(null)}>×</button></div>
            <label>Dataset name<input name="name" placeholder="Customer churn" /></label>
            <label>CSV file<input name="file" type="file" accept=".csv" required /></label>
            <button className="primary wide" disabled={busy}>{busy ? "Uploading..." : "Upload dataset"}</button>
          </form>
        </div>
      )}

      {modal === "experiment" && (
        <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setModal(null)}>
          <form className="modal" onSubmit={launchExperiment}>
            <div className="modal-head"><div><span>NEW TRAINING RUN</span><h2>Create experiment</h2></div><button type="button" onClick={() => setModal(null)}>×</button></div>
            {experimentPreset && <p>{experimentPreset.datasetAvailable
              ? "Review the copied settings before starting a new run."
              : "The original dataset is unavailable. Choose a dataset and target column before starting."}</p>}
            <label>Experiment name<input name="name" placeholder="Churn benchmark" autoFocus={Boolean(experimentPreset)} required /></label>
            <label>Dataset<select name="dataset_id" defaultValue={experimentPreset?.datasetId ?? ""} required><option value="">Select dataset</option>{dashboard.datasets.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label>Target column<input name="target_column" placeholder="Exact CSV column name" defaultValue={experimentPreset?.targetColumn ?? ""} required /></label>
            <div className="field-row">
              <label>Task<select name="task_type" defaultValue={experimentPreset?.taskType ?? "classification"}><option value="classification">Classification</option><option value="regression">Regression</option></select></label>
              <label>Test size<select name="test_size" defaultValue={selectedTestSize ?? 0.2}>{testSizeOptions.map((value) => (
                <option key={value} value={value}>{value.toLocaleString(undefined, { style: "percent", maximumFractionDigits: 4 })}</option>
              ))}</select></label>
            </div>
            <button className="primary wide" disabled={busy || !dashboard.datasets.length}>{busy ? "Starting..." : "Start training"}</button>
          </form>
        </div>
      )}

      {selected !== null && (
        <ExperimentDetails
          key={selected}
          id={selected}
          onClose={closeExperimentResults}
          onUseSettings={reuseExperimentSettings}
          getDatasetName={(datasetId) => dashboard.datasets.find(({ id }) => id === datasetId)?.name}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function StatCard({ label, value, icon, tone }) {
  return (
    <div className="stat-card">
      <div className={`stat-icon ${tone}`}>{icon}</div>
      <div><strong>{value}</strong><span>{label}</span></div>
    </div>
  );
}

function ExperimentTable({ experiments, onSelect, modelsOnly }) {
  if (!experiments.length) {
    return (
      <div className="empty-state">
        <Activity size={24} />
        <strong>{modelsOnly ? "No completed experiments yet" : "No experiments yet"}</strong>
        <span>{modelsOnly ? "Finish a training run to see its fitted models here." : "Launch your first training run."}</span>
      </div>
    );
  }
  return (
    <div className="experiment-table">
      <div className="table-head"><span>Experiment</span><span>Status</span><span>Progress</span><span /></div>
      {experiments.map((experiment) => (
        <button className="table-row" key={experiment.id} onClick={(event) => onSelect(experiment.id, event.currentTarget)}>
          <div className="experiment-name"><div className="experiment-icon"><Zap size={15} /></div><div><strong>{experiment.name}</strong><small>{experiment.task_type}</small></div></div>
          <StatusBadge status={experiment.status} />
          <div className="progress"><div><i style={{ width: `${experiment.progress}%` }} /></div><span>{experiment.progress}%</span></div>
          <ArrowUpRight size={15} />
        </button>
      ))}
    </div>
  );
}

function StatusBadge({ status }) {
  return <span className={`status ${status}`}><i />{status}</span>;
}

function DatasetList({ datasets }) {
  if (!datasets.length) {
    return <div className="empty-state compact"><Database size={22} /><strong>No datasets</strong><span>Upload a CSV to begin.</span></div>;
  }
  return (
    <div className="dataset-list">
      {datasets.slice(0, 5).map((dataset) => (
        <button key={dataset.id}>
          <div className="file-icon">CSV</div>
          <div><strong>{dataset.name}</strong><small>{dataset.rows.toLocaleString()} rows · {dataset.columns} columns</small></div>
          <ArrowUpRight size={14} />
        </button>
      ))}
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
